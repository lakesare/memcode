import Quill from 'quill';

const Toolbar = Quill.import('modules/toolbar');

function clearFormattingHandler () {
  const range = this.quill.getSelection();
  if (range && range.length === 0) {
    this.quill.formatLine(range.index, 0, { blockquote: false, 'code-block': false }, 'user');
  }
  Toolbar.DEFAULTS.handlers.clean.call(this);
}

export default clearFormattingHandler;
