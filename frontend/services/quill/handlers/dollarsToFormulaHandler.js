import Quill from 'quill';

function dollarsToFormulaHandler(range, context) {
  if (context.format['code-block'] || context.format.code) {
    return true;
  } else {
    const [typed, latex] = /\$\$([^$]+)\$$/.exec(context.prefix);
    const start = range.index - typed.length;
    const selection = this.quill.getModule('formulaEditor').replaceWithFormula({ index: start, length: typed.length + range.length }, latex.trim());
    this.quill.setSelection(selection.index, selection.length, Quill.sources.SILENT);
    return false;
  }
}

export default dollarsToFormulaHandler;
