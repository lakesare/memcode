import JSZip from 'jszip';

// [claude comment] pages are laid out for the screen they're read on (dims in CSS px); the first epubs were laid out at this fixed A5 size, which is kept to convert their marks
const LEGACY_DIMS = { pageWidth: 560, pageHeight: 794 };

const clamp = (min, value, max) => Math.max(min, Math.min(max, value));

const geometryOf = ({ pageWidth, pageHeight }) => {
  // [claude comment] only a small margin around the text - except at LEGACY_DIMS, where old marks are converted and must find the layout they were made on
  const ifLegacy = pageWidth === LEGACY_DIMS.pageWidth && pageHeight === LEGACY_DIMS.pageHeight;
  const marginX = ifLegacy ? clamp(18, Math.round(pageWidth * 0.0786), 44) : 8;
  const marginTop = ifLegacy ? clamp(24, Math.round(pageHeight * 0.063), 50) : 8;
  const marginBottom = ifLegacy ? clamp(26, Math.round(pageHeight * 0.068), 54) : 8;
  const columnWidth = pageWidth - 2 * marginX;
  const columnHeight = pageHeight - marginTop - marginBottom;
  const columnGap = 2 * marginX + 40;
  return {
    pageWidth, pageHeight, columnWidth, columnHeight, columnGap,
    columnStep: columnWidth + columnGap,
    key:        `${pageWidth}x${pageHeight}`,
    baseCss:    `
  html{ margin: 0 !important; padding: ${marginTop}px ${marginX}px 0 !important; width: ${pageWidth}px !important; height: ${pageHeight}px !important; box-sizing: border-box !important; background: #fff; color: #000; font-family: 'Epub Serif'; }
  body{ font-family: 'Epub Serif'; line-height: 1.45; }
  img, svg, video{ max-width: 100%; max-height: ${columnHeight}px; break-inside: avoid; }
  img{ height: auto; object-fit: contain; }
  pre{ white-space: pre-wrap; }
  h1, h2, h3, h4, h5, h6{ break-after: avoid; }
  table{ max-width: 100%; }
`,
    // [claude comment] appended after the book's own css, so the book can't move the page box
    pageCss:    `
  *{ hyphens: manual !important; -webkit-hyphens: manual !important; }
  body{ display: block !important; margin: 0 !important; padding: 0 !important; width: ${columnWidth}px !important; max-width: none !important; height: ${columnHeight}px !important; min-height: 0 !important; max-height: none !important; columns: ${columnWidth}px auto !important; column-gap: ${columnGap}px !important; column-fill: auto !important; overflow: visible !important; position: relative !important; }
`
  };
};

const XHTML = 'http://www.w3.org/1999/xhtml';
const XLINK = 'http://www.w3.org/1999/xlink';
const EMPTY_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

const MEDIA_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp',
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', css: 'text/css'
};

const SUBSET_TESTS = {
  'latin-ext': /[\u0100-\u02ff\u1e00-\u1eff]/,
  greek:       /[\u0370-\u03ff]/,
  cyrillic:    /[\u0400-\u045f\u0490-\u04b1]/
};

const extensionOf = (filePath) => filePath.split('.').pop().toLowerCase();

const resolvePath = (base, relative) => {
  const clean = decodeURIComponent(relative.split('#')[0].split('?')[0]);
  if (!clean) return base;
  const parts = clean.startsWith('/') ? [] : base.split('/').slice(0, -1);
  clean.split('/').forEach((part) => {
    if (part === '..') { parts.pop(); } else if (part !== '.' && part !== '') { parts.push(part); }
  });
  return parts.join('/');
};

const bytesToBase64 = (bytes) => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

const escapeCdata = (css) => css.replace(/]]>/g, ']] >');

let bundledFontsPromise = null;
const getBundledFonts = () => {
  if (!bundledFontsPromise) {
    bundledFontsPromise = (async () => {
      const faces = await (await fetch('/epub-fonts/fonts.json')).json();
      return Promise.all(faces.map(async (face) => {
        const bytes = new Uint8Array(await (await fetch(`/epub-fonts/${face.file}`)).arrayBuffer());
        return {
          subset: face.subset,
          css:    `@font-face{ font-family: '${face.family}'; font-style: ${face.style}; font-weight: ${face.weight}; unicode-range: ${face.unicodeRange}; src: url(data:font/woff2;base64,${bytesToBase64(bytes)}) format('woff2'); }`
        };
      }));
    })();
    bundledFontsPromise.catch(() => { bundledFontsPromise = null; });
  }
  return bundledFontsPromise;
};

// [claude comment] the first family in the list that says what kind of font it is - "system-ui, Roboto, sans-serif" is a sans list
const genericFamilyOf = (names) => {
  for (const name of names) {
    const lower = name.toLowerCase();
    if (/mono|courier|consol|code|menlo|typewriter/.test(lower)) {
      return 'Epub Mono';
    } else if (/sans|arial|helvetica|verdana|tahoma|gothic|calibri|segoe|roboto|open|system-ui|-apple-system|blinkmacsystemfont|inter|ubuntu|noto sans/.test(lower)) {
      return 'Epub Sans';
    } else if (/serif|times|georgia|garamond|palatino|cambria|libertin|minion|charter|baskerville|caslon|didot|bodoni|merriweather|lora|literata/.test(lower)) {
      return 'Epub Serif';
    }
  }
  return 'Epub Serif';
};

// [claude comment] keeps the fonts the book brings, every other family becomes one of the bundled fonts - system fonts differ between devices and would paginate the book differently
const remapFamilies = (value, embeddedFamilies) => {
  const names = value.split(',').map((name) => name.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  const kept = names.filter((name) => embeddedFamilies.has(name.toLowerCase()));
  const fallback = genericFamilyOf(names.filter((name) => !embeddedFamilies.has(name.toLowerCase())));
  return [...kept.map((name) => `'${name.replace(/'/g, '')}'`), `'${fallback}'`].join(', ');
};

// [claude comment] also turns page breaks into column breaks - every page here is one column, and a page break means nothing inside columns
const remapCss = (css, embeddedFamilies) => {
  const parts = css.split(/(@font-face\s*{[^}]*})/i);
  return parts.map((part) => (
    /^@font-face/i.test(part) ?
      part :
      part
        .replace(/font-family\s*:\s*([^;}!]+)/gi, (_, value) => `font-family: ${remapFamilies(value, embeddedFamilies)}`)
        .replace(/page-break-(before|after)\s*:\s*(always|left|right)/gi, 'break-$1: column')
        .replace(/(^|[^-])break-(before|after)\s*:\s*(page|left|right|recto|verso)/gi, '$1break-$2: column')
  )).join('');
};

const createEpubBook = async (bytes) => {
  const zip = await JSZip.loadAsync(bytes);
  const readText = (filePath) => {
    const file = zip.file(filePath);
    return file ? file.async('string') : Promise.resolve(null);
  };

  const dataUrls = {};
  const dataUrlOf = (filePath) => {
    if (!dataUrls[filePath]) {
      const file = zip.file(filePath);
      dataUrls[filePath] = file ?
        file.async('base64').then((base64) => `data:${MEDIA_TYPES[extensionOf(filePath)] || 'application/octet-stream'};base64,${base64}`) :
        Promise.resolve(EMPTY_IMAGE);
    }
    return dataUrls[filePath];
  };

  const inlineCssUrls = async (css, cssPath) => {
    const urls = [...new Set([...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)].map((match) => match[1]))]
      .filter((url) => !/^(data|https?):/i.test(url));
    const replacements = await Promise.all(urls.map((url) => dataUrlOf(resolvePath(cssPath, url))));
    let result = css.replace(/@import[^;]+;/gi, '');
    urls.forEach((url, i) => { result = result.split(url).join(replacements[i]); });
    return result;
  };

  const container = await readText('META-INF/container.xml');
  const opfPath = container && (container.match(/full-path\s*=\s*["']([^"']+)["']/) || [])[1];
  const opfText = opfPath && await readText(opfPath);
  if (!opfText) throw new Error("This epub has no readable list of chapters");
  const opf = new DOMParser().parseFromString(opfText, 'application/xml');
  const manifest = {};
  Array.from(opf.getElementsByTagNameNS('*', 'item')).forEach((item) => {
    manifest[item.getAttribute('id')] = { path: resolvePath(opfPath, item.getAttribute('href')), mediaType: item.getAttribute('media-type') || '' };
  });
  const chapterPaths = Array.from(opf.getElementsByTagNameNS('*', 'itemref'))
    .map((itemref) => manifest[itemref.getAttribute('idref')])
    .filter((item) => item && /html|xml/.test(item.mediaType + item.path))
    .map((item) => item.path);

  const cssCache = {};
  const cssOf = (cssPath) => {
    if (!cssCache[cssPath]) cssCache[cssPath] = readText(cssPath).then((css) => (css ? inlineCssUrls(css, cssPath) : ''));
    return cssCache[cssPath];
  };

  // [claude comment] a chapter becomes a template: its css, and its body as xhtml with every image's address left out, so a page can be drawn with only its own images decoded
  const buildChapter = async (chapterPath) => {
    const text = await readText(chapterPath);
    if (!text) return null;
    let doc = new DOMParser().parseFromString(text, 'application/xhtml+xml');
    if (doc.getElementsByTagName('parsererror').length) doc = new DOMParser().parseFromString(text, 'text/html');
    const body = doc.getElementsByTagName('body')[0];
    if (!body) return null;

    const cssParts = [];
    for (const element of Array.from(doc.querySelectorAll('link, style'))) {
      if (element.localName === 'link') {
        if (/stylesheet/i.test(element.getAttribute('rel') || '') && element.getAttribute('href')) cssParts.push(await cssOf(resolvePath(chapterPath, element.getAttribute('href'))));
      } else {
        cssParts.push(await inlineCssUrls(element.textContent, chapterPath));
      }
    }
    let css = cssParts.join('\n');
    const embeddedFamilies = new Set([...css.matchAll(/@font-face\s*{[^}]*font-family\s*:\s*['"]?([^;'"}]+)/gi)].map((match) => match[1].trim().toLowerCase()));
    css = remapCss(css, embeddedFamilies);

    body.querySelectorAll('script, iframe, object, embed, audio, video source').forEach((element) => element.remove());
    const images = [];
    let nOfFitCandidates = 0;
    for (const element of Array.from(body.querySelectorAll('*'))) {
      for (const attribute of Array.from(element.attributes)) {
        if (/^on/i.test(attribute.name)) element.removeAttribute(attribute.name);
      }
      const style = element.getAttribute('style');
      if (style && /font-family|break/i.test(style)) element.setAttribute('style', remapCss(style, embeddedFamilies));
      if (/^(math|table|pre|svg|mjx-container)$/.test(element.localName) || /(^|\s)katex(-display)?(\s|$)/.test(element.getAttribute('class') || '')) {
        element.setAttribute('data-epub-fit', String(nOfFitCandidates));
        nOfFitCandidates += 1;
      }
      if (element.localName === 'a') element.removeAttribute('href');

      const srcAttribute = element.localName === 'img' ? 'src' : (element.localName === 'image' ? (element.hasAttributeNS(XLINK, 'href') ? 'xlink:href' : 'href') : null);
      const src = srcAttribute && element.getAttribute(srcAttribute);
      if (src) {
        const index = images.length;
        images.push(/^data:/i.test(src) ? Promise.resolve(src) : dataUrlOf(resolvePath(chapterPath, src)));
        element.setAttribute('data-epub-image', String(index));
        if (srcAttribute === 'xlink:href') {
          element.setAttributeNS(XLINK, 'xlink:href', `epub-image-${index}`);
        } else {
          element.setAttribute(srcAttribute, `epub-image-${index}`);
        }
      }
    }

    const serializer = new XMLSerializer();
    const content = Array.from(body.childNodes).map((node) => serializer.serializeToString(node)).join('');
    const attributesOf = (element) => ['class', 'lang', 'dir', 'xml:lang']
      .filter((name) => element && element.getAttribute(name))
      .map((name) => ` ${name}="${element.getAttribute(name).replace(/"/g, '&quot;')}"`).join('');
    const subsets = ['latin', ...Object.keys(SUBSET_TESTS).filter((subset) => SUBSET_TESTS[subset].test(body.textContent))];
    return {
      css, content, subsets,
      htmlAttributes: attributesOf(doc.documentElement),
      bodyAttributes: attributesOf(body),
      imageUrls:      await Promise.all(images)
    };
  };

  // [claude comment] the same svg document is used to measure a chapter (in an iframe) and to draw its pages (as an image), so both see exactly the same layout
  // [claude comment] no viewBox at scale 1: an svg shown in an iframe is otherwise shrunk to fit the iframe, and the measurements with it
  const contentOf = (chapter, imagesShown = null) =>
    chapter.content.replace(/epub-image-(\d+)/g, (_, index) =>
      (!imagesShown || imagesShown.has(Number(index)) ? chapter.imageUrls[index] : EMPTY_IMAGE)
    );

  const cssOfChapter = async (chapter, geometry) => {
    const fonts = (await getBundledFonts()).filter((face) => chapter.subsets.includes(face.subset)).map((face) => face.css).join('\n');
    return `${fonts}\n${geometry.baseCss}\n${chapter.css}\n${geometry.pageCss}`;
  };

  const svgOf = async (chapter, geometry, { columnIndex = 0, scale = 1, imagesShown = null, imageSizes = null, fits = null, theme = null } = {}) => {
    const fitCss = fits ? fits.map(([index, factor]) => `[data-epub-fit="${index}"]{ zoom: ${factor} !important; }`).join('\n') : '';
    const hiddenImageSizes = imagesShown && imageSizes ?
      imageSizes.map((size, index) => (imagesShown.has(index) || !size ? '' : `[data-epub-image="${index}"]{ width: ${size[0]}px !important; height: ${size[1]}px !important; }`)).join('\n') :
      '';
    const content = contentOf(chapter, imagesShown);
    // [claude comment] a theme recolours the text and the page, not the images
    const themeCss = theme && !theme.ifOwnColors ? `html{ background: ${theme.background} !important; color: ${theme.color} !important; } body, body *:not(img):not(svg):not(image){ color: ${theme.color} !important; background-color: transparent !important; border-color: currentColor !important; }` : '';
    const css = `${await cssOfChapter(chapter, geometry)}\n${hiddenImageSizes}\n${fitCss}\n${themeCss}\nbody{ transform: translateX(${-columnIndex * geometry.columnStep}px) !important; }`;
    const { pageWidth, pageHeight } = geometry;
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="${XLINK}" width="${pageWidth * scale}" height="${pageHeight * scale}"${scale === 1 ? '' : ` viewBox="0 0 ${pageWidth} ${pageHeight}"`}>` +
      `<foreignObject x="0" y="0" width="${pageWidth}" height="${pageHeight}">` +
      `<html xmlns="${XHTML}"${chapter.htmlAttributes}><head><style><![CDATA[${escapeCdata(css)}]]></style></head>` +
      `<body${chapter.bodyAttributes}>${content}</body></html>` +
      '</foreignObject></svg>';
  };

  // [claude comment] chapters are built once per book and reused by every layout
  const builtChapters = {};
  const chapterAt = (index) => {
    if (!(index in builtChapters)) builtChapters[index] = buildChapter(chapterPaths[index]);
    return builtChapters[index];
  };

  return { zip, chapterPaths, chapterAt, svgOf, contentOf };
};

// [claude comment] lines of text as pdf.js-like items (for search, snapping, trim), and every word with its place in the chapter's text - [page, start, end, x, width, top, bottom], start/end counting characters of the chapter's text nodes - so marks can be tied to the text rather than to a page
const textOfLayout = (doc, body, geometry) => {
  const bodyRect = body.getBoundingClientRect();
  const pageOf = (rect) => Math.max(0, Math.floor((rect.left - bodyRect.left + geometry.columnGap / 2) / geometry.columnStep));
  const round = (number) => Math.round(number * 10) / 10;
  const items = [];
  const words = [];
  const push = (rect, str, fontSize) => {
    const page = pageOf(rect);
    const x = rect.left - page * geometry.columnStep;
    const yCenter = rect.top + rect.height * 0.55;
    items.push({ page, str, x, width: rect.width, baseline: yCenter + fontSize * 0.32, fontSize });
  };
  const range = doc.createRange();
  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue;
    const nodeOffset = offset;
    offset += text.length;
    if (!text.trim() || !node.parentElement) continue;
    const fontSize = parseFloat(doc.defaultView.getComputedStyle(node.parentElement).fontSize) || 16;
    // [claude comment] the words on one line of this text node are joined back into one line item
    let line = null;
    const flush = () => {
      if (line) push(line.rect, text.slice(line.start, line.end).replace(/\s+/g, ' ').trim(), fontSize);
      line = null;
    };
    for (const match of text.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0 && rect.height > 0);
      if (rects.length === 0) continue;
      const rect = rects[0];
      const page = pageOf(rect);
      words.push([page, nodeOffset + match.index, nodeOffset + match.index + match[0].length, round(rect.left - page * geometry.columnStep), round(rect.width), round(rect.top), round(rect.bottom)]);
      if (line && Math.abs(rect.top - line.rect.top) < fontSize * 0.5 && page === pageOf(line.rect)) {
        const left = Math.min(line.rect.left, rect.left);
        const right = Math.max(line.rect.right, rect.right);
        line.rect = { left, right, top: line.rect.top, bottom: line.rect.bottom, width: right - left, height: line.rect.height };
        line.end = match.index + match[0].length;
      } else {
        flush();
        line = { rect, start: match.index, end: match.index + match[0].length };
      }
      if (rects.length > 1) {
        flush();
        rects.slice(1).forEach((extra) => push(extra, '', fontSize));
      }
    }
    flush();
  }
  return { items: items.filter((item) => item.str), words };
};

// [claude comment] lays a chapter out in a hidden iframe: how many pages it takes, where its text is, and which images are on which page
// [claude comment] chapters with the same css reuse the loaded document and only swap the body - loading a book's embedded fonts again for every chapter is what takes time
const measureChapter = async (book, chapter, iframe, geometry) => {
  const documentKey = `${geometry.key}|${chapter.subsets.join()}|${chapter.htmlAttributes}|${chapter.css}`;
  if (iframe.documentKey === documentKey && iframe.contentDocument) {
    const doc = iframe.contentDocument;
    const body = doc.getElementsByTagNameNS(XHTML, 'body')[0];
    Array.from(body.attributes).forEach((attribute) => body.removeAttribute(attribute.name));
    const holder = new DOMParser().parseFromString(`<body xmlns="${XHTML}" xmlns:xlink="${XLINK}"${chapter.bodyAttributes}>${book.contentOf(chapter)}</body>`, 'application/xml').documentElement;
    Array.from(holder.attributes).filter((attribute) => !attribute.name.startsWith('xmlns')).forEach((attribute) => body.setAttribute(attribute.name, attribute.value));
    body.replaceChildren(...Array.from(holder.childNodes).map((node) => doc.importNode(node, true)));
  } else {
    const url = URL.createObjectURL(new Blob([await book.svgOf(chapter, geometry)], { type: 'image/svg+xml' }));
    try {
      await new Promise((resolve, reject) => {
        iframe.onload = resolve;
        iframe.onerror = reject;
        iframe.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
    iframe.documentKey = documentKey;
  }
  const doc = iframe.contentDocument;
  // [claude comment] fonts only start loading once the text is laid out, so measuring right after load would see the fallback font
  doc.documentElement.getBoundingClientRect();
  if (doc.fonts) {
    await Promise.all(Array.from(doc.fonts).filter((face) => face.status !== 'loaded').map((face) => face.load().catch(() => null)));
    await doc.fonts.ready;
  }
  await Promise.all(Array.from(doc.getElementsByTagNameNS(XHTML, 'img')).map((img) => (img.decode ? img.decode().catch(() => null) : null)));
  const body = doc.getElementsByTagNameNS(XHTML, 'body')[0];
  const bodyRect = body.getBoundingClientRect();
  const pageOf = (rect) => Math.max(0, Math.floor((rect.left - bodyRect.left + geometry.columnGap / 2) / geometry.columnStep));

  // [claude comment] a block wider than the column (a long formula, a wide table) can't be scrolled on a page, so it is shrunk to fit - before the text is measured, as shrinking moves everything after it
  const fits = [];
  doc.querySelectorAll('[data-epub-fit]').forEach((element) => {
    if (element.parentElement && element.parentElement.closest('[data-epub-fit][style*="zoom"]')) return;
    const rect = element.getClientRects()[0];
    if (!rect) return;
    const columnRight = bodyRect.left + pageOf(rect) * geometry.columnStep + geometry.columnWidth;
    const width = Math.max(rect.width, element.scrollWidth || 0);
    if (rect.left + width > columnRight + 1) {
      const factor = Math.round(Math.max(0.4, (columnRight - rect.left) / width) * 1000) / 1000;
      element.style.zoom = String(factor);
      fits.push([Number(element.getAttribute('data-epub-fit')), factor]);
    }
  });
  const { items, words } = textOfLayout(doc, body, geometry);
  const imagePages = chapter.imageUrls.map(() => new Set());
  const imageSizes = chapter.imageUrls.map(() => null);
  doc.querySelectorAll('[data-epub-image]').forEach((element) => {
    const index = Number(element.getAttribute('data-epub-image'));
    const rect = element.getBoundingClientRect();
    if (element.localName === 'img') imageSizes[index] = [rect.width, rect.height];
    Array.from(element.getClientRects()).forEach((part) => {
      for (let page = pageOf({ left: part.left }); page <= pageOf({ left: part.right - 1 }); page++) imagePages[index].add(page);
    });
  });
  const lastPageWithContent = Math.max(0, ...items.map((item) => item.page), ...imagePages.flatMap((pages) => [...pages]));
  const nOfColumns = Math.max(1, Math.round((body.scrollWidth + geometry.columnGap) / geometry.columnStep));
  const round = (number) => Math.round(number * 100) / 100;
  return {
    nOfPages:   Math.min(nOfColumns, lastPageWithContent + 1),
    items:      items.map((item) => ({ ...item, x: round(item.x), width: round(item.width), baseline: round(item.baseline), fontSize: round(item.fontSize) })),
    words,
    imagePages: imagePages.map((pages) => [...pages]),
    imageSizes,
    fits
  };
};

const transformOf = (m1, m2) => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
];

// [claude comment] the subset of pdf.js the reader uses (Util.transform), for books that aren't pdfs
const pdfjsLike = { Util: { transform: transformOf } };

const loadImage = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('Could not draw this page of the epub'));
  img.src = url;
});

const LAYOUT_CACHE = 'epub_layouts_v1';
const LAYOUT_VERSION = 6;

// [claude comment] measuring a book takes seconds, so each device keeps its measurements per page size - Chrome and Firefox lay text out slightly differently, so the browser engine is part of the key
const layoutUrlOf = (cacheKey, geometry) => `/epub-layouts/${cacheKey}/${LAYOUT_VERSION}/${geometry.key}/${/firefox/i.test(navigator.userAgent) ? 'gecko' : 'blink'}`;

const readCachedLayouts = async (cacheKey, geometry) => {
  try {
    const cache = await caches.open(LAYOUT_CACHE);
    const response = await cache.match(layoutUrlOf(cacheKey, geometry));
    return response ? await response.json() : null;
  } catch {
    return null;
  }
};

const writeCachedLayouts = async (cacheKey, geometry, layouts) => {
  try {
    const cache = await caches.open(LAYOUT_CACHE);
    await cache.put(layoutUrlOf(cacheKey, geometry), new Response(JSON.stringify(layouts), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    // [claude comment] without the cache the book is measured again next time
  }
};

const forgetEpubLayouts = async (cacheKey) => {
  try {
    const cache = await caches.open(LAYOUT_CACHE);
    const keys = await cache.keys();
    await Promise.all(keys.filter((request) => new URL(request.url).pathname.startsWith(`/epub-layouts/${cacheKey}/`)).map((request) => cache.delete(request)));
  } catch {
    // [claude comment] nothing cached
  }
};

// [claude comment] layouts are kept per version of the book's file, and a book never replaced keeps its old key - forgetEpubLayouts(pdf.id) still forgets all of them
const layoutKeyOf = (pdf) => (pdf.fileVersion ? `${pdf.id}/v${pdf.fileVersion}` : pdf.id);

const openEpub = (bytes) => createEpubBook(bytes);

// [claude comment] returns the same shape as loadPdf - an object that answers numPages/getPage like a pdf.js document, each page drawn from the laid-out epub - plus `epub`: the book, its page size and every page's words, for tying marks to the text
const layOutEpub = async (book, dims, onProgress, cacheKey) => {
  const geometry = geometryOf(dims);
  const cachedLayouts = cacheKey ? await readCachedLayouts(cacheKey, geometry) : null;
  const layouts = [];
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.tabIndex = -1;
  iframe.style.cssText = `position: fixed; left: -${geometry.pageWidth * 4}px; top: 0; width: ${geometry.pageWidth + 100}px; height: ${geometry.pageHeight + 100}px; border: 0; opacity: 0; pointer-events: none;`;
  document.body.appendChild(iframe);

  const chapters = [];
  const pages = [];
  try {
    for (let i = 0; i < book.chapterPaths.length; i++) {
      const built = await book.chapterAt(i);
      if (built) {
        const cached = cachedLayouts && cachedLayouts[chapters.length];
        const layout = cached && cached.contentLength === built.content.length ?
          cached :
          { ...await measureChapter(book, built, iframe, geometry), contentLength: built.content.length };
        layouts.push(layout);
        const chapterIndex = chapters.length;
        const chapter = { ...built, imageSizes: layout.imageSizes, imagePages: layout.imagePages, fits: layout.fits, firstPage: pages.length };
        for (let column = 0; column < layout.nOfPages; column++) {
          pages.push({
            chapterIndex, column,
            items: layout.items.filter((item) => item.page === column),
            words: layout.words.filter((word) => word[0] === column)
          });
        }
        chapters.push(chapter);
      }
      if (onProgress) onProgress(i + 1, book.chapterPaths.length);
    }
  } finally {
    iframe.remove();
  }
  if (pages.length === 0) throw new Error('This epub has no pages');
  if (cacheKey && !(cachedLayouts && layouts.every((layout, i) => layout === cachedLayouts[i]))) writeCachedLayouts(cacheKey, geometry, layouts);

  const { pageWidth, pageHeight } = geometry;
  const viewportOf = (scale) => ({ width: pageWidth * scale, height: pageHeight * scale, scale, transform: [scale, 0, 0, -scale, 0, pageHeight * scale] });
  const pageObjects = {};
  const getPage = (pageNumber) => {
    const page = pages[pageNumber - 1];
    if (!page) return Promise.reject(new Error(`No page ${pageNumber}`));
    if (!pageObjects[pageNumber]) {
      const chapter = chapters[page.chapterIndex];
      pageObjects[pageNumber] = {
        getViewport: ({ scale }) => viewportOf(scale),
        getTextContent: () => Promise.resolve({
          items: page.items.map((item) => ({
            str:       item.str,
            width:     item.width,
            height:    item.fontSize,
            transform: [item.fontSize, 0, 0, item.fontSize, item.x, pageHeight - item.baseline]
          }))
        }),
        render: ({ canvasContext, viewport, transform, theme }) => {
          let cancelled = false;
          const promise = (async () => {
            const imagesShown = new Set(chapter.imagePages.map((pagesOfImage, index) => (pagesOfImage.includes(page.column) ? index : -1)).filter((index) => index >= 0));
            const svg = await book.svgOf(chapter, geometry, { columnIndex: page.column, scale: viewport.scale, imagesShown, imageSizes: chapter.imageSizes, fits: chapter.fits, theme });
            if (cancelled) throw Object.assign(new Error('Rendering cancelled'), { name: 'RenderingCancelledException' });
            // [claude comment] a data: url, not a blob: one - Chrome taints the canvas for an svg image with html inside it loaded from a blob
            const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
            const img = await loadImage(url);
            if (cancelled) throw Object.assign(new Error('Rendering cancelled'), { name: 'RenderingCancelledException' });
            canvasContext.save();
            if (transform) canvasContext.transform(...transform);
            canvasContext.fillStyle = theme ? theme.background : '#fff';
            canvasContext.fillRect(0, 0, viewport.width, viewport.height);
            canvasContext.drawImage(img, 0, 0, viewport.width, viewport.height);
            canvasContext.restore();
          })();
          return { promise, cancel: () => { cancelled = true; } };
        },
        cleanup: () => {}
      };
    }
    return Promise.resolve(pageObjects[pageNumber]);
  };

  const pdfDocument = { numPages: pages.length, getPage };
  const pageSizes = pages.map(() => ({ width: pageWidth, height: pageHeight }));
  return {
    pdfjs: pdfjsLike, pdfDocument, pageSizes, loadingTask: { destroy: () => {} },
    epub:  { book, dims: { pageWidth, pageHeight }, pages: pages.map((page) => ({ chapterIndex: page.chapterIndex, words: page.words })) }
  };
};

// [claude comment] the title the book gives itself, nicer than file names like "Author - Title (2019, Publisher) - libgen.li.epub"
const epubTitleOf = async (file) => {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const container = await zip.file('META-INF/container.xml')?.async('string');
  const opfPath = container && (container.match(/full-path\s*=\s*["']([^"']+)["']/) || [])[1];
  const opfText = opfPath && await zip.file(opfPath)?.async('string');
  const opf = opfText && new DOMParser().parseFromString(opfText, 'application/xml');
  const title = opf && opf.getElementsByTagNameNS('*', 'title')[0];
  return title && title.textContent.trim() ? title.textContent.trim() : null;
};

export { openEpub, layOutEpub, forgetEpubLayouts, epubTitleOf, layoutKeyOf, LEGACY_DIMS };
