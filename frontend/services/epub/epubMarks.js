import offlineApi from '~/services/offline/offlineApi';
import { layOutEpub, LEGACY_DIMS } from '~/services/epub/loadEpub';
import {
  indexOf, positionAt, positionOfPage, positionKeyOf, pageOfPosition,
  highlightAnchorOf, highlightPiecesOf, bookmarkAnchorOf, bookmarkInLayoutOf, pageColorsInLayoutOf
} from '~/services/epub/anchors';

const TEXT_SIZES = [12, 14, 16, 18, 20, 22, 24, 26, 28];
const DEFAULT_TEXT_SIZE = 18;
const BOOK_TEXT_SIZE = 16;
const MAX_DISPLAY_WIDTH = 1200;

// [claude comment] the page size an epub is laid out at for this screen: the page fills the reading area (up to MAX_DISPLAY_WIDTH, whatever the text size, so a smaller text size puts more words on a line), and a bigger text size is a smaller page drawn larger, so any book's css scales with it
const epubDimsFor = (areaWidth, areaHeight, textSize) => {
  const scale = textSize / BOOK_TEXT_SIZE;
  const displayWidth = Math.max(240, Math.min(areaWidth, MAX_DISPLAY_WIDTH));
  const displayHeight = Math.max(320, areaHeight);
  // [claude comment] the width rounded up and the height down, so the page drawn to fit the screen's height still reaches the screen's edges
  const pageWidth = Math.ceil(displayWidth / scale / 8) * 8;
  const pageHeight = Math.floor(displayHeight / scale / 8) * 8;
  return { dims: { pageWidth, pageHeight }, displayWidth };
};

// [claude comment] marks of an epub as the reader shows them in this layout - kept alongside the stored anchors, so they can be laid out again
const marksInLayout = (index, { highlights, bookmarks }) => ({
  highlights: highlights.flatMap((highlight) => highlightPiecesOf(index, highlight)),
  bookmarks:  bookmarks.map((bookmark) => bookmarkInLayoutOf(index, bookmark))
});

// [claude comment] one stored highlight per id, from the pieces it's shown as
const storedHighlightsOf = (pieces) => {
  const seen = new Set();
  return pieces.filter((piece) => (seen.has(piece.id) ? false : seen.add(piece.id)));
};

const ifNeedsAnchors = (pdf, highlights, bookmarks) =>
  highlights.some((h) => !h.anchor) ||
  bookmarks.some((b) => !b.anchor) ||
  (!pdf.currentAnchor && (pdf.currentPage > 1 || pdf.currentY > 0)) ||
  Object.keys(pdf.pageColors || {}).some((key) => !key.includes(':'));

// [claude comment] marks made while epubs had one fixed page size are tied to the text once: the book is laid out at that old size, every mark found in it, and the result saved
const anchorOldMarks = async (book, pdf, highlights, bookmarks, onProgress) => {
  const legacy = await layOutEpub(book, LEGACY_DIMS, onProgress, pdf.id);
  const index = indexOf(legacy.epub);
  const anchoredHighlights = highlights.map((h) => (h.anchor ? h : { ...h, anchor: highlightAnchorOf(index, h) }));
  const anchoredBookmarks = bookmarks.map((b) => (b.anchor ? b : { ...b, anchor: bookmarkAnchorOf(index, b, anchoredHighlights) }));
  const currentAnchor = pdf.currentAnchor || ((pdf.currentPage > 1 || pdf.currentY > 0) ? positionAt(index, Math.min(pdf.currentPage, index.nOfPages), pdf.currentY) : null);
  const pageColors = {};
  Object.entries(pdf.pageColors || {}).forEach(([key, color]) => {
    if (key.includes(':')) {
      pageColors[key] = color;
    } else if (Number(key) >= 1 && Number(key) <= index.nOfPages) {
      pageColors[positionKeyOf(positionOfPage(index, Number(key)))] = color;
    }
  });
  await offlineApi.PdfApi.setAnchors(false, {
    pdfId:      pdf.id,
    highlights: anchoredHighlights.filter((h, i) => h.anchor && !highlights[i].anchor).map((h) => ({ id: h.id, anchor: h.anchor })),
    bookmarks:  anchoredBookmarks.filter((b, i) => b.anchor && !bookmarks[i].anchor).map((b) => ({ id: b.id, anchor: b.anchor })),
    currentAnchor,
    pageColors
  }, { pdfId: pdf.id });
  return { highlights: anchoredHighlights, bookmarks: anchoredBookmarks, pdf: { ...pdf, currentAnchor, pageColors } };
};

export {
  TEXT_SIZES, DEFAULT_TEXT_SIZE, epubDimsFor, marksInLayout, storedHighlightsOf, ifNeedsAnchors, anchorOldMarks,
  indexOf, positionAt, positionOfPage, positionKeyOf, pageOfPosition,
  highlightAnchorOf, highlightPiecesOf, bookmarkAnchorOf, bookmarkInLayoutOf, pageColorsInLayoutOf
};
