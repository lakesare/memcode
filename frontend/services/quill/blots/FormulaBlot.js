import Quill from 'quill';

import { escapeHtml, renderFormula } from '../latex';

const Embed = Quill.import('blots/embed');

class FormulaBlot extends Embed {
  static blotName = 'formula';
  static className = 'ql-formula';
  static tagName = 'SPAN';

  static create(latex) {
    const node = super.create(latex);
    if (typeof latex === 'string') {
      renderFormula(latex, node);
      node.setAttribute('data-value', latex);
    }
    return node;
  }

  static value(domNode) {
    return domNode.getAttribute('data-value');
  }

  // [claude comment] quill copies formulas as this html - quill's own Formula.html() gives a bare <span>latex</span>, which pastes as plain text
  html() {
    const latex = escapeHtml(this.value().formula);
    return `<span class="ql-formula" data-value="${latex}">$${latex}$</span>`;
  }
}

export default FormulaBlot;
