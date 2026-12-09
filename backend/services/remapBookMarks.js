import { randomUUID } from 'crypto';

// [claude comment] remap is { chapters: { [oldChapter]: { c: newChapter, same: [[oldStart, newStart, length], ...] } } }: for each chapter of the old epub, the chapter it became and, in order, the stretches of its text that the new epub has unchanged (characters of the chapter's text nodes, as anchors count them); a mark in a chapter left out stays as it is
const chapterOf = (remap, c) => remap.chapters[String(c)];

// [claude comment] a place inside changed text goes to where that change starts in the new text
const positionOf = (remap, { c, o }) => {
  const chapter = chapterOf(remap, c);
  if (!chapter) {
    return null;
  } else {
    let place = 0;
    for (const [oldStart, newStart, length] of chapter.same) {
      if (o < oldStart) break;
      place = o < oldStart + length ? newStart + (o - oldStart) : newStart + length;
    }
    return { c: chapter.c, o: place };
  }
};

// [claude comment] the unchanged parts of a range's text, in the new text, with where each part was in the old text (from, to)
const piecesOf = (remap, { c, s, e }) => {
  const chapter = chapterOf(remap, c);
  const pieces = [];
  (chapter ? chapter.same : []).forEach(([oldStart, newStart, length]) => {
    const from = Math.max(s, oldStart);
    const to = Math.min(e, oldStart + length);
    if (from < to) pieces.push({ c: chapter.c, s: newStart + (from - oldStart), e: newStart + (to - oldStart), from, to });
  });
  return pieces;
};

const spanOf = (pieces) => (pieces.length ? { c: pieces[0].c, s: pieces[0].s, e: pieces[pieces.length - 1].e } : null);

// [claude comment] read stretches keep only their unchanged text (a line with changed text shows as unread), other highlights and bookmarks cover what is left of their text, places move with their text; highlights whose text is all gone are deleted, bookmarks shrink to where their text was
const remapBookMarks = (remap, { pdf, highlights, bookmarks, flashcards }) => {
  const result = { highlightUpdates: [], highlightInserts: [], highlightDeletes: [], bookmarkUpdates: [], flashcardUpdates: [], pdfChanges: {} };
  highlights.filter((highlight) => highlight.anchor && chapterOf(remap, highlight.anchor.c)).forEach((highlight) => {
    const anchor = highlight.anchor;
    if (anchor.type === 'free') {
      result.highlightUpdates.push({ id: highlight.id, anchor: { ...anchor, ...positionOf(remap, anchor) } });
    } else if (anchor.type === 'read') {
      const pieces = piecesOf(remap, anchor);
      const { cutStart, cutEnd, ...readAnchor } = anchor;
      // [claude comment] cutStart/cutEnd: the line a piece starts or ends on has changed text, so the reader shows that line as unread
      const [first, ...rest] = pieces.map((piece, k) => ({
        ...readAnchor, c: piece.c, s: piece.s, e: piece.e,
        ...(k > 0 || piece.from > anchor.s || cutStart ? { cutStart: true } : {}),
        ...(k < pieces.length - 1 || piece.to < anchor.e || cutEnd ? { cutEnd: true } : {})
      }));
      if (first) {
        result.highlightUpdates.push({ id: highlight.id, anchor: first });
        rest.forEach((pieceAnchor) => result.highlightInserts.push({ ...highlight, id: randomUUID(), anchor: pieceAnchor }));
      } else {
        result.highlightDeletes.push(highlight.id);
      }
    } else {
      const span = spanOf(piecesOf(remap, anchor));
      if (span) {
        result.highlightUpdates.push({ id: highlight.id, anchor: { ...anchor, ...span } });
      } else {
        result.highlightDeletes.push(highlight.id);
      }
    }
  });
  bookmarks.filter((bookmark) => bookmark.anchor && chapterOf(remap, bookmark.anchor.c)).forEach((bookmark) => {
    const span = spanOf(piecesOf(remap, bookmark.anchor));
    if (span) {
      result.bookmarkUpdates.push({ id: bookmark.id, anchor: { ...bookmark.anchor, ...span } });
    } else {
      const place = positionOf(remap, { c: bookmark.anchor.c, o: bookmark.anchor.s });
      result.bookmarkUpdates.push({ id: bookmark.id, anchor: { ...bookmark.anchor, c: place.c, s: place.o, e: place.o + 1 } });
    }
  });
  flashcards.filter((flashcard) => flashcard.anchor && chapterOf(remap, flashcard.anchor.c)).forEach((flashcard) => {
    result.flashcardUpdates.push({ id: flashcard.id, anchor: { ...flashcard.anchor, ...positionOf(remap, flashcard.anchor) } });
  });
  if (pdf.currentAnchor && chapterOf(remap, pdf.currentAnchor.c)) result.pdfChanges.currentAnchor = positionOf(remap, pdf.currentAnchor);
  const pageColors = {};
  Object.entries(pdf.pageColors || {}).forEach(([key, color]) => {
    const [c, o] = key.split(':').map(Number);
    const place = Number.isNaN(o) || !chapterOf(remap, c) ? null : positionOf(remap, { c, o });
    const newKey = place ? `${place.c}:${place.o}` : key;
    if (!(newKey in pageColors)) pageColors[newKey] = color;
  });
  result.pdfChanges.pageColors = pageColors;
  return result;
};

const ifValidRemap = (remap) =>
  Boolean(remap) && typeof remap.chapters === 'object' && remap.chapters !== null &&
  Object.values(remap.chapters).every((chapter) =>
    chapter && Number.isInteger(chapter.c) && Array.isArray(chapter.same) &&
    chapter.same.every((block) => Array.isArray(block) && block.length === 3 && block.every(Number.isInteger))
  );

export { remapBookMarks, ifValidRemap };
export default remapBookMarks;
