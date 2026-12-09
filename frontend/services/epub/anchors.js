import { READ_MARK_COLOR } from '~/services/pdf/geometry';

// [claude comment] an epub's marks are stored against its text, not its pages, so they survive another screen or text size - a position is { c, o } (chapter, character offset in the chapter's text), a range { c, s, e }; anchors: line highlight { type: 'line', c, s, e }, read bar { type: 'read', c, s, e, cutStart?, cutEnd? }, freehand stroke { type: 'free', c, o, points: [[dx, dy]], width } (CSS px from the word at o), bookmark { c, s, e, ifStretched }; the reader keeps working in page coordinates and this converts between the two for one layout

// [claude comment] every word of the book in reading order, per chapter: { page, s, e, x, width, top, bottom } in CSS px of the page
const indexOf = (epub) => {
  const byChapter = [];
  const byPage = [];
  epub.pages.forEach((page, index) => {
    const pageNumber = index + 1;
    const words = page.words.map(([, s, e, x, width, top, bottom]) => ({ page: pageNumber, c: page.chapterIndex, s, e, x, width, top, bottom }));
    byPage[pageNumber] = words;
    (byChapter[page.chapterIndex] = byChapter[page.chapterIndex] || []).push(...words);
  });
  return { byChapter, byPage, width: epub.dims.pageWidth, height: epub.dims.pageHeight, nOfPages: epub.pages.length, chapterOfPage: epub.pages.map((page) => page.chapterIndex) };
};

// [claude comment] the first word of the chapter that ends after offset o
const wordIndexAt = (words, o) => {
  let low = 0;
  let high = words.length - 1;
  let found = words.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (words[middle].e > o) {
      found = middle;
      high = middle - 1;
    } else {
      low = middle + 1;
    }
  }
  return found;
};

const wordAt = (index, { c, o }) => {
  const words = index.byChapter[c];
  return words && words.length ? words[wordIndexAt(words, o)] : null;
};

// [claude comment] words of one page grouped into lines (words whose tops are within half a line of each other)
const linesOf = (words) => {
  const lines = [];
  words.forEach((word) => {
    const line = lines.find((one) => one.page === word.page && Math.abs(one.top - word.top) < (word.bottom - word.top) * 0.5);
    if (line) {
      line.words.push(word);
      line.top = Math.min(line.top, word.top);
      line.bottom = Math.max(line.bottom, word.bottom);
    } else {
      lines.push({ page: word.page, top: word.top, bottom: word.bottom, words: [word] });
    }
  });
  return lines;
};

const xAtOffset = (word, o) => word.x + word.width * Math.max(0, Math.min(1, (o - word.s) / Math.max(1, word.e - word.s)));

// [claude comment] the line rects a range covers in this layout, in reading order: { page, x0, x1, top, bottom }
const rectsOf = (index, { c, s, e }) => {
  const words = index.byChapter[c] || [];
  const covered = words.slice(wordIndexAt(words, s)).filter((word) => word.s < e);
  return linesOf(covered).map((line) => {
    const first = line.words[0];
    const last = line.words[line.words.length - 1];
    return { page: line.page, x0: xAtOffset(first, s), x1: xAtOffset(last, e), top: line.top, bottom: line.bottom };
  });
};

const positionOfPage = (index, pageNumber) => {
  const words = index.byPage[pageNumber] || [];
  return words.length ? { c: words[0].c, o: words[0].s } : { c: index.chapterOfPage[pageNumber - 1], o: 0 };
};

// [claude comment] { page, y } (y a fraction of the page) of a position
const pageOfPosition = (index, position) => {
  const word = position && wordAt(index, position);
  return word ? { page: word.page, y: Math.max(0, word.top / index.height - 0.02) } : null;
};

// [claude comment] the position at the start of the first line at or below y on that page
const positionAt = (index, pageNumber, y) => {
  const words = index.byPage[pageNumber] || [];
  const word = words.find((one) => one.bottom / index.height >= y) || words[words.length - 1];
  return word ? { c: word.c, o: word.s } : positionOfPage(index, pageNumber);
};

// [claude comment] the words a band of the page covers (their line's middle inside it), as a range
const rangeOfBand = (index, pageNumber, top, bottom) => {
  const words = (index.byPage[pageNumber] || []).filter((word) => {
    const middle = (word.top + word.bottom) / 2 / index.height;
    return middle >= top && middle <= bottom;
  });
  return words.length ? { c: words[0].c, s: words[0].s, e: words[words.length - 1].e } : null;
};

// [claude comment] the words under a straight marker line, on the line nearest to it
const rangeOfLine = (index, pageNumber, x0, x1, y) => {
  const lines = linesOf(index.byPage[pageNumber] || []);
  if (lines.length === 0) return null;
  const yPx = y * index.height;
  const line = lines.reduce((best, one) => (Math.abs((one.top + one.bottom) / 2 - yPx) < Math.abs((best.top + best.bottom) / 2 - yPx) ? one : best));
  const words = line.words.filter((word) => word.x + word.width > x0 * index.width && word.x < x1 * index.width);
  return words.length ? { c: words[0].c, s: words[0].s, e: words[words.length - 1].e } : null;
};

const nearestWord = (index, pageNumber, xPx, yPx) => {
  const words = index.byPage[pageNumber] || [];
  let best = null;
  let bestDistance = Infinity;
  words.forEach((word) => {
    const dx = xPx < word.x ? word.x - xPx : Math.max(0, xPx - word.x - word.width);
    const dy = yPx < word.top ? word.top - yPx : Math.max(0, yPx - word.bottom);
    const distance = dx * dx + dy * dy * 4;
    if (distance < bestDistance) {
      best = word;
      bestDistance = distance;
    }
  });
  return best;
};

// ___highlights
const highlightAnchorOf = (index, highlight) => {
  const { page, points } = highlight;
  if (highlight.color === READ_MARK_COLOR) {
    const range = rangeOfBand(index, page, points[0][1], points[1][1]);
    return range && { type: 'read', ...range };
  }
  if (points.length === 2 && Math.abs(points[0][1] - points[1][1]) < 0.002) {
    const range = rangeOfLine(index, page, Math.min(points[0][0], points[1][0]), Math.max(points[0][0], points[1][0]), points[0][1]);
    if (range) return { type: 'line', ...range };
  }
  const word = nearestWord(index, page, points[0][0] * index.width, points[0][1] * index.height);
  if (!word) return null;
  const round = (number) => Math.round(number * 10) / 10;
  return {
    type:   'free', c: word.c, o: word.s,
    points: points.map(([x, y]) => [round(x * index.width - word.x), round(y * index.height - word.top)]),
    width:  round(highlight.width * index.height)
  };
};

// [claude comment] a stored highlight as the reader draws it in this layout - a line highlight over several lines becomes one piece per line, each with its own key
const highlightPiecesOf = (index, highlight) => {
  const anchor = highlight.anchor;
  if (!anchor) return [highlight];
  if (anchor.type === 'free') {
    const word = wordAt(index, anchor);
    if (!word) return [];
    return [{
      ...highlight, key: highlight.id, page: word.page, width: anchor.width / index.height,
      points: anchor.points.map(([dx, dy]) => [(word.x + dx) / index.width, (word.top + dy) / index.height])
    }];
  }
  const rects = rectsOf(index, anchor);
  if (anchor.type === 'read') {
    // [claude comment] cutStart/cutEnd (set when the book's file was replaced, see remapBookMarks): the line the bar starts or ends on has changed text, so it isn't shown as read
    const lines = rects.slice(anchor.cutStart ? 1 : 0, anchor.cutEnd ? -1 : rects.length);
    const pages = [...new Set(lines.map((rect) => rect.page))];
    return pages.map((page, i) => {
      const onPage = lines.filter((rect) => rect.page === page);
      const pageWords = index.byPage[page];
      // [claude comment] a bar that goes on from the page before, or starts at the page's first word, starts at the top of the page - and the same for the bottom
      const ifFromTop = i > 0 || (!anchor.cutStart && pageWords.length > 0 && anchor.s <= pageWords[0].s);
      const ifToBottom = i < pages.length - 1 || (!anchor.cutEnd && pageWords.length > 0 && anchor.e >= pageWords[pageWords.length - 1].e);
      return {
        ...highlight, key: `${highlight.id}:${page}`, page, width: 0,
        points: [[0, ifFromTop ? 0 : onPage[0].top / index.height], [0, ifToBottom ? 1 : onPage[onPage.length - 1].bottom / index.height]]
      };
    });
  }
  return rects.map((rect, i) => {
    const middle = rect.top + (rect.bottom - rect.top) * 0.55;
    return {
      ...highlight, key: `${highlight.id}:${i}`, page: rect.page, width: (rect.bottom - rect.top) * 1.2 / index.height,
      points: [[rect.x0 / index.width, middle / index.height], [rect.x1 / index.width, middle / index.height]]
    };
  });
};

// ___bookmarks
// [claude comment] a bookmark covers the text of its strokes, or, once stretched by hand, the text inside its band
const bookmarkAnchorOf = (index, bookmark, highlights) => {
  if (bookmark.regionTop !== null && bookmark.regionTop !== undefined) {
    const range = rangeOfBand(index, bookmark.page, bookmark.regionTop, bookmark.regionBottom);
    if (range) return { ...range, ifStretched: true };
  }
  const anchors = highlights.filter((h) => h.bookmarkId === bookmark.id && h.anchor && h.anchor.type !== 'free').map((h) => h.anchor);
  const sameChapter = anchors.filter((anchor) => anchor.c === (anchors[0] && anchors[0].c));
  if (sameChapter.length) return { c: sameChapter[0].c, s: Math.min(...sameChapter.map((a) => a.s)), e: Math.max(...sameChapter.map((a) => a.e)) };
  const position = positionAt(index, bookmark.page, bookmark.y);
  return { c: position.c, s: position.o, e: position.o + 1 };
};

const bookmarkInLayoutOf = (index, bookmark) => {
  const anchor = bookmark.anchor;
  if (!anchor) return bookmark;
  const rects = rectsOf(index, anchor);
  if (rects.length === 0) return { ...bookmark, regionTop: null, regionBottom: null };
  const page = rects[0].page;
  const onPage = rects.filter((rect) => rect.page === page);
  const top = onPage[0].top / index.height;
  return {
    ...bookmark, page, y: Math.max(0, top - 0.012),
    regionTop:    anchor.ifStretched ? Math.max(0, top - 0.006) : null,
    regionBottom: anchor.ifStretched ? Math.min(1, onPage[onPage.length - 1].bottom / index.height + 0.006) : null
  };
};

// ___page colours
const positionKeyOf = ({ c, o }) => `${c}:${o}`;

// [claude comment] stored page colours are keyed by the position the page starts at; shown, by this layout's page numbers
const pageColorsInLayoutOf = (index, stored) => {
  const shown = {};
  Object.entries(stored || {}).forEach(([key, color]) => {
    const [c, o] = key.split(':').map(Number);
    const place = Number.isNaN(o) ? null : pageOfPosition(index, { c, o });
    if (place) shown[place.page] = color;
  });
  return shown;
};

export {
  indexOf, rectsOf, positionOfPage, pageOfPosition, positionAt, positionKeyOf,
  highlightAnchorOf, highlightPiecesOf, bookmarkAnchorOf, bookmarkInLayoutOf, pageColorsInLayoutOf
};
