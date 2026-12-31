const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const delimiters = [['$$', '$$'], ['$', '$'], ['\\(', '\\)'], ['\\[', '\\]']];

const stripMathDelimiters = (text) => {
  const trimmed = text.trim();
  const pair = delimiters.find(([open, close]) =>
    trimmed.length > open.length + close.length &&
    trimmed.startsWith(open) &&
    trimmed.endsWith(close) &&
    !trimmed.slice(open.length, -close.length).includes(close)
  );
  if (pair) {
    return trimmed.slice(pair[0].length, -pair[1].length).trim();
  } else {
    return trimmed;
  }
};

const renderFormula = (latex, element) => {
  if (window.katex) {
    window.katex.render(latex, element, { throwOnError: false, errorColor: '#f00' });
  } else {
    element.textContent = latex;
  }
};

const formulaToHtml = (latex) => {
  if (!window.katex) throw new Error("KaTeX didn't load, check your internet connection.");
  return window.katex.renderToString(latex, { throwOnError: true });
};

export { escapeHtml, stripMathDelimiters, renderFormula, formulaToHtml };
