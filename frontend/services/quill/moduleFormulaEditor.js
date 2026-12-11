import Quill from 'quill';
import { tippy } from '@tippyjs/react';

import api from '~/api';
import FormulaBlot from './blots/FormulaBlot';
import { stripMathDelimiters, formulaToHtml } from './latex';

const Delta = Quill.import('delta');

let mathSymbolsPromise = null;
const loadMathSymbols = () => {
  if (!mathSymbolsPromise) mathSymbolsPromise = import('./mathSymbols/index').then((module) => module.default);
  return mathSymbolsPromise;
};

const aiSuggestionsByQuery = new Map();

const recentSymbolsKey = 'formulaEditor.recentSymbols';
const lastTabKey = 'formulaEditor.tab';

const readRecentSymbols = () => {
  try {
    const recent = JSON.parse(localStorage.getItem(recentSymbolsKey));
    return Array.isArray(recent) ? recent : [];
  } catch {
    return [];
  }
};

const rememberSymbol = (char) => {
  try {
    localStorage.setItem(recentSymbolsKey, JSON.stringify([char, ...readRecentSymbols().filter((recent) => recent !== char)].slice(0, 20)));
  } catch {
    return;
  }
};

const readLastTab = () => {
  try {
    return localStorage.getItem(lastTabKey) === 'latex' ? 'latex' : 'symbol';
  } catch {
    return 'symbol';
  }
};

const rememberTab = (tab) => {
  try {
    localStorage.setItem(lastTabKey, tab);
  } catch {
    return;
  }
};

const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const hints = {
  symbol: '<kbd>Enter</kbd> insert <kbd>Esc</kbd> cancel',
  latex:  '<kbd>Enter</kbd> save <kbd>Esc</kbd> cancel'
};

const popoverHtml = `
  <nav class="tabs">
    <button type="button" class="tab" data-tab="symbol" tabindex="-1">Symbol</button>
    <button type="button" class="tab" data-tab="latex" tabindex="-1">LaTeX</button>
  </nav>
  <section class="symbol-tab">
    <div class="search-row">
      <input class="search" type="text" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="Search a symbol" placeholder="Search: big delta, for all, &lt;=">
      <button type="button" class="ask-ai" tabindex="-1" disabled>Ask AI</button>
    </div>
    <div class="symbols"></div>
  </section>
  <section class="latex-tab">
    <textarea class="latex" rows="1" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="LaTeX formula" placeholder="LaTeX, e.g. \\frac{a}{b}"></textarea>
    <div class="preview"></div>
    <div class="error"></div>
    <form class="write-latex">
      <input class="description" type="text" autocomplete="off" aria-label="Describe the formula" placeholder="Or describe it in words, and AI writes the LaTeX">
      <button type="submit" tabindex="-1">Write</button>
    </form>
  </section>
  <footer>
    <span class="hint"></span>
    <button type="button" class="delete" tabindex="-1" title="Delete formula"><i class="fa fa-trash-o"></i></button>
    <button type="button" class="done" tabindex="-1">Done</button>
  </footer>
`;

class moduleFormulaEditor {
  constructor(quill) {
    this.quill = quill;
    this.editing = null;
    this.quill.root.addEventListener('mousedown', this.onMouseDownInEditor);
    this.quill.root.addEventListener('click', this.onClickInEditor);
  }

  destroy = () => {
    if (this.editing) this.teardown();
    this.quill.root.removeEventListener('mousedown', this.onMouseDownInEditor);
    this.quill.root.removeEventListener('click', this.onClickInEditor);
  }

  // [claude comment] otherwise the browser puts the caret inside katex's markup, where typing does nothing
  onMouseDownInEditor = (event) => {
    if (event.target.closest('.ql-formula') && this.quill.isEnabled()) event.preventDefault();
  }

  onClickInEditor = (event) => {
    const formulaEl = event.target.closest('.ql-formula');
    if (!formulaEl || !this.quill.isEnabled()) return;
    const blot = Quill.find(formulaEl);
    if (blot instanceof FormulaBlot && this.editing?.blot !== blot) {
      this.openForBlot(blot);
    }
  }

  openForSelection = () => {
    const range = this.quill.getSelection(true);
    if (this.quill.getFormat(range)['code-block']) return;

    const formulas = this.quill.scroll.descendants(FormulaBlot, range.index, range.length);
    if (range.length === 1 && formulas.length === 1) {
      this.openForBlot(formulas[0]);
    } else {
      const selectedText = this.quill.getContents(range.index, range.length).ops
        .map((op) => typeof op.insert === 'string' ? op.insert : (op.insert.formula || ''))
        .join('');
      this.open({ blot: null, range, latex: selectedText.trim() });
    }
  }

  openForBlot = (blot) => {
    this.quill.setSelection(this.quill.getIndex(blot) + 1, 0, Quill.sources.SILENT);
    this.open({ blot, range: null, latex: FormulaBlot.value(blot.domNode) });
  }

  open = ({ blot, range, latex }) => {
    this.close({ save: true });
    this.editing = { blot, range };

    this.popover = document.createElement('div');
    this.popover.className = blot ? 'formula-editor' : 'formula-editor -new';
    this.popover.innerHTML = popoverHtml;
    this.search      = this.popover.querySelector('input.search');
    this.symbols     = this.popover.querySelector('.symbols');
    this.textarea    = this.popover.querySelector('textarea');
    this.preview     = this.popover.querySelector('.preview');
    this.error       = this.popover.querySelector('.error');
    this.description = this.popover.querySelector('input.description');
    this.writeButton = this.popover.querySelector('.write-latex button');
    this.askAiButton = this.popover.querySelector('button.ask-ai');
    this.hint        = this.popover.querySelector('.hint');
    this.textarea.value = latex;
    this.search.value = blot ? '' : latex;
    this.symbolItems = [];
    this.symbolTips = [];
    this.highlighted = null;
    this.ai = null;
    this.ifWriting = false;

    this.search.addEventListener('input', this.onSearchInput);
    this.textarea.addEventListener('input', this.onLatexInput);
    this.popover.addEventListener('keydown', this.onKeyDown);
    this.popover.querySelector('.tabs').addEventListener('mousedown', (event) => event.preventDefault());
    this.popover.querySelector('.tabs').addEventListener('click', this.onTabClick);
    this.popover.querySelector('.write-latex').addEventListener('submit', this.writeLatex);
    this.askAiButton.addEventListener('mousedown', (event) => event.preventDefault());
    this.askAiButton.addEventListener('click', () => this.askAi(this.search.value.trim()));
    this.popover.querySelector('.done').addEventListener('click', () => this.close({ save: true }));
    this.popover.querySelector('.delete').addEventListener('click', this.deleteFormula);
    this.symbols.addEventListener('mousedown', (event) => event.preventDefault());
    this.symbols.addEventListener('click', this.onSymbolClick);
    document.addEventListener('pointerdown', this.onPointerDownOutside, true);

    if (blot) {
      blot.domNode.classList.add('-editing');
    } else {
      this.highlightRange(range);
    }

    this.tippy = tippy(this.quill.root, {
      content: this.popover,
      getReferenceClientRect: this.anchorRect,
      appendTo: this.quill.container,
      trigger: 'manual',
      interactive: true,
      hideOnClick: false,
      placement: 'bottom-start',
      offset: [0, 6],
      arrow: false,
      animation: false,
      maxWidth: 'none',
      theme: 'formula-editor',
      aria: { content: null, expanded: false }
    });
    this.tippy.show();

    this.showTab(blot ? 'latex' : readLastTab());
    this.renderPreview({ errorDelay: 0 });

    const popover = this.popover;
    loadMathSymbols().then((mathSymbols) => {
      this.mathSymbols = mathSymbols;
      if (this.editing && this.popover === popover) {
        this.highlighted = 0;
        this.renderSymbols();
      }
    });
  }

  showTab = (tab) => {
    this.tab = tab;
    this.popover.classList.toggle('-symbol-tab', tab === 'symbol');
    this.popover.classList.toggle('-latex-tab', tab === 'latex');
    this.popover.querySelectorAll('.tab').forEach((button) => button.classList.toggle('-active', button.dataset.tab === tab));
    this.hint.innerHTML = hints[tab];
    const input = tab === 'symbol' ? this.search : this.textarea;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
    if (tab === 'latex') this.autosize();
    this.tippy.popperInstance?.update();
  }

  switchTab = (tab) => {
    this.showTab(tab);
    if (!this.editing.blot) rememberTab(tab);
  }

  onTabClick = (event) => {
    const button = event.target.closest('.tab');
    if (button) this.switchTab(button.dataset.tab);
  }

  anchorRect = () => {
    const { blot, range } = this.editing;
    if (blot) {
      return blot.domNode.getBoundingClientRect();
    } else {
      const bounds = this.quill.getBounds(range.index, range.length);
      const container = this.quill.container.getBoundingClientRect();
      return new DOMRect(container.left + bounds.left, container.top + bounds.top, bounds.width, bounds.height);
    }
  }

  highlightRange = (range) => {
    if (range.length === 0 || !window.CSS?.highlights) return;
    const [startNode, startOffset, endNode, endOffset] = this.quill.selection.rangeToNative(range);
    const nativeRange = document.createRange();
    nativeRange.setStart(startNode, startOffset);
    nativeRange.setEnd(endNode, endOffset);
    CSS.highlights.set('formula-editor-range', new Highlight(nativeRange));
  }

  onSearchInput = () => {
    this.highlighted = 0;
    this.renderSymbols();
  }

  onLatexInput = () => {
    this.autosize();
    this.renderPreview({ errorDelay: 700 });
  }

  defaultSymbols = () => {
    const recent = readRecentSymbols().map((char) => ({ char }));
    const common = this.mathSymbols.commonSymbols.filter((symbol) => !recent.some((item) => item.char === symbol.char));
    return [...recent, ...common].slice(0, 30);
  }

  renderSymbols = () => {
    if (!this.mathSymbols) return;
    const query = this.search.value.trim();
    const local = (query === '' ? this.defaultSymbols() : this.mathSymbols.searchSymbols(query)).map(({ char }) => ({ char, name: this.mathSymbols.nameOf(char) }));
    const ai = this.ai && this.ai.query === query ? this.ai : null;
    this.askAiButton.disabled = query === '' || (!!ai && ai.status === 'loading');
    const aiItems = ai ? ai.symbols.filter((symbol) => !local.some((item) => item.char === symbol.char)).map(({ char, name }) => ({ char, name: this.mathSymbols.nameOf(char) || name })) : [];
    this.symbolItems = [...local, ...aiItems];
    if (this.symbolItems.length === 0) {
      this.highlighted = null;
    } else if (this.highlighted === null || this.highlighted >= this.symbolItems.length) {
      this.highlighted = 0;
    }

    const button = (item, index) =>
      `<button type="button" tabindex="-1" class="symbol${index === this.highlighted ? ' -highlighted' : ''}" data-index="${index}"${item.name ? ` data-name="${escapeHtml(item.name)}"` : ''}>${escapeHtml(item.char)}</button>`;
    const aiStatus = !ai ? '' :
      ai.status === 'loading' ? 'Asking AI…' :
      ai.status === 'failure' ? 'AI suggestions failed' :
      aiItems.length === 0 ? '' : 'Suggested by AI';
    this.destroySymbolTips();
    this.symbols.innerHTML = this.symbolItems.length === 0 && !aiStatus ? '' : [
      local.length > 0 ? `<div class="grid">${local.map((item, index) => button(item, index)).join('')}</div>` : '',
      aiStatus ? `<div class="ai-title">${aiStatus}</div>` : '',
      aiItems.length > 0 ? `<div class="grid">${aiItems.map((item, index) => button(item, local.length + index)).join('')}</div>` : ''
    ].join('');
    this.symbolTips = tippy(this.symbols.querySelectorAll('.symbol[data-name]'), {
      content: (button) => button.dataset.name,
      theme: '-dark',
      placement: 'top',
      delay: 0
    });
    this.tippy.popperInstance?.update();
  }

  destroySymbolTips = () => {
    this.symbolTips.forEach((tip) => tip.destroy());
    this.symbolTips = [];
  }

  askAi = (query) => {
    if (query === '') return;
    const popover = this.popover;
    const show = (ai) => {
      if (this.editing && this.popover === popover && this.search.value.trim() === query) {
        this.ai = ai;
        this.renderSymbols();
      }
    };
    if (aiSuggestionsByQuery.has(query)) {
      show({ query, status: 'success', symbols: aiSuggestionsByQuery.get(query) });
    } else {
      show({ query, status: 'loading', symbols: [] });
      api.post.FormulaApi.suggestSymbols(false, { query })
        .then(({ symbols }) => {
          aiSuggestionsByQuery.set(query, symbols);
          show({ query, status: 'success', symbols });
        })
        .catch(() => show({ query, status: 'failure', symbols: [] }));
    }
  }

  writeLatex = (event) => {
    event.preventDefault();
    const description = this.description.value.trim();
    if (!description || this.ifWriting) return;
    const popover = this.popover;
    const ifStillOpen = () => this.editing && this.popover === popover;
    this.setWriting(true);
    api.post.FormulaApi.writeLatex(false, { description, latex: stripMathDelimiters(this.textarea.value) })
      .then(({ latex }) => {
        if (!ifStillOpen()) return;
        this.setWriting(false);
        this.description.value = '';
        this.textarea.value = latex;
        this.showTab('latex');
        this.renderPreview({ errorDelay: 0 });
      })
      .catch(() => {
        if (!ifStillOpen()) return;
        this.setWriting(false);
        this.showError("AI couldn't write the LaTeX");
      });
  }

  setWriting = (ifWriting) => {
    this.ifWriting = ifWriting;
    this.writeButton.disabled = ifWriting;
    this.writeButton.textContent = ifWriting ? 'Writing…' : 'Write';
  }

  symbolButtons = () => [...this.symbols.querySelectorAll('.symbol')]

  highlight = (index) => {
    this.highlighted = index;
    this.symbolButtons().forEach((button) => {
      const ifHighlighted = Number(button.dataset.index) === index;
      button.classList.toggle('-highlighted', ifHighlighted);
      if (ifHighlighted) button.scrollIntoView({ block: 'nearest' });
    });
  }

  onSymbolClick = (event) => {
    const button = event.target.closest('.symbol');
    if (button) this.pickSymbol(this.symbolItems[Number(button.dataset.index)].char);
  }

  verticalNeighbour = (index, direction) => {
    const rects = this.symbolButtons().map((button) => button.getBoundingClientRect());
    const current = rects[index];
    const centerX = (rect) => rect.left + rect.width / 2;
    const candidates = rects
      .map((rect, i) => ({ rect, i }))
      .filter(({ rect }) => (direction === 'down' ? rect.top > current.top + 1 : rect.top < current.top - 1));
    if (candidates.length === 0) return index;
    const rowTop = direction === 'down' ? Math.min(...candidates.map(({ rect }) => rect.top)) : Math.max(...candidates.map(({ rect }) => rect.top));
    const row = candidates.filter(({ rect }) => Math.abs(rect.top - rowTop) < 1);
    return row.reduce((best, item) => (Math.abs(centerX(item.rect) - centerX(current)) < Math.abs(centerX(best.rect) - centerX(current)) ? item : best)).i;
  }

  onSymbolKey = (event) => {
    const n = this.symbolItems.length;
    const index = this.highlighted;
    if (event.key === 'Enter') {
      if (index !== null) this.pickSymbol(this.symbolItems[index].char);
    } else if (index === null || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      return false;
    } else if (event.key === 'ArrowRight') {
      this.highlight(Math.min(index + 1, n - 1));
    } else if (event.key === 'ArrowLeft') {
      this.highlight(Math.max(index - 1, 0));
    } else if (event.key === 'ArrowDown') {
      this.highlight(this.verticalNeighbour(index, 'down'));
    } else {
      this.highlight(this.verticalNeighbour(index, 'up'));
    }
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  pickSymbol = (char) => {
    const { blot, range } = this.editing;
    this.teardown();
    rememberSymbol(char);
    if (blot && !this.quill.root.contains(blot.domNode)) return;
    const index = blot ? this.quill.getIndex(blot) : range.index;
    const formats = blot ? (this.quill.getContents(index, 1).ops[0].attributes || {}) : this.formatsAround(range);
    this.quill.updateContents(new Delta().retain(index).delete(blot ? 1 : range.length).insert(char, formats), Quill.sources.USER);
    this.quill.setSelection(index + char.length, 0, Quill.sources.SILENT);
  }

  autosize = () => {
    this.textarea.style.height = 'auto';
    this.textarea.style.height = `${this.textarea.scrollHeight}px`;
  }

  renderPreview = ({ errorDelay }) => {
    clearTimeout(this.errorTimeout);
    const latex = stripMathDelimiters(this.textarea.value);
    if (latex === '') {
      this.preview.innerHTML = '<span class="placeholder">Preview</span>';
      this.preview.classList.remove('-stale');
      this.showError('');
    } else {
      try {
        this.preview.innerHTML = formulaToHtml(latex);
        this.preview.classList.remove('-stale');
        this.showError('');
      } catch (error) {
        this.preview.classList.add('-stale');
        this.errorTimeout = setTimeout(() => this.showError(error.message.replace(/^KaTeX parse error: /, '')), errorDelay);
      }
    }
    this.tippy.popperInstance?.update();
  }

  showError = (message) => {
    this.error.textContent = message;
    this.tippy.popperInstance?.update();
  }

  onKeyDown = (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    const shortKey = event.metaKey || event.ctrlKey;

    if (event.key === 'Tab') {
      event.preventDefault();
      this.switchTab(this.tab === 'symbol' ? 'latex' : 'symbol');
    } else if (event.key === 'Escape') {
      this.closeOnKey(event, { save: false });
    } else if (shortKey && event.code === 'KeyS') {
      this.closeOnKey(event, { save: true });
      this.redispatchCmdS(event);
    } else if (this.tab === 'symbol') {
      this.onSymbolKey(event);
    } else if (event.key === 'Enter' && event.target === this.textarea && (!event.shiftKey || shortKey)) {
      this.closeOnKey(event, { save: true });
    }
  }

  closeOnKey = (event, options) => {
    event.preventDefault();
    event.stopPropagation();
    this.close(options);
  }

  // [claude comment] the page's cmd+s handler reads the flashcard from react state, which only has the new formula after the next render
  redispatchCmdS = (event) => {
    setTimeout(() => {
      const cmdS = new KeyboardEvent('keydown', {
        key: event.key, code: event.code, metaKey: event.metaKey, ctrlKey: event.ctrlKey, bubbles: true, cancelable: true
      });
      Object.defineProperty(cmdS, 'keyCode', { value: event.keyCode });
      this.quill.root.dispatchEvent(cmdS);
    });
  }

  onPointerDownOutside = (event) => {
    const blot = this.editing.blot;
    const isInside = this.popover.contains(event.target) || (blot && blot.domNode.contains(event.target));
    if (!isInside) this.close({ save: true });
  }

  deleteFormula = () => {
    this.textarea.value = '';
    this.close({ save: true });
  }

  teardown = () => {
    clearTimeout(this.errorTimeout);
    this.destroySymbolTips();
    document.removeEventListener('pointerdown', this.onPointerDownOutside, true);
    this.tippy.destroy();
    if (this.editing.blot) this.editing.blot.domNode.classList.remove('-editing');
    window.CSS?.highlights?.delete('formula-editor-range');
    this.editing = null;
  }

  // [claude comment] focus always returns to the editor, so that the flashcard gets saved on the next blur like after any other edit
  close = ({ save }) => {
    if (!this.editing) return;
    const { blot, range } = this.editing;
    const latex = stripMathDelimiters(this.textarea.value);
    const ifSaving = save && (this.tab === 'latex' || !!blot);
    this.teardown();
    if (blot && !this.quill.root.contains(blot.domNode)) return;

    const selection = ifSaving ? this.saveFormula({ blot, range, latex }) : this.selectionAfter({ blot, range });
    this.quill.setSelection(selection.index, selection.length, Quill.sources.SILENT);
  }

  selectionAfter = ({ blot, range }) => {
    if (blot) {
      return { index: this.quill.getIndex(blot) + 1, length: 0 };
    } else {
      return range;
    }
  }

  saveFormula = ({ blot, range, latex }) => {
    if (!blot) {
      return latex === '' ? range : this.replaceWithFormula(range, latex);
    } else if (latex === FormulaBlot.value(blot.domNode)) {
      return this.selectionAfter({ blot });
    } else if (latex === '') {
      const index = this.quill.getIndex(blot);
      this.quill.deleteText(index, 1, Quill.sources.USER);
      return { index, length: 0 };
    } else {
      const index = this.quill.getIndex(blot);
      const [{ attributes }] = this.quill.getContents(index, 1).ops;
      this.quill.updateContents(new Delta().retain(index).delete(1).insert({ formula: latex }, attributes), Quill.sources.USER);
      return { index: index + 1, length: 0 };
    }
  }

  formatsAround = (range) => {
    const formatsFrom = range.length > 0 ? range.index : range.index - 1;
    const [op] = formatsFrom >= 0 ? this.quill.getContents(formatsFrom, 1).ops : [];
    const { code, ...formats } = (op && op.insert !== '\n' && op.attributes) ? op.attributes : {};
    return formats;
  }

  replaceWithFormula = (range, latex) => {
    this.quill.updateContents(new Delta().retain(range.index).delete(range.length).insert({ formula: latex }, this.formatsAround(range)), Quill.sources.USER);
    return { index: range.index + 1, length: 0 };
  }
}

export default moduleFormulaEditor;
