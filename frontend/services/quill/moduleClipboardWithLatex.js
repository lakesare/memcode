import Quill from 'quill';

const Clipboard = Quill.import('modules/clipboard');

class moduleClipboardWithLatex extends Clipboard {
  onCopy(range, isCut) {
    const { html } = super.onCopy(range, isCut);
    const text = this.quill.getContents(range.index, range.length).ops
      .map((op) => typeof op.insert === 'string' ? op.insert : (op.insert.formula ? `$${op.insert.formula}$` : ''))
      .join('');
    return { html, text };
  }
}

export default moduleClipboardWithLatex;
