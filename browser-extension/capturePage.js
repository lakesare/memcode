// [claude comment] runs in the page being saved (background.js): the page as it looks - each visible element with its computed typography (fonts, sizes relative to the page's main text size, colours, spacing, borders, backgrounds) as a shared class, and without layout (widths, positions, flex, grid, media queries), which the reader does itself; formulas become MathML
(() => {
  const PHRASING = new Set(['span', 'a', 'em', 'strong', 'b', 'i', 'code', 'small', 'sup', 'sub', 'abbr', 'time', 'label', 'mark', 'kbd', 'var', 's', 'u', 'cite', 'q', 'samp', 'del', 'ins', 'dfn', 'bdi', 'bdo', 'data', 'font']);
  const KEEP_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'pre', 'figure', 'figcaption', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'section', ...PHRASING]);
  const SKIP_TAGS = new Set(['script', 'style', 'link', 'meta', 'noscript', 'template', 'iframe', 'object', 'embed', 'button', 'input', 'select', 'textarea', 'dialog', 'audio', 'video', 'source', 'track', 'map', 'area', 'head', 'title', 'nav']);
  const LANDMARKS = 'nav, aside, [role="navigation"], [role="complementary"], [role="search"]';
  const MATHML = 'http://www.w3.org/1998/Math/MathML';
  const pageWindow = window.wrappedJSObject ? window.wrappedJSObject : window;

  // [claude comment] the page's one <article> (or else one <main>), with its title when that sits above it; otherwise the whole page, minus navigation, sidebars and the site's own header and footer
  const articles = document.querySelectorAll('article');
  const mains = document.querySelectorAll('main, [role="main"]');
  const root = articles.length === 1 ? articles[0] : (mains.length === 1 ? mains[0] : document.body);
  const firstH1 = document.querySelector('h1');
  const titleAbove = root !== document.body && firstH1 && !root.contains(firstH1) && (firstH1.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING) ? firstH1 : null;
  const ifDropped = (element) => element.matches(LANDMARKS) || (element.matches('header, footer, [role="banner"], [role="contentinfo"]') && !(element.parentElement && element.parentElement.closest('article, main, [role="main"]')));

  const parseColor = (value) => {
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const [r, g, b, a] = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r, g, b, a: a === undefined ? 1 : a };
  };
  const luminance = ({ r, g, b }) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  let pageBackground = { r: 255, g: 255, b: 255, a: 1 };
  for (let element = root; element; element = element.parentElement) {
    const color = parseColor(getComputedStyle(element).backgroundColor);
    if (color && color.a > 0.5) {
      pageBackground = color;
      break;
    }
  }
  // [claude comment] a dark page gets each colour's lightness flipped (hue kept), so it reads on the reader's light page
  const ifDark = luminance(pageBackground) < 0.4;
  const flipped = ({ r, g, b, a }) => {
    const [rr, gg, bb] = [r / 255, g / 255, b / 255];
    const max = Math.max(rr, gg, bb);
    const min = Math.min(rr, gg, bb);
    const lightness = (max + min) / 2;
    let hue = 0;
    let saturation = 0;
    if (max !== min) {
      const d = max - min;
      saturation = lightness > 0.5 ? d / (2 - max - min) : d / (max + min);
      hue = (max === rr ? (gg - bb) / d + (gg < bb ? 6 : 0) : (max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4)) / 6;
    }
    const l = 1 - lightness;
    const channel = (p, q, t) => {
      const u = t < 0 ? t + 1 : (t > 1 ? t - 1 : t);
      if (u < 1 / 6) return p + (q - p) * 6 * u;
      if (u < 1 / 2) return q;
      if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + saturation) : l + saturation - l * saturation;
    const p = 2 * l - q;
    const rgb = saturation === 0 ? [l, l, l] : [channel(p, q, hue + 1 / 3), channel(p, q, hue), channel(p, q, hue - 1 / 3)];
    return { r: Math.round(rgb[0] * 255), g: Math.round(rgb[1] * 255), b: Math.round(rgb[2] * 255), a };
  };
  const colorOut = (value) => {
    const color = parseColor(value);
    if (!color) return value;
    const { r, g, b, a } = ifDark ? flipped(color) : color;
    return a < 1 ? `rgba(${r},${g},${b},${a})` : `rgb(${r},${g},${b})`;
  };
  const ifPageBackground = (color) => Math.abs(color.r - pageBackground.r) + Math.abs(color.g - pageBackground.g) + Math.abs(color.b - pageBackground.b) < 12;

  // [claude comment] the size most of the page's text is in becomes 16px - the reader's text size setting scales every saved page the same way
  const sizes = {};
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue.trim();
    if (text && node.parentElement) {
      const style = getComputedStyle(node.parentElement);
      if (style.display !== 'none' && style.visibility !== 'hidden') {
        const px = Math.round(parseFloat(style.fontSize) * 2) / 2;
        sizes[px] = (sizes[px] ? sizes[px] : 0) + text.length;
      }
    }
  }
  const mostUsed = Object.entries(sizes).sort((a, b) => b[1] - a[1])[0];
  const base = Math.min(24, Math.max(12, mostUsed ? Number(mostUsed[0]) : 16));
  const rem = (px) => `${Math.round((px / base) * 1000) / 1000}rem`;
  const em = (px, fontPx) => `${Math.round((px / fontPx) * 1000) / 1000}em`;

  const out = document.implementation.createHTMLDocument('');
  const classes = new Map();
  const classOf = (style) => {
    if (!style) return null;
    if (!classes.has(style)) classes.set(style, `mc${classes.size}`);
    return classes.get(style);
  };
  const styleString = (declarations) => Object.entries(declarations).map(([name, value]) => `${name}:${value}`).join(';');
  const families = new Set();
  // [claude comment] formula drawings kept as they are ('katex' / 'mjx-'), whose css rules and fonts come along
  const islands = new Set();

  const typographyOf = (style, parent, ifBlock) => {
    const fontPx = parseFloat(style.fontSize);
    const all = {
      'font-family':       style.fontFamily,
      'font-size':         rem(fontPx),
      'font-weight':       style.fontWeight,
      'font-style':        style.fontStyle,
      'font-variant-caps': style.fontVariantCaps,
      'text-transform':    style.textTransform,
      'letter-spacing':    style.letterSpacing === 'normal' ? 'normal' : em(parseFloat(style.letterSpacing), fontPx),
      'line-height':       style.lineHeight === 'normal' ? 'normal' : String(Math.round((parseFloat(style.lineHeight) / fontPx) * 100) / 100),
      color:               colorOut(style.color),
      'white-space':       /pre/.test(style.whiteSpace) ? 'pre-wrap' : 'normal',
      'list-style-type':   style.listStyleType,
      ...(ifBlock ? { 'text-align': /^(start|-webkit-auto)$/.test(style.textAlign) ? 'left' : style.textAlign.replace('-webkit-', '') } : {})
    };
    const own = {};
    Object.entries(all).forEach(([name, value]) => {
      if (!parent || parent[name] !== value) own[name] = value;
    });
    families.add(style.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''));
    return { all: { ...(parent ? parent : {}), ...all }, own, fontPx };
  };

  const boxOf = (style, fontPx, ifBlock) => {
    const box = {};
    const px = (name) => parseFloat(style[name]) || 0;
    if (ifBlock) {
      if (px('marginTop') > 0) box['margin-top'] = rem(px('marginTop'));
      if (px('marginBottom') > 0) box['margin-bottom'] = rem(px('marginBottom'));
    }
    // [claude comment] large equal side margins only centred the column on a wide screen
    const [left, right] = [px('marginLeft'), px('marginRight')];
    if (!(Math.abs(left - right) < 2 && left > base)) {
      if (left > 0 && left <= 4 * base) box['margin-left'] = rem(left);
      if (right > 0 && right <= 4 * base) box['margin-right'] = rem(right);
    }
    [['paddingTop', 'padding-top'], ['paddingBottom', 'padding-bottom'], ['paddingLeft', 'padding-left'], ['paddingRight', 'padding-right']].forEach(([name, property]) => {
      if (px(name) > 0) box[property] = rem(Math.min(px(name), 4 * base));
    });
    ['Top', 'Right', 'Bottom', 'Left'].forEach((side) => {
      const width = parseFloat(style[`border${side}Width`]);
      const lineStyle = style[`border${side}Style`];
      if (width > 0 && lineStyle !== 'none' && lineStyle !== 'hidden') box[`border-${side.toLowerCase()}`] = `${Math.min(width, 6)}px ${lineStyle} ${colorOut(style[`border${side}Color`])}`;
    });
    if (parseFloat(style.borderTopLeftRadius) > 0) box['border-radius'] = `${Math.min(parseFloat(style.borderTopLeftRadius), 16)}px`;
    const background = parseColor(style.backgroundColor);
    if (background && background.a > 0.05 && !ifPageBackground(background)) box['background-color'] = colorOut(style.backgroundColor);
    if (style.textDecorationLine && style.textDecorationLine !== 'none') {
      box['text-decoration-line'] = style.textDecorationLine;
      box['text-decoration-color'] = colorOut(style.textDecorationColor);
      if (style.textDecorationStyle !== 'solid') box['text-decoration-style'] = style.textDecorationStyle;
    }
    if (/^(super|sub|middle|top|bottom|text-top|text-bottom)$/.test(style.verticalAlign)) box['vertical-align'] = style.verticalAlign;
    if (ifBlock && parseFloat(style.textIndent)) box['text-indent'] = em(parseFloat(style.textIndent), fontPx);
    return box;
  };

  // [claude comment] ::before / ::after text (labels like "Lemma", "✓") becomes a real span, so it can be read and marked
  const pseudoOf = (element, which, parentTypography) => {
    const style = getComputedStyle(element, which);
    if (!/^"/.test(style.content)) return null;
    const text = style.content.replace(/^"|"$/g, '').replace(/\\([0-9a-fA-F]{1,6})\s?/g, (whole, hex) => String.fromCodePoint(parseInt(hex, 16))).replace(/\\(.)/g, '$1');
    if (!text.trim()) return null;
    const span = out.createElement('span');
    const className = classOf(styleString({ ...typographyOf(style, parentTypography, false).own, ...boxOf(style, parseFloat(style.fontSize), false) }));
    if (className) span.setAttribute('class', className);
    span.textContent = text;
    return span;
  };

  const ifShown = (element) => {
    if (SKIP_TAGS.has(element.localName) || ifDropped(element)) return false;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility === 'visible' && style.position !== 'fixed' && parseFloat(style.opacity) >= 0.05 && rect.width > 0 && rect.height > 0;
  };
  // [claude comment] a flex or grid container whose shown children sit side by side - they become inline-blocks, which wrap in a narrow column
  const ifRow = (element) => {
    const children = Array.from(element.children).filter(ifShown);
    if (children.length < 2) return false;
    const first = children[0].getBoundingClientRect();
    return children.slice(1).some((child) => {
      const rect = child.getBoundingClientRect();
      return rect.top < first.bottom - 2 && rect.bottom > first.top + 2 && rect.left >= first.right - 2;
    });
  };

  const mathFromString = (markup) => {
    const holder = out.createElement('div');
    holder.innerHTML = markup;
    return holder.querySelector('math');
  };
  // [claude comment] MathML for a formula drawing: MathML kept next to it (KaTeX, MathJax's assistive MathML), MathJax 3's own MathML, or MathJax 2's TeX for the server to turn into MathML
  const mathOf = (drawing) => {
    const math = drawing.querySelector('math');
    if (math) return out.importNode(math, true);
    try {
      const mathJax = pageWindow.MathJax;
      if (mathJax && mathJax.startup && mathJax.startup.document) {
        const items = mathJax.startup.document.getMathItemsWithin(drawing);
        if (items && items.length) return mathFromString(mathJax.startup.toMML(items[0].root));
      }
    } catch {
      // [claude comment] not a MathJax 3 page, or MathJax refused - the drawing is kept as it is
    }
    const frame = /-Frame$/.test(drawing.id) ? drawing : drawing.querySelector('[id$="-Frame"]');
    const script = frame ? document.getElementById(frame.id.replace(/-Frame$/, '')) : null;
    if (script && /^math\/tex/.test(script.type)) {
      const placeholder = out.createElementNS(MATHML, 'math');
      placeholder.setAttribute('data-tex', script.textContent);
      if (/mode=display/.test(script.type)) placeholder.setAttribute('display', 'block');
      return placeholder;
    }
    return null;
  };
  const ifDisplayMath = (drawing) => drawing.getAttribute('display') === 'true' || drawing.classList.contains('katex-display') || drawing.classList.contains('MathJax_Display') || !!drawing.closest('.katex-display, .MathJax_Display');

  const walk = (element, outParent, parentTypography, parentRow) => {
    const style = element.nodeType === Node.ELEMENT_NODE ? getComputedStyle(element) : null;
    const ifFlexy = style && /flex|grid/.test(style.display);
    const gap = ifFlexy && !parentRow ? parseFloat(style.rowGap) || 0 : 0;
    const row = ifFlexy && ifRow(element);
    let ifFirst = true;
    Array.from(element.childNodes).forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        // [claude comment] flex and grid containers ignore the whitespace between their items, blocks don't
        if (!(ifFlexy && !node.nodeValue.trim())) outParent.appendChild(out.createTextNode(node.nodeValue));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || SKIP_TAGS.has(node.localName) || ifDropped(node)) return;
      const tag = node.localName;
      const computed = getComputedStyle(node);
      if (computed.display === 'none' || computed.visibility === 'hidden' || computed.visibility === 'collapse' || parseFloat(computed.opacity) < 0.05 || computed.position === 'fixed') return;
      const rect = node.getBoundingClientRect();
      // [claude comment] text for screen readers only: a tiny clipped box
      if (rect.width * rect.height < 4 && (computed.overflow === 'hidden' || computed.clip !== 'auto' || computed.clipPath !== 'none') && computed.display !== 'contents') return;

      if (tag === 'mjx-container' || node.matches('.katex, .katex-display, .MathJax, .MathJax_Display, .MathJax_SVG, .MathJax_CHTML')) {
        const math = mathOf(node);
        if (math) {
          if (ifDisplayMath(node)) math.setAttribute('display', 'block');
          outParent.appendChild(math);
        } else if (/katex|mjx/.test(`${tag} ${node.className}`)) {
          islands.add(tag === 'mjx-container' ? 'mjx-' : 'katex');
          outParent.appendChild(out.importNode(node, true));
        }
        return;
      }
      if (tag === 'math') {
        outParent.appendChild(out.importNode(node, true));
        return;
      }
      if (tag === 'svg') {
        const copy = out.importNode(node, true);
        const liveElements = [node, ...node.querySelectorAll('*')];
        const copyElements = [copy, ...copy.querySelectorAll('*')];
        liveElements.forEach((live, index) => {
          const liveStyle = getComputedStyle(live);
          const declarations = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'display', 'visibility']
            .map((name) => {
              const value = liveStyle.getPropertyValue(name);
              return value ? `${name}:${/^(fill|stroke)$/.test(name) && /rgb/.test(value) ? colorOut(value) : value}` : '';
            }).filter(Boolean).join(';');
          copyElements[index].setAttribute('style', declarations);
          copyElements[index].removeAttribute('class');
        });
        copy.setAttribute('width', String(Math.round(rect.width)));
        copy.setAttribute('height', String(Math.round(rect.height)));
        copy.setAttribute('style', `${copy.getAttribute('style')};color:${colorOut(computed.color)};max-width:100%;height:auto;vertical-align:${computed.verticalAlign}`);
        outParent.appendChild(copy);
        return;
      }
      if (tag === 'img' || tag === 'canvas' || tag === 'picture') {
        const img = tag === 'picture' ? node.querySelector('img') : node;
        if (!img || rect.width < 2 || rect.height < 2) return;
        let src = null;
        if (tag === 'canvas') {
          try {
            src = node.toDataURL('image/png');
          } catch {
            src = null;
          }
        } else {
          src = img.currentSrc ? img.currentSrc : img.src;
          // [claude comment] a lazy image not scrolled to yet still shows its placeholder
          if ((!src || /^data:/.test(src)) && img.dataset.src) src = new URL(img.dataset.src, location.href).href;
        }
        if (!src) return;
        const copy = out.createElement('img');
        copy.setAttribute('src', src);
        if (img.alt) copy.setAttribute('alt', img.alt);
        const ifInline = /^inline/.test(computed.display) && rect.height < 2.5 * base;
        copy.setAttribute('style', `width:${rem(rect.width)};max-width:100%;height:auto;${ifInline ? `vertical-align:${computed.verticalAlign === 'baseline' ? 'middle' : computed.verticalAlign}` : 'display:block;margin:0.8rem auto'}`);
        outParent.appendChild(copy);
        return;
      }
      if (tag === 'br') {
        outParent.appendChild(out.createElement('br'));
        return;
      }
      if (tag === 'hr') {
        const hr = out.createElement('hr');
        const className = classOf(styleString(boxOf(computed, parseFloat(computed.fontSize), true)));
        if (className) hr.setAttribute('class', className);
        outParent.appendChild(hr);
        return;
      }
      if (computed.display === 'contents') {
        walk(node, outParent, parentTypography, parentRow);
        return;
      }

      let display = computed.display;
      if (row && !/^inline/.test(display)) {
        display = PHRASING.has(tag) ? 'inline' : 'inline-block';
      } else if (/flex|grid/.test(display)) {
        display = /^inline/.test(display) ? 'inline-block' : 'block';
      } else if (display === 'flow-root') {
        display = 'block';
      }
      const ifBlock = !/^inline/.test(display);
      const typography = typographyOf(computed, parentTypography, ifBlock);
      const box = boxOf(computed, typography.fontPx, ifBlock);
      if (gap > 0 && !ifFirst) box['margin-top'] = rem(Math.max(gap, parseFloat(computed.marginTop) || 0));
      ifFirst = false;
      if (row) {
        const columnGap = parseFloat(style.columnGap) || 0;
        if (columnGap > 0) box['margin-right'] = rem(columnGap);
        if (display === 'inline-block') {
          box['max-width'] = '100%';
          box['vertical-align'] = 'top';
        }
      }
      const outTag = KEEP_TAGS.has(tag) ? tag : (ifBlock ? 'div' : 'span');
      const defaultDisplay = { li: 'list-item', table: 'table', tr: 'table-row', td: 'table-cell', th: 'table-cell', thead: 'table-header-group', tbody: 'table-row-group', tfoot: 'table-footer-group', caption: 'table-caption' }[outTag];
      const declarations = { ...typography.own, ...box };
      if (display !== (defaultDisplay ? defaultDisplay : (PHRASING.has(outTag) ? 'inline' : 'block'))) declarations.display = display;
      // [claude comment] the reader's own css styles links and headings, so these always carry the page's colour and decoration
      if (tag === 'a') {
        declarations.color = typography.all.color;
        if (!declarations['text-decoration-line']) declarations['text-decoration-line'] = 'none';
      }
      const copy = out.createElement(outTag);
      const className = classOf(styleString(declarations));
      if (className) copy.setAttribute('class', className);
      if (tag === 'a' && node.href) copy.setAttribute('href', node.href);
      ['start', 'reversed', 'colspan', 'rowspan', 'lang', 'dir', 'title', 'id'].forEach((name) => {
        if (node.hasAttribute(name)) copy.setAttribute(name, node.getAttribute(name));
      });
      const before = pseudoOf(node, '::before', typography.all);
      if (before) copy.appendChild(before);
      walk(node, copy, typography.all, row);
      const after = pseudoOf(node, '::after', typography.all);
      if (after) copy.appendChild(after);
      outParent.appendChild(copy);
    });
  };

  const rootTypography = typographyOf(getComputedStyle(root), null, true);
  const snapshot = out.createElement('div');
  snapshot.setAttribute('class', ['mcsnap', classOf(styleString(rootTypography.own))].filter(Boolean).join(' '));
  if (titleAbove) walk({ childNodes: [titleAbove], nodeType: Node.DOCUMENT_FRAGMENT_NODE }, snapshot, rootTypography.all, false);
  walk(root, snapshot, rootTypography.all, false);
  out.body.appendChild(snapshot);

  // [claude comment] @font-face rules of the fonts in use, and the formula drawings' css, from the stylesheets the page can read; stylesheets from other sites are left for the server to fetch
  const faces = [];
  const islandCss = [];
  const otherSites = [];
  const absolute = (css, base) => css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, quote, address) => {
    if (/^data:/.test(address)) return whole;
    try {
      return `url("${new URL(address, base).href}")`;
    } catch {
      return 'url("")';
    }
  });
  const visit = (rules, base) => Array.from(rules).forEach((rule) => {
    if (rule.type === CSSRule.FONT_FACE_RULE) {
      const family = rule.style.getPropertyValue('font-family').trim().replace(/^["']|["']$/g, '');
      if (families.has(family) || (islands.has('katex') && /^KaTeX_/.test(family)) || (islands.has('mjx-') && /^MJX/.test(family))) faces.push(absolute(rule.cssText, base));
    } else if (rule.type === CSSRule.STYLE_RULE) {
      if (Array.from(islands).some((prefix) => rule.selectorText.includes(prefix))) islandCss.push(absolute(rule.cssText, base));
    } else if (rule.type === CSSRule.IMPORT_RULE) {
      try {
        if (rule.styleSheet) visit(rule.styleSheet.cssRules, rule.styleSheet.href ? rule.styleSheet.href : base);
      } catch {
        otherSites.push(rule.styleSheet.href);
      }
    } else if (rule.cssRules) {
      visit(rule.cssRules, base);
    }
  });
  Array.from(document.styleSheets).forEach((sheet) => {
    try {
      visit(sheet.cssRules, sheet.href ? sheet.href : location.href);
    } catch {
      if (sheet.href) otherSites.push(sheet.href);
    }
  });

  out.documentElement.setAttribute('lang', document.documentElement.lang ? document.documentElement.lang : 'en');
  if (document.documentElement.dir) out.documentElement.setAttribute('dir', document.documentElement.dir);
  out.title = document.title;
  const marker = out.createElement('meta');
  marker.setAttribute('name', 'memcode-snapshot');
  marker.setAttribute('content', '1');
  out.head.appendChild(marker);
  document.querySelectorAll('meta[property^="og:"], meta[property^="article:"], meta[name="author"], meta[name="twitter:title"], script[type="application/ld+json"]').forEach((element) => out.head.appendChild(out.importNode(element, true)));
  const reset = '.mcsnap :where(h1,h2,h3,h4,h5,h6,hr,p,ul,ol,li,dl,dt,dd,blockquote,pre,figure,figcaption,table,thead,tbody,tfoot,tr,td,th,caption,section,a,em,strong,b,i,code,small,sup,sub,abbr,time,mark,kbd,var,s,u,cite,q,samp,del,ins,dfn,div,span){margin:0;padding:0;border:0;font:inherit;color:inherit;text-decoration:inherit;background:transparent;vertical-align:baseline}\n.mcsnap :where(table){border-collapse:collapse}';
  const css = out.createElement('style');
  css.textContent = [...faces, ...islandCss, reset, ...Array.from(classes.entries()).map(([declarations, className]) => `.${className}{${declarations}}`)].join('\n');
  out.head.appendChild(css);
  otherSites.forEach((href) => {
    const link = out.createElement('link');
    link.setAttribute('rel', 'stylesheet');
    link.setAttribute('href', href);
    out.head.appendChild(link);
  });
  return { url: location.href, title: document.title, contentType: document.contentType, html: `<!DOCTYPE html>${out.documentElement.outerHTML}` };
})();
