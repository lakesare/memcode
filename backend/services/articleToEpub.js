import dns from 'dns/promises';
import net from 'net';
import fs from 'fs';
import { createRequire } from 'module';
import JSZip from 'jszip';
import { JSDOM } from 'jsdom';
import subsetFont from 'subset-font';
import temml from 'temml';

const MAX_PAGE_BYTES = 8 * 1024 * 1024;
// [claude comment] a link straight to a pdf or epub file is downloaded whole, as a book
const MAX_BOOK_BYTES = 100 * 1024 * 1024;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_IMAGES = 400;
const MAX_CSS_BYTES = 4 * 1024 * 1024;
const MAX_ASSETS = 80;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15000;
const USER_AGENT = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';

const IMAGE_EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif' };
const IMAGE_TYPES = Object.fromEntries(Object.entries(IMAGE_EXTENSIONS).map(([type, extension]) => [extension, type]));

// [claude comment] by the content type, or by the first bytes when a server sends images as application/octet-stream
const imageExtensionOf = (bytes, contentType) => {
  if (IMAGE_EXTENSIONS[contentType]) return IMAGE_EXTENSIONS[contentType];
  const head = bytes.subarray(0, 12).toString('latin1');
  if (head.startsWith('\xFF\xD8\xFF')) return 'jpg';
  if (head.startsWith('\x89PNG')) return 'png';
  if (head.startsWith('GIF8')) return 'gif';
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'webp';
  return null;
};

// [claude comment] a few downloads at a time, each tried twice - dozens at once time out
const downloaderOf = (limit) => {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= limit || !queue.length) return;
    active += 1;
    const { href, maxBytes, resolve, reject } = queue.shift();
    fetchPublic(href, maxBytes)
      .catch((error) => (error.ifForUser ? Promise.reject(error) : fetchPublic(href, maxBytes)))
      .then(resolve, reject)
      .finally(() => {
        active -= 1;
        next();
      });
  };
  return (href, maxBytes) => new Promise((resolve, reject) => {
    queue.push({ href, maxBytes, resolve, reject });
    next();
  });
};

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

// [claude comment] the page's images are downloaded into the epub, so it reads offline like any book - each address once; one that fails is just left out
const packImages = async (content, baseUrl, zip) => {
  content.querySelectorAll('picture source').forEach((source) => source.remove());
  const download = downloaderOf(6);
  const manifest = [];
  const paths = {};
  await Promise.all(Array.from(content.querySelectorAll('img')).map(async (img) => {
    const source = imageSourceOf(img);
    ['srcset', 'data-srcset', 'data-src', 'sizes', 'loading', 'decoding'].forEach((name) => img.removeAttribute(name));
    if (source && source.startsWith('data:')) {
      img.setAttribute('src', source);
      return;
    }
    let address = null;
    try {
      address = source ? new URL(source, baseUrl).href : null;
    } catch {
      address = null;
    }
    if (address && !(address in paths)) {
      paths[address] = Object.keys(paths).length >= MAX_IMAGES ? Promise.resolve(null) : download(address, MAX_IMAGE_BYTES).then(({ bytes, contentType }) => {
        const extension = imageExtensionOf(bytes, contentType);
        if (!extension) return null;
        const n = manifest.length + 1;
        const path = `images/${n}.${extension}`;
        zip.file(`OEBPS/${path}`, bytes);
        manifest.push({ id: `image-${n}`, href: path, mediaType: IMAGE_TYPES[extension] });
        return path;
      }).catch(() => null);
    }
    const path = address ? await paths[address] : null;
    if (path) {
      img.setAttribute('src', path);
    } else {
      img.remove();
    }
  }));
  return manifest;
};

const FONT_TYPES = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' };
const fontExtensionOf = (bytes) => ({ wOF2: 'woff2', wOFF: 'woff', OTTO: 'otf', true: 'ttf', '\u0000\u0001\u0000\u0000': 'ttf' })[bytes.subarray(0, 4).toString('latin1')];

// [claude comment] a font cut down to the characters the page uses - a fifth to a tenth of its size; the whole font when that fails
const subsetOf = (bytes, text) => subsetFont(bytes, text, { targetFormat: 'woff2' }).then((subset) => ({ bytes: subset, extension: 'woff2' })).catch(() => ({ bytes, extension: fontExtensionOf(bytes) }));

// [claude comment] the fonts and background images the page's css points to go into the epub too - the reader draws pages as images, which can't load anything from the web; answers url => { href, mediaType, bytes } or null
const assetPackerOf = (zip, manifest, text) => {
  const assets = {};
  const download = downloaderOf(6);
  return (url) => {
    if (!(url in assets)) {
      assets[url] = Object.keys(assets).length >= MAX_ASSETS ? Promise.resolve(null) : (async () => {
        try {
          const inline = url.match(/^data:([^;,]*)(?:;[^,]*)?;base64,(.*)$/is);
          const fetched = inline ? { bytes: Buffer.from(inline[2], 'base64'), contentType: inline[1].toLowerCase() } : await download(url, MAX_IMAGE_BYTES);
          const image = imageExtensionOf(fetched.bytes, fetched.contentType);
          const font = image ? null : (fontExtensionOf(fetched.bytes) ? await subsetOf(fetched.bytes, text) : null);
          if (!image && !font) return null;
          const extension = image ? image : font.extension;
          const bytes = image ? fetched.bytes : font.bytes;
          const id = `asset-${manifest.length + 1}`;
          const asset = { id, href: `assets/${id}.${extension}`, mediaType: image ? IMAGE_TYPES[image] : FONT_TYPES[extension], bytes };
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

// [claude comment] the declarations of a @font-face, split at the semicolons that aren't inside quotes or brackets - a data: url has one ("data:font/woff2;base64,")
const declarationsOf = (block) => {
  const declarations = [];
  let current = '';
  let quote = null;
  let depth = 0;
  for (const character of block) {
    if (quote) {
      if (character === quote) quote = null;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '(') {
      depth += 1;
    } else if (character === ')') {
      depth -= 1;
    } else if (character === ';' && depth === 0) {
      declarations.push(current);
      current = '';
      continue;
    }
    current += character;
  }
  return [...declarations, current].filter((declaration) => declaration.trim());
};

// [claude comment] a @font-face lists the same font in several formats - only the first woff2 (or else woff, ttf, otf) one is kept, so the epub doesn't carry every format
const oneFileForEachFont = (css) => css.replace(/@font-face\s*{((?:[^}"']|"[^"]*"|'[^']*')*)}/gi, (face, block) => {
  const declarations = declarationsOf(block);
  const sources = declarations.filter((declaration) => /^\s*src\s*:/i.test(declaration)).flatMap((declaration) => [...declaration.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)\s*(format\([^)]*\))?/gi)])
    .map(([, , address, format]) => ({ address, hint: `${/^data:/i.test(address) ? address.slice(0, 40) : address.split(/[?#]/)[0]} ${format ? format : ''}`.toLowerCase() }));
  const best = ['woff2', 'woff', 'truetype', 'ttf', 'opentype', 'otf'].map((kind) => sources.find((source) => source.hint.includes(kind))).find(Boolean);
  const chosen = best ? best : sources[0];
  if (!chosen) return face;
  return `@font-face{${[...declarations.filter((declaration) => !/^\s*src\s*:/i.test(declaration)), ` src: url("${chosen.address}")`].join(';')}}`;
});

// [claude comment] the css of a page the browser extension captured (browser-extension/capturePage.js): its own <style>, plus the @font-face rules of the fonts it uses from stylesheets on other sites, which the extension couldn't read
const cssOfSnapshot = async (document, pageUrl) => {
  const own = Array.from(document.querySelectorAll('style')).map((style) => style.textContent).join('\n');
  const families = new Set([...own.matchAll(/font-family\s*:\s*([^;}]+)/gi)].flatMap(([, value]) => value.split(',').map((name) => name.trim().replace(/^["']|["']$/g, '').toLowerCase())));
  const faces = await Promise.all(Array.from(document.querySelectorAll('link[rel="stylesheet"][href]')).map(async (link) => {
    try {
      const { bytes, url } = await fetchPublic(new URL(link.getAttribute('href'), pageUrl).href, MAX_CSS_BYTES);
      return (bytes.toString('utf8').match(/@font-face\s*{[^}]*}/gi) || [])
        .filter((face) => {
          const family = (face.match(/font-family\s*:\s*['"]?([^;'"}]+)/i) || [])[1];
          return family && families.has(family.trim().toLowerCase());
        })
        .map((face) => absoluteCssUrls(face, url.href)).join('\n');
    } catch {
      return '';
    }
  }));
  document.querySelectorAll('style, link').forEach((element) => element.remove());
  return oneFileForEachFont(`${faces.join('\n')}\n${own}`);
};

// [claude comment] the files in url()s become the epub's own (a url() that can't be fetched becomes url("")) - relative to the css file for css, as data: urls for style attributes, which the reader doesn't look into; fonts already in data: urls are cut down to the page's characters too
const packCssUrls = async (css, packAsset, asDataUrl) => {
  const ifInlineFont = (address) => /^data:(font\/|application\/(x-)?font|application\/octet-stream)[^,]*;base64,/i.test(address);
  const addresses = [...new Set([...css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi)].map(([, , address]) => address))].filter((address) => !/^#/.test(address) && (!/^data:/i.test(address) || (ifInlineFont(address) && !asDataUrl)));
  const assets = await Promise.all(addresses.map((address) => (/^(https?:|data:)/i.test(address) ? packAsset(address) : null)));
  const replacements = {};
  addresses.forEach((address, index) => {
    const asset = assets[index];
    if (asset) {
      replacements[address] = asDataUrl ? `data:${asset.mediaType};base64,${asset.bytes.toString('base64')}` : asset.href;
    } else if (!/^data:/i.test(address)) {
      replacements[address] = '';
    }
  });
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, quote, address) => (address in replacements ? `url("${replacements[address]}")` : whole));
};

// [claude comment] text css draws with content: "..." (MathJax's glyphs, labels) - the subset fonts need its characters too
const cssContentText = (css) => [...css.matchAll(/content\s*:\s*"((?:[^"\\]|\\.)*)"/gi)].map(([, text]) => text.replace(/\\([0-9a-fA-F]{1,6})\s?/g, (whole, hex) => String.fromCodePoint(parseInt(hex, 16))).replace(/\\(.)/g, '$1')).join('');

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

// [claude comment] a page the server fetched (or an old extension sent) keeps its one <article> (or else one <main>), without scripts, embeds, form controls, navigation, sidebars, the site's header and footer, and without the page's css
const stripPage = (document) => {
  const articles = document.querySelectorAll('article');
  const mains = document.querySelectorAll('main, [role="main"]');
  const kept = articles.length === 1 ? articles[0] : (mains.length === 1 ? mains[0] : null);
  for (let element = kept; element && element !== document.body && element.parentElement; element = element.parentElement) {
    Array.from(element.parentElement.children).forEach((sibling) => {
      if (sibling !== element) sibling.remove();
    });
  }
  document.querySelectorAll('script, noscript, template, iframe, frame, frameset, object, embed, base, meta, style, link, button, select, textarea, input:not([type="checkbox"]):not([type="radio"]), dialog').forEach((element) => element.remove());
  document.querySelectorAll('nav, aside, header, footer, [role="navigation"], [role="complementary"], [role="banner"], [role="contentinfo"], [role="search"]').forEach((element) => {
    if (!(element.parentElement && element.parentElement.closest('main, article, [role="main"]'))) element.remove();
  });
  document.body.querySelectorAll('[class], [style]').forEach((element) => {
    if (!element.closest('math, svg')) {
      element.removeAttribute('class');
      element.removeAttribute('style');
    }
  });
};

const PLAIN_CSS = `
img{ max-width: 100%; height: auto; }
figure{ margin: 1em 0; }
figcaption{ color: #666; font-size: 0.85em; }
pre{ white-space: pre-wrap; font-size: 0.85em; }
blockquote{ margin: 1em 0; padding-left: 1em; border-left: 3px solid #ccc; color: #444; }
`;

const XML_NAME = /^[A-Za-z_][\w.-]*$/;
const KEPT_NAMESPACES = ['http://www.w3.org/1999/xlink', 'http://www.w3.org/XML/1998/namespace', 'http://www.w3.org/2000/xmlns/'];

// [claude comment] the reader reads a page as xhtml, so comments, elements with a prefix ("o:p") and attributes that aren't well-formed xml ("@click", "x-on:click") go, and so do event handlers and javascript: links
const sanitize = (document) => {
  const walker = document.createTreeWalker(document.documentElement, 128);
  const comments = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) comments.push(node);
  comments.forEach((comment) => comment.remove());
  Array.from(document.body.querySelectorAll('*')).forEach((element) => {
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
      if (cells.length <= 1 || cells.some((cell) => cell.querySelector('table'))) {
        return true;
      } else if (cells.some((cell) => cell.localName === 'th')) {
        return false;
      } else {
        return cells.some((cell) => cell.querySelector(LAYOUT_CONTENT));
      }
    });
    if (!layoutTable) break;
    const unwrapped = document.createElement('div');
    const caption = Array.from(layoutTable.querySelectorAll('caption')).find((one) => one.closest('table') === layoutTable);
    if (caption) {
      const paragraph = document.createElement('p');
      while (caption.firstChild) paragraph.appendChild(caption.firstChild);
      unwrapped.appendChild(paragraph);
    }
    const ownRows = Array.from(layoutTable.querySelectorAll('tr')).filter((row) => row.closest('table') === layoutTable);
    ownRows.forEach((row) => {
      const line = document.createElement('div');
      if (row.getAttribute('class')) line.setAttribute('class', row.getAttribute('class'));
      const cells = Array.from(row.children).filter((cell) => /^t[dh]$/.test(cell.localName));
      cells.forEach((cell, index) => {
        const part = document.createElement(cells.length === 1 || cell.querySelector(LAYOUT_CONTENT) ? 'div' : 'span');
        if (cell.getAttribute('class')) part.setAttribute('class', cell.getAttribute('class'));
        while (cell.firstChild) part.appendChild(cell.firstChild);
        if (index > 0 && part.localName === 'span') line.appendChild(document.createTextNode(' '));
        line.appendChild(part);
      });
      unwrapped.appendChild(line);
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

const MATHML = 'http://www.w3.org/1998/Math/MathML';

// [claude comment] MathJax 3 and KaTeX keep each formula as MathML next to their drawing of it - the MathML is kept instead, as text the reader can search and mark
const swapMathDrawings = (document) => {
  document.querySelectorAll('mjx-container, .katex-display, .katex').forEach((drawing) => {
    const math = drawing.querySelector('math');
    if (math && drawing.isConnected) {
      if (drawing.matches('.katex-display, mjx-container[display="true"]')) math.setAttribute('display', 'block');
      drawing.replaceWith(math);
    }
  });
};

// [claude comment] TeX MathJax hasn't typeset - \(...\), \[...\] and $$...$$ in a page that loads MathJax or KaTeX, as the server fetched it - becomes <math data-tex>, for texToMathml
const findTex = (document) => {
  const walker = document.createTreeWalker(document.body, 4);
  const nodes = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (/\\\(|\\\[|\$\$/.test(node.nodeValue) && !node.parentElement.closest('pre, code, kbd, samp, script, style, textarea, math')) nodes.push(node);
  }
  nodes.forEach((node) => {
    const parts = node.nodeValue.split(/(\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|\$\$[\s\S]+?\$\$)/);
    if (parts.length === 1) return;
    node.replaceWith(...parts.map((part, index) => {
      if (index % 2 === 0) return document.createTextNode(part);
      const math = document.createElementNS(MATHML, 'math');
      math.setAttribute('data-tex', part.slice(2, -2));
      if (!part.startsWith('\\(')) math.setAttribute('display', 'block');
      return math;
    }));
  });
};

const texToMathml = (content) => {
  content.querySelectorAll('math[data-tex]').forEach((placeholder) => {
    const holder = content.ownerDocument.createElement('div');
    holder.innerHTML = temml.renderToString(placeholder.getAttribute('data-tex'), { displayMode: placeholder.getAttribute('display') === 'block', throwOnError: false });
    const math = holder.querySelector('math');
    if (math) {
      math.removeAttribute('class');
      math.removeAttribute('style');
      if (placeholder.getAttribute('class')) math.setAttribute('class', placeholder.getAttribute('class'));
      placeholder.replaceWith(math);
    }
  });
};

// [claude comment] every formula is set in STIX Two Math, cut down to the characters the page's formulas use plus those MathML draws on its own (radicals, big operators, stretchy brackets)
const MATH_FONT = fs.readFileSync(createRequire(import.meta.url).resolve('@fontsource/stix-two-math/files/stix-two-math-latin-400-normal.woff2'));
const MATH_DRAWN = '√∛∜∑∏∐∫∬∭∮∯∰⋃⋂⋁⋀⨀⨁⨂⨄⨆()[]{}|‖⟨⟩⌈⌉⌊⌋⟦⟧←→↔⇐⇒⇔↑↓⏞⏟⎴⎵¯_‾ˆˇ˜~^−+=/\\';

// [claude comment] a link to a pdf or epub file answers { book: { bytes, format }, title, url } instead - the file as it is, to be added like an upload
// [claude comment] makes a web page into an epub; answers { epub, title, url, clues } - url being where the page ended up after redirects. html from the browser extension is the page as the extension captured it (with its look, see browser-extension/capturePage.js) and is kept as it is; a page the server fetches itself keeps only its text, with the reader's own look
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

  const source = page.bytes.toString('utf8');
  const dom = new JSDOM(source, { url: page.url.href });
  const document = dom.window.document;
  const metadata = metadataOf(document);
  let pageCss = PLAIN_CSS;
  if (document.querySelector('meta[name="memcode-snapshot"]')) {
    pageCss = await cssOfSnapshot(document, page.url.href);
  } else {
    swapMathDrawings(document);
    if (/mathjax|katex/i.test(source)) findTex(document);
    stripPage(document);
  }
  sanitize(document);
  const content = document.body;
  if (!content || (!content.textContent.trim() && !content.querySelector('img'))) throw userError('This page is empty');
  texToMathml(content);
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
  const packAsset = assetPackerOf(zip, assets, `${content.textContent}${cssContentText(pageCss)}`);
  let css = await packCssUrls(pageCss, packAsset, false);
  await Promise.all(Array.from(content.querySelectorAll('[style*="url("]')).map(async (element) => {
    element.setAttribute('style', await packCssUrls(absoluteCssUrls(element.getAttribute('style'), page.url.href), packAsset, true));
  }));
  const formulas = Array.from(content.querySelectorAll('math'));
  if (formulas.length) {
    const mathFont = await subsetOf(MATH_FONT, `${formulas.map((math) => math.textContent).join('')}${MATH_DRAWN}`);
    const asset = { id: 'math-font', href: `assets/math.${mathFont.extension}`, mediaType: FONT_TYPES[mathFont.extension] };
    assets.push(asset);
    zip.file(`OEBPS/${asset.href}`, mathFont.bytes);
    css = `@font-face{ font-family: 'Epub Math'; src: url("${asset.href}"); }\nmath{ font-family: 'Epub Math', math; }\n${css}`;
  }

  const serializer = new dom.window.XMLSerializer();
  const bodyXhtml = Array.from(content.childNodes).map((node) => serializer.serializeToString(node)).join('').replace(/[^\t\n\r -�\u{10000}-\u{10FFFF}]/gu, '');
  const { author, siteName, language } = metadata;
  const pageTitle = (metadata.title ? metadata.title : page.url.hostname).trim();
  // [claude comment] the page's own title, without the site's name that <title> often adds at its start or end ("… | Asterisk")
  const siteAround = siteName ? new RegExp(`^${siteName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[|\u2013\u2014:·•-]\\s*|\\s*[|\u2013\u2014:·•-]\\s*${siteName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') : null;
  const withoutSiteName = siteAround && pageTitle.replace(siteAround, '').trim() ? pageTitle.replace(siteAround, '').trim() : pageTitle;
  // [claude comment] ...or, for a site that doesn't say its name, an ending that is a part of its address ("Tide - Wikipedia" on en.wikipedia.org)
  const ending = withoutSiteName.match(/\s+[|\u2013\u2014-]\s+([^|\u2013\u2014-]+)$/);
  const letters = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  const ifEndingIsSite = ending && letters(ending[1]).length >= 3 && page.url.hostname.split('.').some((label) => letters(label) === letters(ending[1]));
  const title = ifEndingIsSite ? withoutSiteName.slice(0, ending.index).trim() : withoutSiteName;
  const date = metadata.date ? new Date(metadata.date) : null;
  const dateText = date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : '';
  const properties = [formulas.length && 'mathml', content.querySelector('svg') && 'svg'].filter(Boolean);
  const dirOf = (element) => (element.getAttribute('dir') ? ` dir="${escapeXml(element.getAttribute('dir'))}"` : '');

  zip.file('META-INF/container.xml', `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
  zip.file('OEBPS/page.css', css);
  zip.file('OEBPS/article.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${escapeXml(language)}"${dirOf(document.documentElement)}>
<head><meta charset="utf-8"/><title>${escapeXml(title)}</title><link rel="stylesheet" type="text/css" href="page.css"/></head>
<body>${bodyXhtml}</body>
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
