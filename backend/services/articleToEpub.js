import dns from 'dns/promises';
import net from 'net';
import JSZip from 'jszip';
import { JSDOM } from 'jsdom';

const MAX_PAGE_BYTES = 8 * 1024 * 1024;
// [claude comment] a link straight to a pdf or epub file is downloaded whole, as a book
const MAX_BOOK_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_IMAGES = 60;
const MAX_CSS_BYTES = 4 * 1024 * 1024;
const MAX_ASSETS = 80;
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

// [claude comment] the page's images are downloaded into the epub, so it reads offline like any book; one that fails is just left out
const packImages = async (content, baseUrl, zip) => {
  const images = Array.from(content.querySelectorAll('img'));
  content.querySelectorAll('picture source').forEach((source) => source.remove());
  let n = 0;
  const manifest = [];
  await Promise.all(images.map(async (img, index) => {
    const source = imageSourceOf(img);
    ['srcset', 'data-srcset', 'data-src', 'sizes', 'loading', 'decoding'].forEach((name) => img.removeAttribute(name));
    if (source && source.startsWith('data:')) {
      img.setAttribute('src', source);
      return;
    }
    if (!source || index >= MAX_IMAGES) {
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
      img.setAttribute('src', path);
    } catch {
      img.remove();
    }
  }));
  return manifest;
};

const FONT_TYPES = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' };
const fontExtensionOf = (bytes) => ({ wOF2: 'woff2', wOFF: 'woff', OTTO: 'otf', true: 'ttf', '\u0000\u0001\u0000\u0000': 'ttf' })[bytes.subarray(0, 4).toString('latin1')];

// [claude comment] the fonts and background images the page's css points to go into the epub too - the reader draws pages as images, which can't load anything from the web; answers url => { path, mediaType, bytes } or null
const assetPackerOf = (zip, manifest) => {
  const assets = {};
  return (url) => {
    if (!(url in assets)) {
      assets[url] = Object.keys(assets).length >= MAX_ASSETS ? Promise.resolve(null) : (async () => {
        try {
          const { bytes, contentType } = await fetchPublic(url, MAX_IMAGE_BYTES);
          const extension = IMAGE_EXTENSIONS[contentType] ? IMAGE_EXTENSIONS[contentType] : fontExtensionOf(bytes);
          if (!extension) return null;
          const id = `asset-${manifest.length + 1}`;
          const asset = { id, href: `assets/${id}.${extension}`, mediaType: IMAGE_EXTENSIONS[contentType] ? contentType : FONT_TYPES[extension], bytes };
          manifest.push(asset);
          zip.file(`OEBPS/${asset.href}`, bytes);
          return asset;
        } catch {
          return null;
        }
      })();
    }
    return assets[url];
  };
};

const absoluteCssUrls = (css, base) => css.replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (whole, quote, address) => {
  if (!address.trim() || /^(data:|#)/i.test(address.trim())) return whole;
  try {
    return `url("${new URL(address.trim(), base).href}")`;
  } catch {
    return 'url("")';
  }
});

const IMPORT = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);/gi;

// [claude comment] a stylesheet with its addresses made absolute and its @imports put in place
const fetchedCss = async (url, depth) => {
  try {
    const { bytes, url: finalUrl } = await fetchPublic(url, MAX_CSS_BYTES);
    return await withImports(absoluteCssUrls(bytes.toString('utf8'), finalUrl.href), finalUrl.href, depth + 1);
  } catch {
    return '';
  }
};

const withImports = async (css, base, depth) => {
  const imports = [...css.matchAll(IMPORT)];
  const inlined = await Promise.all(imports.map(async ([, , urlAddress, , stringAddress, media]) => {
    if (depth >= 3) return '';
    const imported = await fetchedCss(new URL(urlAddress ? urlAddress : stringAddress, base).href, depth);
    return media.trim() ? `@media ${media.trim()}{\n${imported}\n}` : imported;
  }));
  return imports.reduce((result, [statement], index) => result.replace(statement, () => inlined[index]), css);
};

// [claude comment] a @font-face lists the same font in several formats - only the first woff2 (or else woff, ttf, otf) one is kept, so the epub doesn't carry every format
const oneFileForEachFont = (css) => css.replace(/@font-face\s*{[^}]*}/gi, (face) => {
  const sources = [...face.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)\s*(format\([^)]*\))?/gi)].map(([, , address, format]) => ({ address, hint: `${address.split(/[?#]/)[0]} ${format ? format : ''}`.toLowerCase() }));
  const best = ['woff2', 'woff', 'truetype', 'ttf', 'opentype', 'otf'].map((kind) => sources.find((source) => source.hint.includes(kind))).find(Boolean);
  const chosen = best ? best : sources[0];
  return chosen ? face.replace(/src\s*:[^;}]*/gi, `src: url("${chosen.address}")`) : face;
});

// [claude comment] every stylesheet of the page in order, as one css - a <style> (the extension puts each stylesheet it could read there, with the sheet's address in data-href) or a <link>ed file fetched here; print-only ones are left out, and so is MathJax's and KaTeX's css once all their formulas became MathML
const cssOfPage = async (document, pageUrl) => {
  const ifMathJaxCss = (element) => /^MJX-/.test(element.id);
  const ifKatexCss = (element) => /katex/i.test(element.getAttribute(element.localName === 'link' ? 'href' : 'data-href') || '') || (element.localName === 'style' && /@font-face\s*{[^}]*font-family\s*:\s*['"]?KaTeX_/.test(element.textContent));
  const ifMathCss = (element) => (ifMathJaxCss(element) && !document.querySelector('mjx-container')) || (ifKatexCss(element) && !document.querySelector('.katex'));
  const sheets = Array.from(document.querySelectorAll('style, link[rel][href]')).filter((element) => !ifMathCss(element) && (element.localName === 'style' || (/(^|\s)stylesheet(\s|$)/i.test(element.getAttribute('rel')) && !/alternate/i.test(element.getAttribute('rel')))));
  const parts = await Promise.all(sheets.map(async (element) => {
    const media = (element.getAttribute('media') || '').trim();
    if (/^print$/i.test(media)) return '';
    const css = element.localName === 'style' ?
      await withImports(absoluteCssUrls(element.textContent, pageUrl), pageUrl, 0) :
      await fetchedCss(new URL(element.getAttribute('href'), pageUrl).href, 0);
    return media && !/^(all|screen)$/i.test(media) ? `@media ${media}{\n${css}\n}` : css;
  }));
  document.querySelectorAll('style, link').forEach((element) => element.remove());
  return oneFileForEachFont(withoutWindowSizes(parts.join('\n')));
};

// [claude comment] the reader measures a page in a frame and draws it as an image of another size, so css that depends on the window's size would lay out differently in the two - media queries are decided here for a 600px-wide portrait screen in light mode (left as they are when they ask about anything else), vw becomes % (px in font sizes) and vh becomes px
const READING_WIDTH = 600;
const READING_HEIGHT = 900;

const lengthInPx = (value, unit) => Number(value) * ({ px: 1, em: 16, rem: 16 })[unit.toLowerCase()];

const ifMediaQueryHolds = (query) => {
  const ifPart = (part) => {
    const words = part.trim().toLowerCase();
    const negated = /^not\s/.test(words);
    const body = words.replace(/^(not|only)\s+/, '');
    const type = (body.match(/^(all|screen|print|speech)\b/) || [])[1];
    const conditions = [...body.matchAll(/\(([^()]*)\)/g)].map(([, condition]) => condition.trim());
    const leftover = body.replace(/^(all|screen|print|speech)\b/, '').replace(/\([^()]*\)/g, '').replace(/\band\b/g, '').trim();
    if (leftover) return null;
    const results = conditions.map((condition) => {
      let match = condition.match(/^(min-|max-)?(width|height)\s*:\s*([\d.]+)(px|em|rem)$/);
      if (match) {
        const size = match[2] === 'width' ? READING_WIDTH : READING_HEIGHT;
        const limit = lengthInPx(match[3], match[4]);
        return match[1] === 'min-' ? size >= limit : (match[1] === 'max-' ? size <= limit : size === limit);
      }
      match = condition.match(/^(width|height)\s*(<=|>=|<|>)\s*([\d.]+)(px|em|rem)$/);
      if (match) {
        const size = match[1] === 'width' ? READING_WIDTH : READING_HEIGHT;
        const limit = lengthInPx(match[3], match[4]);
        return { '<=': size <= limit, '>=': size >= limit, '<': size < limit, '>': size > limit }[match[2]];
      }
      match = condition.match(/^(orientation|prefers-color-scheme|prefers-reduced-motion)\s*:\s*([a-z-]+)$/);
      if (match) return ['portrait', 'light', 'no-preference'].includes(match[2]);
      return null;
    });
    if (results.includes(null)) return null;
    const holds = type !== 'print' && type !== 'speech' && results.every(Boolean);
    return negated ? !holds : holds;
  };
  const parts = query.split(',').map(ifPart);
  if (parts.includes(true)) {
    return true;
  } else if (parts.includes(null)) {
    return null;
  } else {
    return false;
  }
};

const withoutWindowSizes = (css) => {
  let result = '';
  let index = 0;
  for (let at = css.indexOf('@media', index); at !== -1; at = css.indexOf('@media', index)) {
    const open = css.indexOf('{', at);
    if (open === -1) break;
    let depth = 1;
    let close = open + 1;
    while (close < css.length && depth > 0) {
      if (css[close] === '{') depth += 1;
      if (css[close] === '}') depth -= 1;
      close += 1;
    }
    const query = css.slice(at + '@media'.length, open);
    const inner = withoutWindowSizes(css.slice(open + 1, close - 1));
    const holds = ifMediaQueryHolds(query);
    result += css.slice(index, at) + (holds === true ? inner : (holds === false ? '' : `@media${query}{${inner}}`));
    index = close;
  }
  result += css.slice(index);
  // [claude comment] url()s are left alone - a font's base64 can contain "9vw"
  return result.split(/(url\([^)]*\))/i).map((part, partIndex) => (partIndex % 2 === 1 ? part : part
    .replace(/(font-size|line-height|letter-spacing)\s*:([^;{}]*)/gi, (whole) => whole.replace(/(-?[\d.]+)(?:d|s|l)?vw\b/gi, (unit, number) => `${(Number(number) * READING_WIDTH) / 100}px`))
    .replace(/(-?[\d.]+)(?:d|s|l)?vw\b/gi, '$1%')
    .replace(/(-?[\d.]+)(?:d|s|l)?vh\b/gi, (unit, number) => `${(Number(number) * READING_HEIGHT) / 100}px`)
    .replace(/(-?[\d.]+)vmin\b/gi, (unit, number) => `${(Number(number) * READING_WIDTH) / 100}px`)
    .replace(/(-?[\d.]+)vmax\b/gi, (unit, number) => `${(Number(number) * READING_HEIGHT) / 100}px`)
  )).join('');
};

// [claude comment] the files in url()s become the epub's own (a url() that can't be fetched becomes url("")) - relative to the css file for css, as data: urls for style attributes, which the reader doesn't look into
const packCssUrls = async (css, packAsset, asDataUrl) => {
  const addresses = [...new Set([...css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi)].map(([, , address]) => address))].filter((address) => !/^(data:|#)/i.test(address));
  const assets = await Promise.all(addresses.map((address) => (/^https?:/i.test(address) ? packAsset(address) : null)));
  const replacements = {};
  addresses.forEach((address, index) => {
    const asset = assets[index];
    replacements[address] = asset ? (asDataUrl ? `data:${asset.mediaType};base64,${asset.bytes.toString('base64')}` : asset.href) : '';
  });
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, quote, address) => (address in replacements ? `url("${replacements[address]}")` : whole));
};

// [claude comment] what the page says about itself: <meta> tags and schema.org json-ld
const metadataOf = (document) => {
  const meta = (selector) => {
    const element = document.querySelector(selector);
    return element && element.getAttribute('content') ? element.getAttribute('content').trim() : '';
  };
  const jsonLd = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).flatMap((script) => {
    try {
      const data = JSON.parse(script.textContent);
      return [data, ...(Array.isArray(data) ? data : []), ...(data && Array.isArray(data['@graph']) ? data['@graph'] : [])];
    } catch {
      return [];
    }
  }).find((item) => item && (item.headline || item.author || item.datePublished));
  const nameOf = (value) => [value].flat().map((one) => (one && typeof one === 'object' ? one.name : one)).filter((one) => typeof one === 'string' && one.trim()).join(', ');
  const ogTitle = meta('meta[property="og:title"]') || meta('meta[name="twitter:title"]') || (jsonLd && typeof jsonLd.headline === 'string' ? jsonLd.headline.trim() : '');
  const documentTitle = document.title.trim();
  const metaAuthor = meta('meta[name="author"]') || meta('meta[property="article:author"]');
  return {
    // [claude comment] og:title of a Substack note is only the author ("Kun Chen (@kunchenguid)"), while the page's <title> goes on with the note's text after a colon
    title:    ogTitle && !documentTitle.startsWith(`${ogTitle}:`) ? ogTitle : documentTitle,
    author:   metaAuthor && !/^https?:/i.test(metaAuthor) ? metaAuthor : (jsonLd ? nameOf(jsonLd.author) : ''),
    siteName: meta('meta[property="og:site_name"]') || (jsonLd ? nameOf(jsonLd.publisher) : ''),
    date:     meta('meta[property="article:published_time"]') || (jsonLd && jsonLd.datePublished ? String(jsonLd.datePublished) : ''),
    language: (document.documentElement.getAttribute('lang') || 'en').split(/[-_]/)[0] || 'en'
  };
};

const XML_NAME = /^[A-Za-z_][\w.-]*$/;
const KEPT_NAMESPACES = ['http://www.w3.org/1999/xlink', 'http://www.w3.org/XML/1998/namespace', 'http://www.w3.org/2000/xmlns/'];

// [claude comment] the page without what isn't part of its text: everything around its one <article> or <main>, scripts, embeds, form controls, and navigation, sidebars, site headers and footers (a <header> inside <article> or <main> is the article's own) - and without anything that isn't well-formed xhtml, which the reader can't read
const stripPage = (document) => {
  // [claude comment] a page with one <article> (or else one <main>) keeps only that and the elements it sits in, so the page's css still applies to it - comments, related posts and sign-up boxes next to it go
  const articles = document.querySelectorAll('article');
  const mains = document.querySelectorAll('main, [role="main"]');
  const kept = articles.length === 1 ? articles[0] : (mains.length === 1 ? mains[0] : null);
  for (let element = kept; element && element !== document.body && element.parentElement; element = element.parentElement) {
    Array.from(element.parentElement.children).forEach((sibling) => {
      if (sibling !== element) sibling.remove();
    });
  }
  document.querySelectorAll('script, noscript, template, iframe, frame, frameset, object, embed, base, meta, button, select, textarea, input:not([type="checkbox"]):not([type="radio"]), dialog').forEach((element) => element.remove());
  document.querySelectorAll('nav, aside, header, footer, [role="navigation"], [role="complementary"], [role="banner"], [role="contentinfo"], [role="search"]').forEach((element) => {
    if (!(element.parentElement && element.parentElement.closest('main, article, [role="main"]'))) element.remove();
  });
  const walker = document.createTreeWalker(document.documentElement, 128);
  const comments = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) comments.push(node);
  comments.forEach((comment) => comment.remove());
  Array.from(document.querySelectorAll('*')).forEach((element) => {
    if (element.localName.includes(':')) {
      element.replaceWith(...element.childNodes);
      return;
    }
    for (const attribute of Array.from(element.attributes)) {
      const ifXml = XML_NAME.test(attribute.name) || KEPT_NAMESPACES.includes(attribute.namespaceURI);
      if (!ifXml || /^on/i.test(attribute.name) || attribute.name === 'srcdoc' || /^\s*javascript:/i.test(attribute.value)) element.removeAttribute(attribute.name);
    }
  });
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

// [claude comment] a link to a pdf or epub file answers { book: { bytes, format }, title, url } instead - the file as it is, to be added like an upload
// [claude comment] fetches a web page and packs it into an epub as it is, with its css, fonts and images, minus navigation and sidebars (stripPage); answers { epub, title, url, clues } - url being where the page ended up after redirects; with html (the page as the browser extension saw it, so pages behind a login and local files work too) the page isn't fetched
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
  const document = dom.window.document;
  const metadata = metadataOf(document);
  // [claude comment] MathJax 3 and KaTeX keep each formula as MathML next to their drawing of it - the MathML is shown instead, as text the reader can search and mark, without the drawing's thousands of elements and dozens of fonts that make a page slow to draw
  document.querySelectorAll('mjx-container, .katex').forEach((drawing) => {
    const math = drawing.querySelector('math');
    if (math) drawing.replaceWith(math);
  });
  const pageCss = await cssOfPage(document, page.url.href);
  stripPage(document);
  const content = document.body;
  if (!content || (!content.textContent.trim() && !content.querySelector('img'))) throw userError('This page is empty');
  unwrapLayoutTables(content);
  styleMathLetters(content);
  content.querySelectorAll('a[href]').forEach((a) => {
    try {
      a.setAttribute('href', new URL(a.getAttribute('href'), page.url).href);
    } catch {
      a.removeAttribute('href');
    }
  });

  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  const images = await packImages(content, page.url, zip);
  const assets = [];
  const packAsset = assetPackerOf(zip, assets);
  const css = await packCssUrls(pageCss, packAsset, false);
  await Promise.all(Array.from(content.querySelectorAll('[style]')).map(async (element) => {
    const style = withoutWindowSizes(element.getAttribute('style'));
    element.setAttribute('style', style.includes('url(') ? await packCssUrls(absoluteCssUrls(style, page.url.href), packAsset, true) : style);
  }));

  const serializer = new dom.window.XMLSerializer();
  const bodyXhtml = Array.from(content.childNodes).map((node) => serializer.serializeToString(node)).join('').replace(/[^\t\n\r\u0020-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
  const title = (metadata.title ? metadata.title : page.url.hostname).trim();
  const { author, siteName, language } = metadata;
  const date = metadata.date ? new Date(metadata.date) : null;
  const dateText = date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : '';
  const properties = [content.querySelector('math') && 'mathml', content.querySelector('svg') && 'svg'].filter(Boolean);
  const attributesOf = (element) => ['class', 'dir'].filter((name) => element.getAttribute(name)).map((name) => ` ${name}="${escapeXml(element.getAttribute(name))}"`).join('');

  zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  // [claude comment] a page of the reader can't be scrolled, so the scrollbars of the page's scrolling boxes would only cover text
  zip.file('OEBPS/page.css', `${css}\n*{ scrollbar-width: none !important; }\n`);
  zip.file('OEBPS/article.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeXml(language)}"${attributesOf(document.documentElement)}>
<head><meta charset="utf-8"/><title>${escapeXml(title)}</title><link rel="stylesheet" type="text/css" href="page.css"/></head>
<body${attributesOf(content)}>${bodyXhtml}</body>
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
${siteName ? `<dc:publisher>${escapeXml(siteName)}</dc:publisher>` : ''}
<dc:source>${escapeXml(page.url.href)}</dc:source>
<dc:language>${escapeXml(language)}</dc:language>
<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="article" href="article.xhtml" media-type="application/xhtml+xml"${properties.length ? ` properties="${properties.join(' ')}"` : ''}/>
<item id="style" href="page.css" media-type="text/css"/>
${[...images, ...assets].map((file) => `<item id="${file.id}" href="${file.href}" media-type="${file.mediaType}"/>`).join('\n')}
</manifest>
<spine><itemref idref="article"/></spine>
</package>`);

  const epub = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', mimeType: 'application/epub+zip' });
  // [claude comment] what the page says about itself, for naming it (as bookClues does for uploaded books)
  const clues = [
    `Title: ${title}`, author && `Author: ${author}`, siteName && `Site: ${siteName}`, dateText && `Date: ${dateText}`, `Address: ${page.url.href}`,
    `Beginning: ${content.textContent.replace(/\s+/g, ' ').trim().slice(0, 600)}`
  ].filter(Boolean).join('\n');
  return { epub, title, url: page.url.href, clues };
};

export { articleToEpub };
export default articleToEpub;
