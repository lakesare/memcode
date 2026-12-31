// [claude comment] runs in the page being saved (background.js): the page as it looks - each visible element with its computed typography (fonts, sizes relative to the page's main text size, colours, spacing, borders, backgrounds) as a shared class, and without layout (widths, positions, flex, grid, media queries), which the reader does itself; formulas become MathML
(() => {
  const PHRASING = new Set(['span', 'a', 'em', 'strong', 'b', 'i', 'code', 'small', 'sup', 'sub', 'abbr', 'time', 'label', 'mark', 'kbd', 'var', 's', 'u', 'cite', 'q', 'samp', 'del', 'ins', 'dfn', 'bdi', 'bdo', 'data', 'font']);
  const KEEP_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'pre', 'figure', 'figcaption', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'caption', 'section', ...PHRASING]);
  const SKIP_TAGS = new Set(['script', 'style', 'link', 'meta', 'noscript', 'template', 'object', 'embed', 'button', 'input', 'select', 'textarea', 'dialog', 'audio', 'source', 'track', 'map', 'area', 'head', 'title', 'nav']);
  const LANDMARKS = 'nav, aside, [role="navigation"], [role="complementary"], [role="search"]';
  const MATHML = 'http://www.w3.org/1998/Math/MathML';
  const pageWindow = window.wrappedJSObject ? window.wrappedJSObject : window;

  // [claude comment] widespread sites, tuned by hand: test() tells the site, root is where its article is (the first match), drop what inside the article isn't part of it, show what the site keeps collapsed (proofs) but belongs to the article, plainLinks shows links as the text around them (pages where almost every other word is a link)
  const SITES = [
    {
      name: 'substack-note',
      test: () => /(^|\.)substack\.com$/.test(location.hostname) && /\/note\/c-\d+/.test(location.pathname),
      root: '[class*="feedPermalinkUnit"]',
      drop: 'a.pc-borderRadius-full, span:has(> span > a[title]), div:has(> div > button[aria-label="More options"]), div:has(> div > button[aria-label="Like"]), .pc-flexWrap-wrap:has([class*="stat-"])'
    },
    {
      name: 'substack',
      test: () => !!document.querySelector('script[src^="https://substackcdn.com/bundle/"]'),
      root: 'article.newsletter-post, article.post',
      drop: [
        '[data-testid="navbar"] h1', '[role="dialog"]', '.post-ufi', '.dt-post-body ~ *', '.header-anchor-parent', '.image-link-expand',
        '.subscribe-widget', '.subscription-widget-wrap', '.subscription-widget-wrap-editor', '[data-component-name^="SubscribeWidget"]',
        'p.button-wrapper', '[data-component-name="ButtonCreateButton"]', '.captioned-button-wrap', '[data-component-name="CaptionedButtonToDOM"]',
        '.paywall', '.paywall-jump', '[data-component-name="Paywall"]', '.install-substack-app-embed', '.embedded-publication-wrap', '.embedded-post-cta-wrapper'
      ].join(', ')
    },
    {
      name: 'medium',
      test: () => /(^|\.)medium\.com$/.test(location.hostname) || !!document.querySelector('meta[property="al:android:package"][content="com.medium.reader"]'),
      root: 'article',
      drop: [
        '.speechify-ignore:has(a[href*="/tag/"])', '[aria-haspopup="dialog"]', 'a:has(img[data-testid="authorPhoto"])',
        'div:has(.pw-multi-vote-icon):not(:has([data-testid="storyTitle"], [data-testid="authorName"], .pw-post-body-paragraph))',
        'div:has(> p.pw-post-body-paragraph) > div:has(input)'
      ].join(', ')
    },
    {
      name: 'ghost',
      test: () => !!document.querySelector('meta[name="generator"][content^="Ghost"], script[src*="/ghost/portal@"], script[data-ghost], link[href*="/public/cards.min.css"]'),
      root: 'main:has(.post-hero__title), article.gh-article, article.article, article.post-full, .content-wrapper:has(> .article-open h1)',
      drop: [
        '.kg-signup-card', '.kg-cta-card', '.kg-audio-card', '.kg-video-overlay', '.kg-video-player-container', '[data-members-form]',
        '.gh-post-upgrade-cta', '.post-access-cta', '.gh-cta', '.gh-subscribe', '.gh-subscribe-form', '.footer-cta', '.gh-button-share', '.gh-author-box', '.gh-article-author-image', '.gh-article-meta a[href*="comments"]',
        '.gh-comments', '#ghost-comments-root', '.article-comments', '.gh-read-next', '.read-more-wrap', '.outpost-pub-container',
        '.post-hero__ad', '.ad-fixed__wrapper', '.byline__author-image', '.post-toc', '.post-share', '.post-author', '.post-authors', '.post-comments',
        ':is(ul, div, section):has(> a[href*="facebook.com/sharer"], > li > a[href*="facebook.com/sharer"])', '[class*="author_bio"], [class*="author-bio"], [class*="author_image"]'
      ].join(', '),
      show: '.kg-toggle-content'
    },
    {
      name: 'wikipedia',
      test: () => /(^|\.)(wikipedia|wiktionary|wikibooks|wikiversity|wikisource|wikiquote|wikivoyage|wikinews)\.org$/.test(location.hostname) && !!document.querySelector('#mw-content-text .mw-parser-output'),
      root: '#bodyContent',
      plainLinks: true,
      drop: '.mw-editsection, .mw-portlet-lang, #siteSub, #contentSub, #contentSub2, .mw-jump-link, .mw-indicators, #catlinks, .catlinks, .printfooter, .navbox, .navbox-styles, .vertical-navbox, .sidebar, .sistersitebox, .side-box, .portalbox, .noprint, .mw-empty-elt, #toc, .toc, .taxobox-edit-taxonomy'
    },
    {
      name: 'arxiv',
      test: () => /(^|\.)arxiv\.org$/.test(location.hostname) && !!document.querySelector('article.ltx_document'),
      root: 'article.ltx_document',
      drop: '.ltx_ERROR, .ltx_page_logo',
      show: '.ltx_note_outer'
    },
    {
      name: 'stackexchange',
      test: () => !!document.querySelector('#question-header h1') && !!document.querySelector('#mainbar .js-question[data-questionid]'),
      root: '#content',
      drop: '.aside-cta, .js-post-issue, .js-post-menu, .user-gravatar32, .s-avatar, .js-zone-container, .everyonelovesstackoverflow, .native-comment-ad, .js-native-comment-threaded-ad, #answers-header label, #answers-header .s-select, .js-sort-preference-change, .s-pagination, .pager-answers, [id^="comments-link-"], [id^="follow-ups-container-"]:not(:has([itemprop="comment"])), #post-form, .js-add-another-answer, .js-bottom-notice, .bottom-notice'
    },
    {
      name: 'nlab',
      test: () => /(^|\.)ncatlab\.org$/.test(location.hostname) && !!document.querySelector('#Content #revision'),
      root: '#Content',
      drop: '#pageName > span, .navigation, .rightHandSide'
    },
    {
      name: 'quanta',
      test: () => /(^|\.)quantamagazine\.org$/.test(location.hostname) && !!document.querySelector('#postBody'),
      root: '#postBody',
      keep: '.post__aside:not(:has(.post__aside__list))',
      drop: '.post__sidebar, .post__aside:has(.post__aside__list), .post__title__actions, .post__footer, .screen-reader-text',
      show: '.post__title__author-date, .iframe-placeholder'
    },
    {
      name: 'github',
      test: () => /^(www\.)?github\.com$/.test(location.hostname),
      root: 'article.markdown-body, div:has(> [data-testid="issue-viewer-issue-container"]), .js-discussion',
      drop: '[id^="file-name-id"], details:has(> video), img.avatar, img[data-testid="github-avatar"], [role="toolbar"][aria-label="Reactions"], .comment-reactions, [data-component="Flash"]:has(#signed-out-banner-sign-up), .js-timeline-item:has([id^="commits-pushed-"]), .timeline-comment-actions, .TimelineItem-badge, .zeroclipboard-container'
    },
    {
      name: 'mdn',
      test: () => location.hostname === 'developer.mozilla.org',
      root: 'main#content',
      drop: 'mdn-survey, mdn-placement-top, mdn-placement-sidebar, .reference-toc, .baseline-indicator .indicator, .baseline-indicator .browsers, .baseline-indicator .icon, .baseline-indicator .extra ul, interactive-example, mdn-button, mdn-copy-button, mdn-live-sample-result, [id^="result"]:has(+ mdn-live-sample-result), section:has(> mdn-compat-table-lazy), .article-footer',
      show: 'mdn-code-example.interactive-example, .code-example:has(> pre.interactive-example), pre.interactive-example'
    },
    {
      name: 'hackernews',
      test: () => location.hostname === 'news.ycombinator.com',
      root: '#bigbox > td',
      drop: '.votelinks > center, .navs, .reply font, form'
    },
    {
      name: 'lesswrong',
      test: () => !!document.querySelector('#postBody .PostsPage-postContent'),
      root: '#postBody',
      drop: '.LWPostsPageHeader-topRight, .LWPostsPageHeader-audioPlayerWrapper, .LWPostsPageHeader-mobileButtons, .LWPostsPageHeader-mobileHeaderVote'
    },
    {
      name: 'leanblueprint',
      test: () => !!document.querySelector('div.content-wrapper > div.main-text') && !!document.querySelector('script[src$="plastex.js"], .proof_wrapper, .thm_header_extras'),
      root: 'div.main-text',
      drop: '#doc_title, .expand-proof, .thm_header_hidden_extras',
      show: '.proof_content'
    },
    {
      name: 'mdbook',
      test: () => !!document.querySelector('#menu-bar .menu-title, #mdbook-menu-bar .menu-title') && !!document.querySelector('#content > main, #mdbook-content > main'),
      root: '#content > main, #mdbook-content > main',
      drop: '.menu-title'
    },
    {
      name: 'verso',
      test: () => !!document.querySelector('.header-title-wrapper .header-title') && !!document.querySelector('main > .content-wrapper'),
      root: 'main > .content-wrapper',
      drop: '.header-title-wrapper h1, .prev-next-buttons, .live-link'
    },
    {
      name: 'wordpress',
      test: () => !!document.querySelector('meta[name="generator"][content^="WordPress"], link[rel="https://api.w.org/"], link[href*="/wp-content/"], script[src*="/wp-content/"], script[src*="/wp-includes/"]'),
      root: 'article.hentry, div.hentry, div.post[id^="post-"], div.entry:has(.post-title)',
      drop: [
        '.site-title', '#site-title', '#header h1', '#masthead h1', '#branding h1', '.site-header h1', '[role="banner"] h1', 'footer.entry-meta', '.entry-utility',
        '.sharedaddy', '#jp-post-flair', '.jp-relatedposts', '.jetpack-likes-widget-wrapper', '.wp-block-jetpack-sharing-buttons', '.wp-block-jetpack-subscriptions', '.jetpack_subscription_widget', '.wpcnt', '.wordads-ad-wrapper',
        '[class*="-sharing"]', '[class*="share-buttons"]', '[class*="social-share"]', '.really_simple_share', '.addtoany_share_save_container', '.a2a_kit', '.mc4wp-form',
        '.yarpp-related', '.crp_related', '.related-posts', '.author-info', '.author-bio', '.saboxplugin-wrap',
        '#comments', '.comments-area', '#respond', '.comment-respond', '.wp-block-comments', '.commentlist', '.comments-link', '.edit-link',
        '.post-navigation', '.nav-links', '.wp-block-post-navigation-link'
      ].join(', ')
    }
  ];
  const site = SITES.find((one) => {
    try {
      return one.test();
    } catch {
      return false;
    }
  });

  // [claude comment] otherwise the page's one <article> (or else one <main>), with its title when that sits above it; otherwise the whole page, minus navigation, sidebars and the site's own header and footer
  const articles = document.querySelectorAll('article');
  const mains = document.querySelectorAll('main, [role="main"]');
  const siteRoot = site && site.root ? document.querySelector(site.root) : null;
  const root = siteRoot ? siteRoot : (articles.length === 1 ? articles[0] : (mains.length === 1 ? mains[0] : document.body));
  const firstH1 = document.querySelector('h1');
  const titleAbove = root !== document.body && firstH1 && !root.contains(firstH1) && !root.querySelector('h1') && !firstH1.closest('header, [role="banner"]') && (firstH1.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING) ? firstH1 : null;
  const ifDropped = (element) => (!(site && site.keep && element.matches(site.keep)) && (element.matches(LANDMARKS) || (element.matches('header, footer, [role="banner"], [role="contentinfo"]') && !(element.parentElement && element.parentElement.closest('article, main, [role="main"]'))))) || !!(site && site.drop && element.matches(site.drop));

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
  const ifSameColor = (one, other) => Math.abs(one.r - other.r) + Math.abs(one.g - other.g) + Math.abs(one.b - other.b) < 12;
  const ifPageBackground = (color) => ifSameColor(color, pageBackground);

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
      'caption-side':      style.captionSide,
      ...(ifBlock ? { 'text-align': /^(start|-webkit-auto)$/.test(style.textAlign) ? 'left' : style.textAlign.replace('-webkit-', '') } : {})
    };
    const own = {};
    Object.entries(all).forEach(([name, value]) => {
      if (!parent || parent[name] !== value) own[name] = value;
    });
    families.add(style.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''));
    return { all: { ...(parent ? parent : {}), ...all }, own, fontPx };
  };

  const boxOf = (style, fontPx, ifBlock, behind = pageBackground) => {
    const box = {};
    const px = (name) => parseFloat(style[name]) || 0;
    if (ifBlock) {
      if (px('marginTop') > 0 || (px('marginTop') < 0 && px('marginTop') > -base)) box['margin-top'] = rem(px('marginTop'));
      if (px('marginBottom') > 0 || (px('marginBottom') < 0 && px('marginBottom') > -base)) box['margin-bottom'] = rem(px('marginBottom'));
    }
    // [claude comment] large equal side margins only centred the column on a wide screen
    const [left, right] = [px('marginLeft'), px('marginRight')];
    if (!(Math.abs(left - right) < 2 && left > base)) {
      if (left > 0 && left <= 4 * base) box['margin-left'] = rem(left);
      if (right > 0 && right <= 4 * base) box['margin-right'] = rem(right);
    }
    const frame = parseColor(style.backgroundColor);
    const ifFramed = (frame && frame.a > 0.05 && !ifPageBackground(frame)) || parseFloat(style.borderLeftWidth) > 0 || parseFloat(style.borderRightWidth) > 0;
    const ifCentringPadding = !ifFramed && Math.abs(px('paddingLeft') - px('paddingRight')) < 2 && px('paddingLeft') > 2 * base;
    [['paddingTop', 'padding-top'], ['paddingBottom', 'padding-bottom'], ['paddingLeft', 'padding-left'], ['paddingRight', 'padding-right']].forEach(([name, property]) => {
      if (px(name) > 0 && !(ifCentringPadding && /Left|Right/.test(name))) box[property] = rem(Math.min(px(name), 4 * base));
    });
    ['Top', 'Right', 'Bottom', 'Left'].forEach((side) => {
      const width = parseFloat(style[`border${side}Width`]);
      const lineStyle = style[`border${side}Style`];
      if (width > 0 && lineStyle !== 'none' && lineStyle !== 'hidden') box[`border-${side.toLowerCase()}`] = `${Math.min(width, 6)}px ${lineStyle} ${colorOut(style[`border${side}Color`])}`;
    });
    if (parseFloat(style.borderTopLeftRadius) > 0) box['border-radius'] = `${Math.min(parseFloat(style.borderTopLeftRadius), 16)}px`;
    const background = parseColor(style.backgroundColor);
    // [claude comment] a background is kept where it differs from what is painted behind it - a white card on a dark box keeps its white
    if (background && background.a > 0.05 && !ifSameColor(background, behind)) box['background-color'] = colorOut(style.backgroundColor);
    // [claude comment] an inset shadow without blur draws a line on one side (Medium's quote bar), kept as a border
    const shadow = style.boxShadow.match(/^(rgba?\([^)]+\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+0px(?:\s+0px)?\s+inset$/);
    if (shadow && (Number(shadow[2]) === 0) !== (Number(shadow[3]) === 0)) {
      const [x, y] = [Number(shadow[2]), Number(shadow[3])];
      const side = x > 0 ? 'left' : (x < 0 ? 'right' : (y > 0 ? 'top' : 'bottom'));
      if (!box[`border-${side}`]) box[`border-${side}`] = `${Math.min(Math.abs(x ? x : y), 6)}px solid ${colorOut(shadow[1])}`;
    }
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
    if (!/^"/.test(style.content) || style.display === 'none' || style.visibility !== 'visible' || parseFloat(style.opacity) < 0.05) return null;
    const text = style.content.match(/^"((?:[^"\\]|\\.)*)"/)[1].replace(/\\([0-9a-fA-F]{1,6})\s?/g, (whole, hex) => String.fromCodePoint(parseInt(hex, 16))).replace(/\\(.)/g, '$1');
    if (!text.replace(/[\s\u200b-\u200d\u2060\ufeff]/g, '')) return null;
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
    const rowStyle = getComputedStyle(element);
    if (/flex/.test(rowStyle.display) && /^row/.test(rowStyle.flexDirection) && children.length >= 1 && Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.nodeValue.trim())) return true;
    if (children.length < 2) return false;
    const first = children[0].getBoundingClientRect();
    return children.slice(1).some((child) => {
      const rect = child.getBoundingClientRect();
      return rect.top < first.bottom - 2 && rect.bottom > first.top + 2 && rect.left >= first.right - 2;
    });
  };

  const ifSpacerCell = (cell) => /^t[dh]$/.test(cell.localName) && !cell.textContent.trim() && !Array.from(cell.querySelectorAll('img, svg, canvas, picture, video')).some((one) => one.getBoundingClientRect().width >= 2 && one.getBoundingClientRect().height >= 2);
  const layoutTables = new Map();
  const ifLayoutTable = (table) => {
    if (!layoutTables.has(table)) {
      const cells = Array.from(table.querySelectorAll('td, th')).filter((cell) => cell.closest('table') === table);
      layoutTables.set(table, cells.length <= 1 || cells.some((cell) => cell.querySelector('table')) || (!cells.some((cell) => cell.localName === 'th') && cells.some((cell) => cell.querySelector('p, ul, ol, dl, h1, h2, h3, h4, h5, h6, blockquote, pre, figure, div > div'))));
    }
    return layoutTables.get(table);
  };
  const mathFromString = (markup) => {
    const math = new DOMParser().parseFromString(markup, 'text/html').querySelector('math');
    return math ? out.importNode(math, true) : null;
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
    const label = drawing.localName === 'mjx-container' ? drawing.getAttribute('aria-label') : null;
    if (label && (/[\\^_{}]/.test(label) || /^\S{1,3}$/.test(label))) {
      const placeholder = out.createElementNS(MATHML, 'math');
      placeholder.setAttribute('data-tex', label);
      return placeholder;
    }
    return null;
  };
  const texDone = new Set();
  const texScriptOf = (drawing) => {
    const frame = /-Frame$/.test(drawing.id) ? drawing : drawing.querySelector('[id$="-Frame"]');
    const script = frame ? document.getElementById(frame.id.replace(/-Frame$/, '')) : null;
    return script && /^math\/tex/.test(script.type) ? script : null;
  };
  const ifDisplayMath = (drawing) => drawing.getAttribute('display') === 'true' || drawing.classList.contains('katex-display') || drawing.classList.contains('MathJax_Display') || !!drawing.closest('.katex-display, .MathJax_Display');

  const walk = (element, outParent, parentTypography, parentRow, ifCollapsed = false, behind = pageBackground) => {
    const style = element.nodeType === Node.ELEMENT_NODE ? getComputedStyle(element) : null;
    const ifFlexy = style && /flex|grid/.test(style.display);
    const row = ifFlexy && ifRow(element);
    const gap = ifFlexy && !row ? parseFloat(style.rowGap) || 0 : 0;
    let ifFirst = true;
    const shadow = element.nodeType === Node.ELEMENT_NODE ? (element.openOrClosedShadowRoot ? element.openOrClosedShadowRoot : element.shadowRoot) : null;
    const assigned = element.localName === 'slot' ? element.assignedNodes({ flatten: true }) : [];
    (shadow ? Array.from(shadow.childNodes) : (assigned.length ? assigned : Array.from(element.childNodes))).forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        // [claude comment] flex and grid containers ignore the whitespace between their items, blocks don't
        if (!(ifFlexy && !node.nodeValue.trim())) outParent.appendChild(out.createTextNode(node.nodeValue));
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE && node.localName === 'script' && /^math\/tex/.test(node.type)) {
        if (!texDone.has(node) && !(node.parentElement && ifDropped(node.parentElement))) {
          const placeholder = out.createElementNS(MATHML, 'math');
          placeholder.setAttribute('data-tex', node.textContent);
          if (/mode=display/.test(node.type)) placeholder.setAttribute('display', 'block');
          outParent.appendChild(placeholder);
        }
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE && node.classList.contains('MathJax_Preview')) return;
      if (node.nodeType !== Node.ELEMENT_NODE || SKIP_TAGS.has(node.localName) || ifDropped(node)) return;
      const tag = node.localName;
      const computed = getComputedStyle(node);
      const ifRevealed = (computed.display === 'none' || parseFloat(computed.opacity) < 0.05) && !!(site && site.show && node.matches(site.show));
      // [claude comment] inside a collapsed part that is shown, nothing has a size on the page to judge by
      const collapsed = ifCollapsed || ifRevealed;
      if (((computed.display === 'none' || parseFloat(computed.opacity) < 0.05) && !ifRevealed) || computed.visibility === 'hidden' || computed.visibility === 'collapse' || computed.position === 'fixed') return;
      const rect = node.getBoundingClientRect();
      const ownBackground = parseColor(computed.backgroundColor);
      const painted = ownBackground && ownBackground.a > 0.5 ? ownBackground : behind;
      // [claude comment] text for screen readers only: a tiny clipped box
      if (!collapsed && rect.width * rect.height < 4 && (computed.overflow === 'hidden' || computed.clip !== 'auto' || computed.clipPath !== 'none') && computed.display !== 'contents') return;

      if (tag === 'mjx-container' || node.matches('.katex, .katex-display, .MathJax, .MathJax_Display, .MathJax_SVG, .MathJax_CHTML, .mwe-math-element')) {
        const texScript = texScriptOf(node);
        if (texScript) texDone.add(texScript);
        const math = mathOf(node);
        if (math) {
          if (ifDisplayMath(node)) math.setAttribute('display', 'block');
          if (math.getAttribute('display') === 'block') {
            const space = (side) => rem(Math.max(parseFloat(computed[side]) || 0, base / 2));
            math.setAttribute('class', classOf(styleString({ 'margin-top': space('marginTop'), 'margin-bottom': space('marginBottom') })));
          }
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
      // [claude comment] a video can't play on a page of the reader - its poster (YouTube's thumbnail for an embed) and a link to it stand in for it; other embeds are left out
      if (tag === 'iframe' || tag === 'video') {
        const youTube = tag === 'iframe' ? (node.src.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})/) || [])[1] : null;
        const poster = tag === 'video' ? node.poster : (youTube ? `https://i.ytimg.com/vi/${youTube}/hqdefault.jpg` : null);
        const href = youTube ? `https://www.youtube.com/watch?v=${youTube}` : (tag === 'video' ? (node.currentSrc ? node.currentSrc : node.src) : null);
        if ((poster || href) && rect.width > 40) {
          const link = out.createElement('a');
          if (href && !/^blob:/.test(href)) link.setAttribute('href', href);
          if (poster) {
            const image = out.createElement('img');
            image.setAttribute('src', poster);
            image.setAttribute('alt', 'Video');
            image.setAttribute('style', `width:${rem(rect.width)};max-width:100%;height:auto;display:block;margin:0.8rem auto`);
            link.appendChild(image);
          } else {
            link.textContent = href;
          }
          outParent.appendChild(link);
        }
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
        copy.setAttribute('style', `${copy.getAttribute('style')};color:${colorOut(computed.color)};max-width:100%;height:auto;vertical-align:${computed.verticalAlign}${row ? ';display:inline-block' : ''}`);
        outParent.appendChild(copy);
        return;
      }
      if (tag === 'img' || tag === 'canvas' || tag === 'picture') {
        const img = tag === 'picture' ? node.querySelector('img') : node;
        // [claude comment] a formula drawn as an image with its TeX as the alt text (WordPress.com's latex.php) becomes MathML
        if (img && img.alt && (img.classList.contains('latex') || /latex\.php/.test(img.src))) {
          const placeholder = out.createElementNS(MATHML, 'math');
          placeholder.setAttribute('data-tex', img.alt);
          if (node.parentElement && !node.parentElement.textContent.trim() && node.parentElement.children.length === 1) placeholder.setAttribute('display', 'block');
          outParent.appendChild(placeholder);
          return;
        }
        const width = collapsed ? img && img.naturalWidth : rect.width;
        const ifPending = tag !== 'canvas' && !!img && !img.complete;
        if (!img || ((width < 2 || (!collapsed && rect.height < 2)) && !ifPending)) return;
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
        const ifInline = !ifPending && /^inline/.test(computed.display) && (collapsed ? img.naturalHeight : rect.height) < 2.5 * base;
        copy.setAttribute('style', `${width >= 2 ? `width:${rem(width)};` : ''}max-width:100%;height:auto;${ifInline ? `vertical-align:${computed.verticalAlign === 'baseline' ? 'middle' : computed.verticalAlign}` : 'display:block;margin:0.8rem auto'}`);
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
        walk(node, outParent, parentTypography, parentRow, collapsed, painted);
        return;
      }
      const ifLayoutRow = /^t[dh]$/.test(tag) && !!node.closest('table') && ifLayoutTable(node.closest('table'));
      if (ifLayoutRow && ifSpacerCell(node)) return;
      let indent = 0;
      if (ifLayoutRow) {
        for (let cell = node.previousElementSibling; cell && ifSpacerCell(cell); cell = cell.previousElementSibling) indent += cell.getBoundingClientRect().width;
      }

      let display = ifRevealed && computed.display === 'none' ? (PHRASING.has(tag) ? 'inline' : 'block') : computed.display;
      if (row && !/^inline/.test(display)) {
        display = PHRASING.has(tag) ? 'inline' : 'inline-block';
      } else if (/flex|grid/.test(display)) {
        display = /^inline/.test(display) ? 'inline-block' : 'block';
      } else if (display === 'flow-root') {
        display = 'block';
      }
      const ifBlock = !/^inline/.test(display);
      const typography = typographyOf(computed, parentTypography, ifBlock);
      const box = boxOf(computed, typography.fontPx, ifBlock, behind);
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
      // [claude comment] a link inside a link becomes a span - html can't nest them, and the server would split the outer one
      const outTag = tag === 'a' && outParent.closest('a') ? 'span' : (KEEP_TAGS.has(tag) ? tag : (ifBlock ? 'div' : 'span'));
      const defaultDisplay = { li: 'list-item', table: 'table', tr: 'table-row', td: 'table-cell', th: 'table-cell', thead: 'table-header-group', tbody: 'table-row-group', tfoot: 'table-footer-group', caption: 'table-caption' }[outTag];
      const declarations = { ...typography.own, ...box };
      if (tag === 'table' && !collapsed && node.parentElement) {
        let container = node.parentElement;
        while (container.parentElement && !container.clientWidth) container = container.parentElement;
        const parentStyle = getComputedStyle(container);
        const inner = container.clientWidth - (parseFloat(parentStyle.paddingLeft) || 0) - (parseFloat(parentStyle.paddingRight) || 0);
        if (inner > 0 && rect.width >= inner - 2) declarations.width = '100%';
      }
      if (display !== (defaultDisplay ? defaultDisplay : (PHRASING.has(outTag) ? 'inline' : 'block'))) declarations.display = display;
      // [claude comment] the reader's own css styles links and headings, so these always carry the page's colour and decoration
      if (tag === 'a' && site && site.plainLinks) {
        declarations.color = 'inherit';
        declarations['text-decoration-line'] = 'none';
      } else if (tag === 'a') {
        declarations.color = typography.all.color;
        if (!declarations['text-decoration-line']) declarations['text-decoration-line'] = 'none';
      }
      const copy = out.createElement(outTag);
      const className = classOf(styleString(declarations));
      if (className) copy.setAttribute('class', className);
      if (outTag === 'a' && node.href) copy.setAttribute('href', node.href);
      ['start', 'reversed', 'colspan', 'rowspan', 'lang', 'dir', 'title', 'id'].forEach((name) => {
        if (node.hasAttribute(name)) copy.setAttribute(name, node.getAttribute(name));
      });
      let inner = copy;
      if (indent >= 2) {
        inner = out.createElement('div');
        inner.setAttribute('class', classOf(styleString({ 'margin-left': `min(${rem(indent)}, ${Math.round((indent / root.getBoundingClientRect().width) * 1000) / 10}%)` })));
        copy.appendChild(inner);
      }
      const before = pseudoOf(node, '::before', typography.all);
      if (before) inner.appendChild(before);
      walk(node, inner, typography.all, row, collapsed, painted);
      const after = pseudoOf(node, '::after', typography.all);
      if (after) inner.appendChild(after);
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
  const reset = '.mcsnap :where(h1,h2,h3,h4,h5,h6,hr,p,ul,ol,li,dl,dt,dd,blockquote,pre,figure,figcaption,table,thead,tbody,tfoot,tr,td,th,caption,section,a,em,strong,b,i,code,small,sup,sub,abbr,time,mark,kbd,var,s,u,cite,q,samp,del,ins,dfn,div,span){margin:0;padding:0;border:0;font:inherit;color:inherit;text-decoration:inherit;background:transparent;vertical-align:baseline}\n.mcsnap :where(table){border-collapse:collapse}\n.mcsnap :where(ul,ol){list-style-type:inherit}\n.mcsnap{overflow-wrap:break-word}';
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
