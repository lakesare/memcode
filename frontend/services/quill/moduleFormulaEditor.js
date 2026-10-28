import Quill from 'quill';
import { tippy } from '@tippyjs/react';

import FormulaBlot from './blots/FormulaBlot';
import { stripMathDelimiters, formulaToHtml } from './latex';

const Delta = Quill.import('delta');

const popoverHtml = `
  <textarea class="latex" rows="1" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" aria-label="LaTeX formula" placeholder="LaTeX, e.g. \\frac{a}{b}"></textarea>
  <div class="preview"></div>
  <div class="error"></div>
  <footer>
    <span class="hint"><kbd>Enter</kbd> save <kbd>Esc</kbd> cancel</span>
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
    this.textarea = this.popover.querySelector('textarea');
    this.preview  = this.popover.querySelector('.preview');
    this.error    = this.popover.querySelector('.error');
    this.textarea.value = latex;

    this.textarea.addEventListener('input', this.onInput);
    this.popover.addEventListener('keydown', this.onKeyDown);
    this.popover.querySelector('.done').addEventListener('click', () => this.close({ save: true }));
    this.popover.querySelector('.delete').addEventListener('click', this.deleteFormula);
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

    this.textarea.focus({ preventScroll: true });
    this.textarea.setSelectionRange(latex.length, latex.length);
    this.autosize();
    this.renderPreview({ errorDelay: 0 });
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

  onInput = () => {
    this.autosize();
    this.renderPreview({ errorDelay: 700 });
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

    if (event.key === 'Enter' && (!event.shiftKey || shortKey)) {
      this.closeOnKey(event, { save: true });
    } else if (event.key === 'Tab') {
      this.closeOnKey(event, { save: true });
    } else if (event.key === 'Escape') {
      this.closeOnKey(event, { save: false });
    } else if (shortKey && event.code === 'KeyS') {
      this.closeOnKey(event, { save: true });
      this.redispatchCmdS(event);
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
    this.teardown();
    if (blot && !this.quill.root.contains(blot.domNode)) return;

    const selection = save ? this.saveFormula({ blot, range, latex }) : this.selectionAfter({ blot, range });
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

  replaceWithFormula = (range, latex) => {
    const formatsFrom = range.length > 0 ? range.index : range.index - 1;
    const [op] = formatsFrom >= 0 ? this.quill.getContents(formatsFrom, 1).ops : [];
    const { code, ...formats } = (op && op.insert !== '\n' && op.attributes) ? op.attributes : {};
    this.quill.updateContents(new Delta().retain(range.index).delete(range.length).insert({ formula: latex }, formats), Quill.sources.USER);
    return { index: range.index + 1, length: 0 };
  }
}

export default moduleFormulaEditor;
