import dns from 'dns/promises';
import net from 'net';
import JSZip from 'jszip';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';

const MAX_PAGE_BYTES = 8 * 1024 * 1024;
// [claude comment] a link straight to a pdf or epub file is downloaded whole, as a book
const MAX_BOOK_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_IMAGES = 60;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15000;
const USER_AGENT = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

const IMAGE_EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif' };

const userError = (message) => Object.assign(new Error(message), { status: 400, ifForUser: true });

// [claude comment] the server fetches whatever link it's given, so it refuses addresses inside its own network (localhost, 10.x, 169.254.x - cloud metadata - and so on)
const ifPrivateAddress = (address) => {
  if (net.isIPv6(address)) {
    const lower = address.toLowerCase();
    if (lower.startsWith('::ffff:')) return ifPrivateAddress(lower.slice(7));
    return lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
  }
  const [a, b] = address.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
};

const mustBePublicUrl = async (url) => {
  if (!['http:', 'https:'].includes(url.protocol)) throw userError('Only http and https links can be added');
  const addresses = await dns.lookup(url.hostname, { all: true }).catch(() => { throw userError(`Couldn't find ${url.hostname}`); });
  if (addresses.some(({ address }) => ifPrivateAddress(address))) throw userError("This link points inside a private network, so it can't be added");
};

// [claude comment] redirects are followed by hand, so every address on the way is checked
const fetchPublic = async (href, maxBytes) => {
  let url = new URL(href);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    await mustBePublicUrl(url);
    const response = await fetch(url, { redirect: 'manual', headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.8' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      url = new URL(response.headers.get('location'), url);
      continue;
    }
    if (!response.ok) throw userError(`The page answered with an error (${response.status})`);
    if (Number(response.headers.get('content-length') || 0) > maxBytes) throw userError('This page is too big');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw userError('This page is too big');
    return { bytes, url, contentType: (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() };
  }
  throw userError('This link redirects too many times');
};

// [claude comment] 'pdf' / 'epub' when the link gave a book file instead of a web page - by its content type, or by its first bytes when the server says something vague like application/octet-stream
const bookFormatOf = ({ bytes, contentType }) => {
  if (contentType === 'application/pdf' || bytes.subarray(0, 5).toString('latin1') === '%PDF-') {
    return 'pdf';
  } else if (contentType === 'application/epub+zip' || (bytes.subarray(0, 2).toString('latin1') === 'PK' && bytes.subarray(30, 60).toString('latin1').includes('mimetypeapplication/epub+zip'))) {
    return 'epub';
  } else {
    return null;
  }
};

// [claude comment] "descartes-error_antonio-damasio.pdf" -> "descartes error antonio damasio"
const fileTitleOf = (url) => {
  const fileName = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || '');
  const title = fileName.replace(/\.(pdf|epub)$/i, '').replace(/[_-]+/g, ' ').trim();
  return title ? title : url.hostname;
};

const escapeXml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const imageSourceOf = (img) => {
  const srcset = img.getAttribute('srcset') || img.getAttribute('data-srcset');
  if (srcset) {
    const candidates = srcset.split(',').map((part) => part.trim().split(/\s+/)).filter(([src]) => src);
    const widest = candidates.sort((a, b) => (parseFloat(b[1]) || 0) - (parseFloat(a[1]) || 0))[0];
    if (widest) return widest[0];
  }
  return img.getAttribute('data-src') || img.getAttribute('src');
};

// [claude comment] the article's images are downloaded into the epub, so it reads offline like any book; one that fails is just left out
const packImages = async (content, baseUrl, zip) => {
  const images = Array.from(content.querySelectorAll('img'));
  content.querySelectorAll('picture source').forEach((source) => source.remove());
  let n = 0;
  const manifest = [];
  await Promise.all(images.map(async (img, index) => {
    const source = imageSourceOf(img);
    if (!source || index >= MAX_IMAGES || source.startsWith('data:')) {
      img.remove();
      return;
    }
    try {
      const { bytes, contentType } = await fetchPublic(new URL(source, baseUrl).href, MAX_IMAGE_BYTES);
      const extension = IMAGE_EXTENSIONS[contentType];
      if (!extension) throw new Error(`Not an image: ${contentType}`);
      n += 1;
      const path = `images/${n}.${extension}`;
      zip.file(`OEBPS/${path}`, bytes);
      manifest.push({ id: `image-${n}`, href: path, mediaType: contentType });
      for (const attribute of Array.from(img.attributes)) {
        if (!['alt', 'title'].includes(attribute.name)) img.removeAttribute(attribute.name);
      }
      img.setAttribute('src', path);
    } catch {
      img.remove();
    }
  }));
  return manifest;
};

// [claude comment] a table used to lay a page out (cells holding paragraphs, lists or headings, or a single cell) becomes its cells' contents one after another - a table can't be split across pages, so the reader would cut off whatever doesn't fit on one page; tables of data stay tables
const LAYOUT_CONTENT = 'p, ul, ol, dl, h1, h2, h3, h4, h5, h6, blockquote, pre, figure, table, div > div';
const unwrapLayoutTables = (content) => {
  const document = content.ownerDocument;
  const ownCellsOf = (table) => Array.from(table.querySelectorAll('td, th')).filter((cell) => cell.closest('table') === table);
  for (;;) {
    const layoutTable = Array.from(content.querySelectorAll('table')).find((table) => {
      const cells = ownCellsOf(table);
      return cells.length <= 1 || cells.some((cell) => cell.querySelector(LAYOUT_CONTENT));
    });
    if (!layoutTable) break;
    const unwrapped = document.createElement('div');
    const caption = Array.from(layoutTable.querySelectorAll('caption')).find((one) => one.closest('table') === layoutTable);
    if (caption) {
      const paragraph = document.createElement('p');
      while (caption.firstChild) paragraph.appendChild(caption.firstChild);
      unwrapped.appendChild(paragraph);
    }
    ownCellsOf(layoutTable).forEach((cell) => {
      const part = document.createElement('div');
      while (cell.firstChild) part.appendChild(cell.firstChild);
      unwrapped.appendChild(part);
    });
    layoutTable.replaceWith(unwrapped);
  }
};

// [claude comment] MathML Core, which Chromium implements, ignores mathvariant on letters (\mathbb{C} shows as a plain C), so styled letters and digits become Unicode's mathematical letters (ℂ) - [capitals, small letters, digits] of each alphabet
const MATH_ALPHABETS = {
  'bold':                   [0x1D400, 0x1D41A, 0x1D7CE],
  'italic':                 [0x1D434, 0x1D44E],
  'bold-italic':            [0x1D468, 0x1D482],
  'script':                 [0x1D49C, 0x1D4B6],
  'bold-script':            [0x1D4D0, 0x1D4EA],
  'fraktur':                [0x1D504, 0x1D51E],
  'bold-fraktur':           [0x1D56C, 0x1D586],
  'double-struck':          [0x1D538, 0x1D552, 0x1D7D8],
  'sans-serif':             [0x1D5A0, 0x1D5BA, 0x1D7E2],
  'bold-sans-serif':        [0x1D5D4, 0x1D5EE, 0x1D7EC],
  'sans-serif-italic':      [0x1D608, 0x1D622],
  'sans-serif-bold-italic': [0x1D63C, 0x1D656],
  'monospace':              [0x1D670, 0x1D68A, 0x1D7F6]
};
const MATH_LETTERS_ELSEWHERE = {
  0x1D455: 0x210E,
  0x1D49D: 0x212C, 0x1D4A0: 0x2130, 0x1D4A1: 0x2131, 0x1D4A3: 0x210B, 0x1D4A4: 0x2110, 0x1D4A7: 0x2112, 0x1D4A8: 0x2133, 0x1D4AD: 0x211B, 0x1D4BA: 0x212F, 0x1D4BC: 0x210A, 0x1D4C4: 0x2134,
  0x1D506: 0x212D, 0x1D50B: 0x210C, 0x1D50C: 0x2111, 0x1D515: 0x211C, 0x1D51D: 0x2128,
  0x1D53A: 0x2102, 0x1D53F: 0x210D, 0x1D545: 0x2115, 0x1D547: 0x2119, 0x1D548: 0x211A, 0x1D549: 0x211D, 0x1D551: 0x2124
};

const mathLetterOf = (character, [capitals, smalls, digits]) => {
  const code = character.charCodeAt(0);
  let point = null;
  if (/[A-Z]/.test(character)) {
    point = capitals + code - 65;
  } else if (/[a-z]/.test(character)) {
    point = smalls + code - 97;
  } else if (/[0-9]/.test(character) && digits) {
    point = digits + code - 48;
  }
  if (point) {
    return String.fromCodePoint(MATH_LETTERS_ELSEWHERE[point] ? MATH_LETTERS_ELSEWHERE[point] : point);
  } else {
    return character;
  }
};

const styleMathLetters = (content) => {
  content.querySelectorAll('[mathvariant]').forEach((token) => {
    const alphabet = MATH_ALPHABETS[token.getAttribute('mathvariant')];
    if (!alphabet || token.children.length) return;
    token.textContent = Array.from(token.textContent).map((character) => mathLetterOf(character, alphabet)).join('');
    token.removeAttribute('mathvariant');
  });
};

const STYLE = `
body{ margin: 0; }
h1.article-title{ margin: 0 0 0.3em; font-size: 1.6em; line-height: 1.2; }
p.article-meta{ margin: 0 0 1.6em; color: #666; font-size: 0.9em; }
img{ max-width: 100%; height: auto; }
figure{ margin: 1em 0; }
figcaption{ color: #666; font-size: 0.85em; }
pre{ white-space: pre-wrap; font-size: 0.85em; }
blockquote{ margin: 1em 0; padding-left: 1em; border-left: 3px solid #ccc; color: #444; }
`;

// [claude comment] a link to a pdf or epub file answers { book: { bytes, format }, title, url } instead - the file as it is, to be added like an upload
// [claude comment] fetches a web page, keeps only the article (Readability, as in Firefox's Reader View) and packs it with its images into an epub; answers { epub, title, url, clues } - url being where the page ended up after redirects; with html (the page as the browser extension saw it, so pages behind a login work too) the page isn't fetched
const articleToEpub = async (href, html = null) => {
  let url;
  try {
    url = new URL(href.trim());
  } catch {
    throw userError("That doesn't look like a link");
  }
  if (!['http:', 'https:'].includes(url.protocol) && !(html && url.protocol === 'file:')) throw userError('This link is not a web page');
  const page = html ? { url, bytes: Buffer.from(html, 'utf8') } : await fetchPublic(url.href, MAX_BOOK_BYTES);
  const bookFormat = html ? null : bookFormatOf(page);
  if (bookFormat) return { book: { bytes: page.bytes, format: bookFormat }, title: fileTitleOf(page.url), url: page.url.href };
  if (page.bytes.length > MAX_PAGE_BYTES) throw userError('This page is too big');
  if (page.contentType && !page.contentType.includes('html')) throw userError('This link is not a web page, a PDF or an EPUB');

  const dom = new JSDOM(page.bytes.toString('utf8'), { url: page.url.href });
  const documentTitle = dom.window.document.title.trim();
  // [claude comment] MathJax 3 and KaTeX draw a formula with elements that hold no text, which Readability drops, and keep the same formula as MathML next to the drawing
  dom.window.document.querySelectorAll('mjx-container, .katex').forEach((drawing) => {
    const math = drawing.querySelector('math');
    if (math) drawing.replaceWith(math);
  });
  const article = new Readability(dom.window.document).parse();
  if (!article || !article.content || (article.textContent || '').trim().length < 200) throw userError("Couldn't find an article on this page");

  const contentDom = new JSDOM(`<!DOCTYPE html><body>${article.content}</body>`, { url: page.url.href });
  const content = contentDom.window.document.body;
  content.querySelectorAll('script, style, iframe, object, embed, form, input, button, noscript, svg').forEach((el) => el.remove());
  unwrapLayoutTables(content);
  styleMathLetters(content);
  content.querySelectorAll('a[href]').forEach((a) => a.setAttribute('href', new URL(a.getAttribute('href'), page.url).href));
  content.querySelectorAll('*').forEach((el) => {
    for (const attribute of Array.from(el.attributes)) {
      if (/^on/i.test(attribute.name) || attribute.name === 'style' || attribute.name === 'class') el.removeAttribute(attribute.name);
    }
  });

  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  const images = await packImages(content, page.url, zip);

  const serializer = new contentDom.window.XMLSerializer();
  const bodyXhtml = Array.from(content.childNodes).map((node) => serializer.serializeToString(node)).join('');
  // [claude comment] Readability takes og:title, which for a Substack note is only the author ("Kun Chen (@kunchenguid)"), while the page's <title> goes on with the note's text after a colon
  const title = (article.title && documentTitle.startsWith(`${article.title.trim()}:`) ? documentTitle : article.title || page.url.hostname).trim();
  const author = (article.byline || '').trim();
  const date = article.publishedTime ? new Date(article.publishedTime) : null;
  const dateText = date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : '';
  const language = (article.lang || 'en').split(/[-_]/)[0] || 'en';
  const meta = [author, article.siteName, dateText].filter(Boolean).join(' · ');

  zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  zip.file('OEBPS/style.css', STYLE);
  zip.file('OEBPS/article.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeXml(language)}">
<head><meta charset="utf-8"/><title>${escapeXml(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
<h1 class="article-title">${escapeXml(title)}</h1>
${meta ? `<p class="article-meta">${escapeXml(meta)}</p>` : ''}
${bodyXhtml}
</body>
</html>`);
  zip.file('OEBPS/nav.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${escapeXml(title)}</title></head>
<body><nav epub:type="toc"><ol><li><a href="article.xhtml">${escapeXml(title)}</a></li></ol></nav></body></html>`);
  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="id">${escapeXml(page.url.href)}</dc:identifier>
<dc:title>${escapeXml(title)}</dc:title>
${author ? `<dc:creator>${escapeXml(author)}</dc:creator>` : ''}
${dateText ? `<dc:date>${dateText}</dc:date>` : ''}
${article.siteName ? `<dc:publisher>${escapeXml(article.siteName)}</dc:publisher>` : ''}
<dc:source>${escapeXml(page.url.href)}</dc:source>
<dc:language>${escapeXml(language)}</dc:language>
<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="article" href="article.xhtml" media-type="application/xhtml+xml"${content.querySelector('math') ? ' properties="mathml"' : ''}/>
<item id="style" href="style.css" media-type="text/css"/>
${images.map((image) => `<item id="${image.id}" href="${image.href}" media-type="${image.mediaType}"/>`).join('\n')}
</manifest>
<spine><itemref idref="article"/></spine>
</package>`);

  const epub = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', mimeType: 'application/epub+zip' });
  // [claude comment] what the page says about the article, for naming it (as bookClues does for uploaded books)
  const clues = [
    `Title: ${title}`, author && `Author: ${author}`, article.siteName && `Site: ${article.siteName}`, dateText && `Date: ${dateText}`, `Address: ${page.url.href}`,
    `Beginning: ${(article.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 600)}`
  ].filter(Boolean).join('\n');
  return { epub, title, url: page.url.href, clues };
};

export { articleToEpub };
export default articleToEpub;
