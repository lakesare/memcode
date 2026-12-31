// [claude comment] Anki notes become memcode flashcards: cloze notes ({{c1::answer::hint}}) become inlinedAnswers flashcards, all other notes separateAnswer flashcards with the first field as the question and the rest as the answer

const clozeRegex = /\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g;
const ifHasCloze = (html) => /\{\{c\d+::/.test(html);

// [claude comment] flashcards are shown with innerHTML, so only these tags (and no attributes but img src and a href) survive - everything else from Anki's HTML is unwrapped
const keptTags = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'sub', 'sup', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code']);
const renamedTags = { strike: 's', del: 's', ins: 'u' };
const lineTags = new Set(['div', 'tr', 'table', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'header', 'footer', 'dt', 'dd']);
const droppedTags = new Set(['script', 'style', 'audio', 'video', 'iframe', 'object', 'embed', 'svg', 'math', 'template']);

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const parseHtml = (html) =>
  new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;

const cleanNode = (node, imageUrlOf) => {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtml(node.textContent.replace(/\[sound:[^\]]*\]/g, ''));
  } else if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const tag = node.tagName.toLowerCase();
  if (droppedTags.has(tag)) return '';
  const inner = [...node.childNodes].map((child) => cleanNode(child, imageUrlOf)).join('');
  const name = renamedTags[tag] ? renamedTags[tag] : tag;

  if (tag === 'img') {
    const url = imageUrlOf(node.getAttribute('src'));
    return url ? `<img src="${escapeHtml(url)}">` : '';
  } else if (tag === 'a') {
    const href = node.getAttribute('href');
    return href && /^https?:\/\//i.test(href) ?
      `<a href="${escapeHtml(href)}" rel="noopener noreferrer" target="_blank">${inner}</a>` :
      inner;
  } else if (tag === 'mark' && node.classList.contains('answer')) {
    return `<mark class="answer">${inner}</mark>`;
  } else if (name === 'br') {
    return '<br>';
  } else if (keptTags.has(name)) {
    return `<${name}>${inner}</${name}>`;
  } else if (lineTags.has(tag)) {
    return inner ? `${inner}<br>` : '';
  } else if (tag === 'td' || tag === 'th') {
    return inner ? `${inner} ` : '';
  } else {
    return inner;
  }
};

const cleanHtml = (html, imageUrlOf) =>
  [...parseHtml(html).childNodes]
    .map((node) => cleanNode(node, imageUrlOf))
    .join('')
    .replace(/(\s*<br>)+\s*$/, '')
    .trim();

// [claude comment] the answer is what the learner types, so it's plain text
const clozesToMarks = (html) =>
  html.replace(clozeRegex, (match, answer) => `<mark class="answer">${escapeHtml(parseHtml(answer).textContent)}</mark>`);

const joinFields = (fields, imageUrlOf) =>
  fields.map((field) => cleanHtml(field, imageUrlOf)).filter(Boolean).join('<br><br>');

// [claude comment] the media names the fields' images point to - Anki writes them as they are, though some decks url-encode them
const imageNamesIn = (fields) =>
  fields.flatMap((field) =>
    [...parseHtml(field).querySelectorAll('img[src]')].map((img) => img.getAttribute('src'))
  );

// [claude comment] imageUrlOf(src) gives the url to show for an image's src, or null to leave the image out; null for a note with nothing in it
const ankiNoteToProblem = (fields, imageUrlOf) => {
  const clozeIndex = fields.findIndex(ifHasCloze);
  if (clozeIndex !== -1) {
    return {
      type: 'inlinedAnswers',
      content: {
        content:     cleanHtml(clozesToMarks(fields[clozeIndex]), imageUrlOf),
        explanation: joinFields(fields.filter((field, index) => index !== clozeIndex), imageUrlOf)
      }
    };
  } else {
    const content = cleanHtml(fields[0] ? fields[0] : '', imageUrlOf);
    const answer = joinFields(fields.slice(1), imageUrlOf);
    return content || answer ?
      { type: 'separateAnswer', content: { content, answer } } :
      null;
  }
};

export { imageNamesIn };
export default ankiNoteToProblem;
