import { escapeHtml } from './latex';

const blockTags = ['P', 'DIV', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'];

const formulaAround = (node) => {
  const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  return element ? element.closest('.ql-formula[data-value]') : null;
};

const toPlainText = (node) => {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.data;
  } else if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  } else if (node.matches('.ql-formula[data-value]')) {
    return `$${node.getAttribute('data-value')}$`;
  } else if (node.tagName === 'BR') {
    return '\n';
  } else {
    const text = Array.from(node.childNodes).map(toPlainText).join('');
    return blockTags.includes(node.tagName) && !text.endsWith('\n') ? `${text}\n` : text;
  }
};

// [claude comment] quill handles copying from editors itself; this is for flashcards shown with <ReadonlyEditor/>, where the browser would copy katex's markup instead of the latex
const onCopy = (event) => {
  if (event.defaultPrevented || !event.clipboardData) return;
  if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;

  const range = selection.getRangeAt(0).cloneRange();
  const startFormula = formulaAround(range.startContainer);
  const endFormula = formulaAround(range.endContainer);
  if (startFormula) range.setStartBefore(startFormula);
  if (endFormula) range.setEndAfter(endFormula);

  const container = document.createElement('div');
  container.appendChild(range.cloneContents());
  const formulas = container.querySelectorAll('.ql-formula[data-value]');
  if (formulas.length === 0) return;

  formulas.forEach((formula) => {
    const latex = escapeHtml(formula.getAttribute('data-value'));
    formula.outerHTML = `<span class="ql-formula" data-value="${latex}">$${latex}$</span>`;
  });
  event.clipboardData.setData('text/html', container.innerHTML.replace(/\uFEFF/g, ''));
  event.clipboardData.setData('text/plain', toPlainText(container).replace(/\uFEFF/g, '').replace(/\n$/, ''));
  event.preventDefault();
};

document.addEventListener('copy', onCopy);
