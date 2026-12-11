import { Link } from 'react-router';
import offlineApi from '~/services/offline/offlineApi';
import readerCache from '~/services/offline/readerCache';
import folderTree from '~/components/FolderTabs/folderTree';
import Icon from '~/components/Icon';
import { loadPdf } from '~/services/pdf/loadPdf';
import { layOutEpub } from '~/services/epub/loadEpub';
import {
  TEXT_SIZES, DEFAULT_TEXT_SIZE, epubDimsFor, marksInLayout, storedHighlightsOf, ifNeedsAnchors, anchorOldMarks,
  indexOf, positionAt, positionOfPage, positionKeyOf, pageOfPosition,
  highlightAnchorOf, highlightPiecesOf, bookmarkAnchorOf, bookmarkInLayoutOf, pageColorsInLayoutOf
} from '~/services/epub/epubMarks';
import { READ_MARK_COLOR, ERASER_COLOR } from '~/services/pdf/geometry';
import { textLinesOf } from '~/services/pdf/textLinesOf';
import PdfViewer, { shownNeighbourOf } from '~/components/PdfViewer';
import PdfSearch from '~/components/PdfSearch';
import PdfFlashcards from '~/components/PdfFlashcards';
import PdfFlashcardList from '~/components/PdfFlashcards/PdfFlashcardList';
import { markedTextOf } from '~/services/pdf/markedText';
import PdfPlaces, { PlaceSnippet, groupIntoPlaces, preloadSnapshots, forgetSnapshots } from '~/components/PdfPlaces';
import READER_THEMES from '~/services/pdf/readerThemes';
import icons from './icons';

import css from './index.scss';

const MARKER_COLORS = [
  { name: 'Red',   value: '#ff7b72' },
  { name: 'Green', value: '#6fd68a' },
  { name: 'Blue',  value: '#6aaeff' }
];

const readSetting = (key, fallback) => {
  try {
    const value = localStorage.getItem(`pdfs.${key}`);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
};
const writeSetting = (key, value) => {
  try { localStorage.setItem(`pdfs.${key}`, JSON.stringify(value)); } catch { /* private mode */ }
};

const UNDO_GROUP_MS = 600;
const UNDO_LIMIT = 100;

const TRIM_MODE_NAMES = { off: 'Off', auto: 'Auto', manual: 'Manual' };

const newId = () => (
  window.crypto && crypto.randomUUID ?
    crypto.randomUUID() :
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    })
);

class PdfReader extends React.Component {
  static propTypes = {
    pdfId: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
    focus: PropTypes.object,
    footer: PropTypes.node,
    backTo: PropTypes.string,
    onBookmarkRemoved: PropTypes.func
  }

  state = {
    status: 'loading',
    progress: null,
    error: null,

    pdf: null,
    pdfjs: null,
    pdfDocument: null,
    pageSizes: [],
    highlights: [],
    bookmarks: [],

    color: [...MARKER_COLORS.map((c) => c.value), ERASER_COLOR].includes(readSetting('color', null)) ? readSetting('color', null) : MARKER_COLORS.find((c) => c.name === 'Blue').value,

    viewedPage: 1,
    focus: this.props.focus || null,
    ifPlacesOpen: false,
    ifColorMenuOpen: false,
    bookmarkPopover: null,
    highlightMenu: null,
    flashcardDraft: null,
    // [claude comment] how much there is to undo / redo, so the toolbar's arrows know when to be greyed out (the stacks themselves are this.undoStack / this.redoStack)
    nOfUndos: 0,
    // [claude comment] a mark being made by holding a finger still - lights the marker button up until that finger lifts
    ifLongPressDrawing: false,
    nOfRedos: 0,
    flashcards: [],
    ifFlashcardsOpen: false,
    selectedBookmark: null,
    toast: null,
    // [claude comment] per book, in this browser only: { mode: 'off' | 'auto' | 'manual', manual: [left, right] | null }
    trim: readSetting(`trim.${this.props.pdfId}`, { mode: 'off', manual: null }),
    ifMoreMenuOpen: false,
    moveFolders: null,
    ifReadBarsShown: readSetting('ifReadBarsShown', true),
    hiddenPages: null,
    fullyReadPages: new Set(),
    ifFingerDrawing: readSetting('ifFingerDrawing', false),
    theme: READER_THEMES[readSetting('theme', 'paper')] ? readSetting('theme', 'paper') : 'paper',
    ifTrimOptionsOpen: false,
    ifPageGridOpen: false,
    ifSearchOpen: false,
    // [claude comment] the search result shown on the page: { page, rects, key }
    searchMark: null,
    // [claude comment] { "<page>": color } for page numbers coloured in the page grid, saved with the book
    pageColors: {},
    savedPreview: null,
    // [claude comment] epubs only: the layout's word index, the page width it's drawn at, the stored (text-tied) page colours, and the text size
    epubIndex: null,
    epubDisplayWidth: null,
    epubStoredPageColors: {},
    textSize: readSetting('epubTextSize', DEFAULT_TEXT_SIZE),
    relayout: null,
    layoutKey: 0
  }

  componentDidMount = () => {
    document.addEventListener('keydown', this.onKeyDown);
    this.load();
  }

  componentDidUpdate = (prevProps, prevState) => {
    if (this.props.focus && (!prevProps.focus || prevProps.focus.key !== this.props.focus.key)) {
      this.setState({ focus: this.props.focus, bookmarkPopover: null });
    }
    const ifReadSegmentsNeeded = (state) => state.ifPageGridOpen || (state.ifMoreMenuOpen && !!state.hiddenPages);
    if (ifReadSegmentsNeeded(this.state) && (!ifReadSegmentsNeeded(prevState) || prevState.highlights !== this.state.highlights)) {
      this.loadReadSegments();
    }
  }

  componentWillUnmount = () => {
    document.removeEventListener('keydown', this.onKeyDown);
    this.unmounted = true;
    clearTimeout(this.toastTimeout);
    clearTimeout(this.savedPreviewTimeout);
    clearTimeout(this.preloadTimeout);
    clearTimeout(this.relayoutTimeout);
    if (this.areaObserver) this.areaObserver.disconnect();
    if (this.viewedPageTimeout) this.saveViewedPage();
    if (this.state.pdfDocument) forgetSnapshots(this.state.pdfDocument);
    if (this.loadingTask) this.loadingTask.destroy();
  }

  load = async () => {
    try {
      let { pdf, highlights, bookmarks, flashcards } = await readerCache.getPdf(this.props.pdfId);
      // [claude comment] a page just saved from the browser extension, which the server is still making into a book - its row goes away if that fails
      while (!pdf.s3Key) {
        this.ifWaitedForSaving = true;
        this.setState({ progress: { phase: 'saving' } });
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (this.unmounted) return;
        ({ pdf, highlights, bookmarks, flashcards } = await readerCache.getPdf(this.props.pdfId));
      }
      const onProgress = (loaded, total, phase) => !this.unmounted && this.setState({ progress: { loaded, total, phase } });
      const epubLayout = this.epubLayoutFor(this.state.textSize);
      const loaded = await loadPdf(pdf, onProgress, epubLayout.dims);
      const { pdfjs, pdfDocument, pageSizes, loadingTask } = loaded;
      this.loadingTask = loadingTask;
      if (this.unmounted) { loadingTask.destroy(); return; }
      if (loaded.epub) {
        if (ifNeedsAnchors(pdf, highlights, bookmarks)) {
          try {
            ({ pdf, highlights, bookmarks } = await anchorOldMarks(loaded.epub.book, pdf, highlights, bookmarks, (done, total) => onProgress(done, total, 'anchoring')));
          } catch (error) {
            console.error('Tying old marks to the text:', error);
          }
        }
        if (this.unmounted) return;
        const index = indexOf(loaded.epub);
        const shown = marksInLayout(index, { highlights, bookmarks });
        this.epubBook = loaded.epub.book;
        this.epubLayoutKey = `${epubLayout.dims.pageWidth}x${epubLayout.dims.pageHeight}`;
        const lastViewed = pageOfPosition(index, readSetting(`lastViewedAnchor.${this.props.pdfId}`, null));
        this.setState((state) => ({
          status: 'success', pdf, highlights: shown.highlights, bookmarks: shown.bookmarks, flashcards, pdfjs, pdfDocument, pageSizes,
          epubIndex: index, epubDisplayWidth: epubLayout.displayWidth, epubStoredPageColors: pdf.pageColors || {}, pageColors: pageColorsInLayoutOf(index, pdf.pageColors),
          focus: state.focus ? this.focusInLayout(index, state.focus) : { ...(lastViewed ? lastViewed : { page: 1, y: 0 }), key: 'opened' }
        }));
        this.watchAreaWidth();
      } else {
        this.setState((state) => ({
          status: 'success', pdf, highlights, bookmarks, flashcards, pdfjs, pdfDocument, pageSizes, pageColors: pdf.pageColors || {},
          focus: state.focus || this.lastViewedFocus(pageSizes.length) || { page: 1, y: 0, key: 'opened' }
        }));
      }
      this.save('updatePdf', { pdfId: pdf.id, opened: true, nOfPages: pageSizes.length }).catch(() => {});
      this.preloadTimeout = setTimeout(() => preloadSnapshots(pdfjs, pdfDocument, this.state.highlights, this.state.bookmarks), 2000);
    } catch (error) {
      console.error('Opening a book:', error);
      const message =
        this.ifWaitedForSaving ? "Couldn't save this page to memcode." :
        typeof error === 'string' ? error :
        (error instanceof TypeError || !navigator.onLine) ? "This book isn't saved on this device yet - open it once while online to read it offline." :
        (error.message || "Couldn't open this book");
      if (!this.unmounted) this.setState({ status: 'failure', error: message });
    }
  }

  // [claude comment] every change to the book goes through the offline queue - sent at once when the server is reachable, later when it isn't, and put into the book's saved copy either way
  save = (method, body) =>
    offlineApi.PdfApi[method](false, body, { pdfId: this.props.pdfId })

  showToast = (text) => {
    clearTimeout(this.toastTimeout);
    this.setState({ toast: text });
    this.toastTimeout = setTimeout(() => this.setState({ toast: null }), 5000);
  }

  saveFailed = () => this.showToast("Couldn't save that change - check your connection.")

  // ___tools
  selectColor = (color) => {
    writeSetting('color', color);
    this.setState({ color, ifColorMenuOpen: false });
  }

  // ___epub layout
  epubLayoutFor = (textSize) => {
    const width = this.viewerAreaEl ? this.viewerAreaEl.clientWidth : window.innerWidth;
    const height = this.viewerAreaEl ? this.viewerAreaEl.clientHeight : window.innerHeight - 80;
    return epubDimsFor(width, height, textSize);
  }

  // [claude comment] a new width (the tablet turned, the window resized) lays the epub out again for it - not a new height alone, which the on-screen keyboard causes
  watchAreaWidth = () => {
    if (this.areaObserver || !this.viewerAreaEl) return;
    let width = this.viewerAreaEl.clientWidth;
    this.areaObserver = new ResizeObserver(() => {
      if (!this.viewerAreaEl || Math.abs(this.viewerAreaEl.clientWidth - width) < 2) return;
      width = this.viewerAreaEl.clientWidth;
      clearTimeout(this.relayoutTimeout);
      this.relayoutTimeout = setTimeout(() => this.relayOut(this.state.textSize), 500);
    });
    this.areaObserver.observe(this.viewerAreaEl);
  }

  changeTextSize = (step) => {
    const at = TEXT_SIZES.indexOf(this.state.textSize);
    const textSize = TEXT_SIZES[Math.max(0, Math.min(TEXT_SIZES.length - 1, (at === -1 ? TEXT_SIZES.indexOf(DEFAULT_TEXT_SIZE) : at) + step))];
    writeSetting('epubTextSize', textSize);
    this.relayOut(textSize);
  }

  // [claude comment] lays the epub out at a new size and shows every mark at its text again, keeping the page being read in view
  relayOut = async (textSize) => {
    if (!this.epubBook || this.state.status !== 'success') return;
    if (this.relayingOut) {
      this.nextTextSize = textSize;
      return;
    }
    const layout = this.epubLayoutFor(textSize);
    const key = `${layout.dims.pageWidth}x${layout.dims.pageHeight}`;
    if (key === this.epubLayoutKey) {
      this.setState({ textSize });
      return;
    }
    const viewed = this.viewer ? this.viewer.getPosition() : { page: this.state.viewedPage, y: 0 };
    const viewedAnchor = positionAt(this.state.epubIndex, viewed.page, viewed.y);
    const ifHiding = !!this.state.hiddenPages;
    this.relayingOut = true;
    this.setState({ textSize, relayout: { loaded: 0, total: 0 } });
    try {
      const laid = await layOutEpub(this.epubBook, layout.dims, (loaded, total) => !this.unmounted && this.setState({ relayout: { loaded, total } }), this.state.pdf.id);
      if (this.unmounted) return;
      const index = indexOf(laid.epub);
      forgetSnapshots(this.state.pdfDocument);
      this.epubLayoutKey = key;
      this.setState((state) => {
        const shown = marksInLayout(index, { highlights: storedHighlightsOf(state.highlights), bookmarks: state.bookmarks });
        const place = pageOfPosition(index, viewedAnchor) || { page: 1, y: 0 };
        return {
          pdfDocument: laid.pdfDocument, pageSizes: laid.pageSizes, epubIndex: index, epubDisplayWidth: layout.displayWidth,
          highlights: shown.highlights, bookmarks: shown.bookmarks, pageColors: pageColorsInLayoutOf(index, state.epubStoredPageColors),
          focus: { ...place, key: `relayout-${Date.now()}` }, viewedPage: place.page,
          layoutKey: state.layoutKey + 1, relayout: null, searchMark: null, selectedBookmark: null, bookmarkPopover: null, hiddenPages: state.hiddenPages && new Set()
        };
      }, () => ifHiding && this.hideReadPages());
    } catch (error) {
      console.error('Laying the book out again:', error);
      if (!this.unmounted) this.setState({ relayout: null });
    } finally {
      this.relayingOut = false;
      if (this.nextTextSize !== undefined) {
        const next = this.nextTextSize;
        this.nextTextSize = undefined;
        this.relayOut(next);
      }
    }
  }

  // ___highlights
  pendingHighlightSaves = {}

  onCreateHighlight = (shape) => {
    let highlight = { id: newId(), pdfId: this.state.pdf.id, ...shape, bookmarkId: shape.bookmarkId };
    let pieces = [highlight];
    if (this.state.epubIndex) {
      // [claude comment] a stroke over no text (e.g. an image) stays where it was drawn on the page
      highlight = { ...highlight, anchor: highlightAnchorOf(this.state.epubIndex, highlight) || { type: 'page' } };
      // [claude comment] a glide joined with read bars just removed (see toReadMark) also covers their text - they may go on over other pages
      const joined = (this.removedReadAnchors || []).filter((removed) => Date.now() - removed.at < 1000 && removed.anchor.c === highlight.anchor.c);
      if (highlight.anchor.type === 'read' && joined.length) {
        highlight.anchor = { ...highlight.anchor, s: Math.min(highlight.anchor.s, ...joined.map((r) => r.anchor.s)), e: Math.max(highlight.anchor.e, ...joined.map((r) => r.anchor.e)) };
      }
      this.removedReadAnchors = [];
      pieces = highlight.anchor.type === 'page' ? [highlight] : highlightPiecesOf(this.state.epubIndex, highlight);
    }
    this.setState((state) => ({ highlights: [...state.highlights, ...pieces] }));
    this.saveHighlight(highlight);
    this.record({ ifGrouped: true, undo: () => this.onDeleteHighlight(highlight.id), redo: () => this.restoreHighlight(highlight, pieces) });
  }

  saveHighlight = (highlight) => {
    const save = this.save('createHighlight', highlight).catch(this.saveFailed);
    this.pendingHighlightSaves[highlight.id] = save;
    save.finally(() => delete this.pendingHighlightSaves[highlight.id]);
  }

  // [claude comment] puts a deleted highlight back, with the same id - so a bookmark it belonged to gets it back too
  restoreHighlight = (highlight, pieces) => {
    this.setState((state) => ({ highlights: [...state.highlights.filter((h) => h.id !== highlight.id), ...pieces] }));
    this.saveHighlight(highlight);
    this.record({ ifGrouped: true, undo: () => this.onDeleteHighlight(highlight.id), redo: () => this.restoreHighlight(highlight, pieces) });
  }

  // [claude comment] tapping a stroke asks what to do with it
  onHighlightTap = (highlightId, clientX, clientY) => {
    const highlight = this.state.highlights.find((h) => h.id === highlightId);
    if (!highlight) return;
    if (this.closedMenuOf && this.closedMenuOf.highlightId === highlightId && Date.now() - this.closedMenuOf.at < 1000) {
      // [claude comment] tapping the stroke whose menu is open closes the menu (the tap's pointerdown already did) rather than opening it again
      this.closedMenuOf = null;
    } else {
      const rootRect = this.rootEl.getBoundingClientRect();
      this.setState({ highlightMenu: { highlight, top: clientY - rootRect.top + 10, left: Math.min(clientX - rootRect.left - 20, rootRect.width - 200) } });
    }
  }

  renderHighlightMenu = () => {
    const { highlight, top, left } = this.state.highlightMenu;
    // [claude comment] a removed bookmark is only archived and its marks still point at it, so only a bookmark that's still there counts
    const ifCanBookmark = highlight.color !== READ_MARK_COLOR && !this.state.bookmarks.some((bookmark) => bookmark.id === highlight.bookmarkId);
    return <div className="highlight-menu" style={{ top, left: Math.max(8, left) }} role="menu">
      {
        ifCanBookmark &&
        <button type="button" onClick={() => { this.setState({ highlightMenu: null }); this.createBookmarkFrom([highlight.id]); }}>Add as bookmark</button>
      }
      {
        highlight.color !== READ_MARK_COLOR &&
        <button type="button" onClick={() => this.addFlashcardFrom(highlight)}>Add as flashcard</button>
      }
      <button type="button" className="danger-text" onClick={() => { this.setState({ highlightMenu: null }); this.onDeleteHighlight(highlight.id); }}>Remove</button>
    </div>;
  }

  // [claude comment] the words under the stroke and their sentence, for the flashcard suggestions
  addFlashcardFrom = async (highlight) => {
    this.setState({ highlightMenu: null });
    const lines = await textLinesOf(this.state.pdfjs, this.state.pdfDocument, highlight.page);
    const markedText = markedTextOf(lines, highlight);
    const anchor = highlight.anchor;
    const place = {
      page:   highlight.page,
      y:      Math.max(0, Math.min(...highlight.points.map((point) => point[1])) - 0.02),
      anchor: anchor ? { c: anchor.c, o: anchor.s !== undefined ? anchor.s : anchor.o } : null
    };
    if (!this.unmounted) this.setState({ flashcardDraft: markedText ? { ...markedText, place, color: highlight.color } : { marked: null, passage: null, place } });
  }

  onFlashcardAdded = (flashcard, course) => {
    this.setState((state) => ({ flashcards: [...state.flashcards, flashcard], pdf: { ...state.pdf, courseId: course.id } }));
  }

  // [claude comment] where a flashcard's words are in this layout - an epub's are found again from its place in the text
  // [claude comment] a place in an epub given by its anchor (a flashcard opened from the library) is found in this screen's layout
  focusInLayout = (epubIndex, focus) => {
    const inLayout = focus.anchor ? pageOfPosition(epubIndex, focus.anchor) : null;
    return inLayout ? { ...focus, ...inLayout } : focus;
  }

  flashcardPlaceOf = (flashcard) => {
    const inLayout = flashcard.anchor && this.state.epubIndex ? pageOfPosition(this.state.epubIndex, flashcard.anchor) : null;
    return inLayout ? inLayout : { page: flashcard.page, y: flashcard.y };
  }

  onSelectFlashcard = (flashcard) => {
    const place = this.flashcardPlaceOf(flashcard);
    this.setState({ ifFlashcardsOpen: false, focus: { page: place.page, y: place.y, key: `flashcard-${flashcard.id}-${Date.now()}` } });
  }

  onDeleteHighlight = (highlightId) => {
    const pieces = this.state.highlights.filter((h) => h.id === highlightId);
    if (pieces.length) this.record({ ifGrouped: true, undo: () => this.restoreHighlight(pieces[0], pieces), redo: () => this.onDeleteHighlight(highlightId) });
    // [claude comment] a bookmark whose last stroke is erased goes with it (and comes back with it on undo)
    const bookmarkId = pieces.length ? pieces[0].bookmarkId : null;
    const emptiedBookmark = bookmarkId && !this.state.highlights.some((h) => h.id !== highlightId && h.bookmarkId === bookmarkId) ?
      this.state.bookmarks.find((b) => b.id === bookmarkId) :
      null;
    if (emptiedBookmark) {
      this.record({ ifGrouped: true, undo: () => this.restoreRemovedBookmark(emptiedBookmark), redo: () => {} });
      this.removeBookmarkLocally(emptiedBookmark.id);
      this.save('removeBookmark', { bookmarkId: emptiedBookmark.id }).catch(this.saveFailed);
    }
    const removed = pieces[0];
    if (removed && removed.color === READ_MARK_COLOR && removed.anchor && removed.anchor.type === 'read') {
      this.removedReadAnchors = [...(this.removedReadAnchors || []), { anchor: removed.anchor, at: Date.now() }];
    }
    this.setState((state) => ({ highlights: state.highlights.filter((h) => h.id !== highlightId) }));
    // [claude comment] a highlight undone right after drawing may still be on its way to the server
    Promise.resolve(this.pendingHighlightSaves[highlightId]).then(() => this.save('deleteHighlight', { highlightId })).catch(this.saveFailed);
  }

  // ___bookmarks
  createBookmarkFrom = async (ownHighlightIds) => {
    const ownHighlights = this.state.highlights.filter((h) => ownHighlightIds.includes(h.id));
    if (ownHighlights.length === 0) return;
    const page = ownHighlights[0].page;
    const pageHighlights = ownHighlights.filter((h) => h.page === page);
    const top = Math.min(...pageHighlights.map((h) => Math.min(...h.points.map((p) => p[1])) - h.width / 2));
    let bookmark = {
      id: newId(), pdfId: this.state.pdf.id, page, y: Math.max(0, top - 0.012)
    };
    const highlightIds = [...new Set(pageHighlights.map((h) => h.id))];
    if (this.state.epubIndex) {
      const anchor = bookmarkAnchorOf(this.state.epubIndex, bookmark, ownHighlights.map((h) => ({ ...h, bookmarkId: bookmark.id })));
      bookmark = bookmarkInLayoutOf(this.state.epubIndex, { ...bookmark, anchor });
    }

    this.setState((state) => ({
      bookmarks: [...state.bookmarks, bookmark],
      highlights: state.highlights.map((h) => (highlightIds.includes(h.id) ? { ...h, bookmarkId: bookmark.id } : h))
    }), () => {
      const place = groupIntoPlaces(this.state.highlights, [bookmark])[0];
      this.setState({ savedPreview: place });
      clearTimeout(this.savedPreviewTimeout);
      this.savedPreviewTimeout = setTimeout(() => this.setState({ savedPreview: null }), 4000);
    });

    this.record({ undo: () => this.deleteBookmark(bookmark.id), redo: () => this.restoreMadeBookmark(bookmark, highlightIds) });
    this.saveBookmark(bookmark, highlightIds);
  }

  saveBookmark = async (bookmark, highlightIds) => {
    await Promise.all(highlightIds.map((id) => this.pendingHighlightSaves[id]).filter(Boolean));
    this.pendingBookmarkSave = this.save('createBookmark', { id: bookmark.id, pdfId: bookmark.pdfId, page: bookmark.page, y: bookmark.y, highlightIds, anchor: bookmark.anchor }).catch(this.saveFailed);
  }

  // [claude comment] undoing making a bookmark: it's gone and its strokes are plain strokes again
  deleteBookmark = (bookmarkId) => {
    this.setState((state) => ({
      bookmarks: state.bookmarks.filter((b) => b.id !== bookmarkId),
      highlights: state.highlights.map((h) => (h.bookmarkId === bookmarkId ? { ...h, bookmarkId: null } : h)),
      bookmarkPopover: null, selectedBookmark: null, savedPreview: null
    }));
    Promise.resolve(this.pendingBookmarkSave).then(() => this.save('deleteBookmark', { bookmarkId })).catch(this.saveFailed);
  }

  restoreMadeBookmark = (bookmark, highlightIds) => {
    this.setState((state) => ({
      bookmarks: [...state.bookmarks.filter((b) => b.id !== bookmark.id), bookmark],
      highlights: state.highlights.map((h) => (highlightIds.includes(h.id) ? { ...h, bookmarkId: bookmark.id } : h))
    }));
    this.saveBookmark(bookmark, highlightIds);
  }

  onBookmarkClick = (bookmark) => {
    this.setState((state) => ({
      selectedBookmark: state.selectedBookmark && state.selectedBookmark.id === bookmark.id ? null : { id: bookmark.id, key: `selected-${Date.now()}` },
      bookmarkPopover:  null
    }));
  }

  onBookmarkMenuClick = (bookmark, buttonEl) => {
    if (this.state.bookmarkPopover && this.state.bookmarkPopover.bookmark.id === bookmark.id) {
      this.setState({ bookmarkPopover: null });
    } else {
      const rect = buttonEl.getBoundingClientRect();
      const rootRect = this.rootEl.getBoundingClientRect();
      this.setState({
        bookmarkPopover: {
          bookmark,
          top: rect.bottom - rootRect.top + 6,
          right: Math.max(8, rootRect.right - rect.right)
        }
      });
    }
  }

  onBookmarkRegionChange = (bookmarkId, regionTop, regionBottom) => {
    const bookmark = this.state.bookmarks.find((b) => b.id === bookmarkId);
    if (!bookmark) return;
    const anchor = this.state.epubIndex ? bookmarkAnchorOf(this.state.epubIndex, { ...bookmark, regionTop, regionBottom }, []) : undefined;
    const stretched = anchor ? bookmarkInLayoutOf(this.state.epubIndex, { ...bookmark, anchor }) : { ...bookmark, regionTop, regionBottom };
    this.setBookmarkBand(stretched);
    this.record({ undo: () => this.setBookmarkBand(bookmark), redo: () => this.setBookmarkBand(stretched) });
  }

  setBookmarkBand = (bookmark) => {
    this.setState((state) => ({ bookmarks: state.bookmarks.map((b) => (b.id === bookmark.id ? bookmark : b)) }));
    const ifStretched = bookmark.regionTop !== null && bookmark.regionTop !== undefined;
    this.save('setBookmarkRegion', { bookmarkId: bookmark.id, regionTop: ifStretched ? bookmark.regionTop : null, regionBottom: ifStretched ? bookmark.regionBottom : null, anchor: bookmark.anchor }).catch(this.saveFailed);
  }

  removeBookmarkLocally = (bookmarkId) => {
    this.setState((state) => ({
      bookmarks: state.bookmarks.filter((b) => b.id !== bookmarkId),
      bookmarkPopover: null,
      selectedBookmark: null
    }));
  }

  removeBookmark = (bookmarkId) => {
    const bookmark = this.state.bookmarks.find((b) => b.id === bookmarkId);
    if (bookmark) this.record({ undo: () => this.restoreRemovedBookmark(bookmark), redo: () => this.removeBookmark(bookmarkId) });
    this.removeBookmarkLocally(bookmarkId);
    this.save('removeBookmark', { bookmarkId }).catch(this.saveFailed);
    if (this.props.onBookmarkRemoved) this.props.onBookmarkRemoved(bookmarkId);
  }

  // ___navigation
  // [claude comment] the book reopens on the page last looked at (this browser only)
  lastViewedFocus = (nOfPages) => {
    const page = readSetting(`lastViewedPage.${this.props.pdfId}`, null);
    return page && page <= nOfPages ? { page, y: 0, key: 'opened' } : null;
  }

  onPageChange = (viewedPage) => {
    this.setState({ viewedPage });
    // [claude comment] saved with the book a moment after the page settles, for the progress in the library
    clearTimeout(this.viewedPageTimeout);
    this.viewedPageTimeout = setTimeout(this.saveViewedPage, 1500);
    if (this.state.epubIndex) {
      writeSetting(`lastViewedAnchor.${this.props.pdfId}`, positionOfPage(this.state.epubIndex, viewedPage));
    } else {
      writeSetting(`lastViewedPage.${this.props.pdfId}`, viewedPage);
    }
  }

  setTrim = (trim) => {
    this.setState({ trim });
    writeSetting(`trim.${this.props.pdfId}`, trim);
  }

  // [claude comment] the marker button: on, one finger draws and two turn pages; off (the default), fingers turn pages and holding one still starts a mark - a stylus and the mouse draw either way
  setFingerDrawing = (ifFingerDrawing) => {
    this.setState({ ifFingerDrawing });
    writeSetting('ifFingerDrawing', ifFingerDrawing);
  }

  toggleReadBars = () => {
    const ifReadBarsShown = !this.state.ifReadBarsShown;
    this.setState({ ifReadBarsShown });
    writeSetting('ifReadBarsShown', ifReadBarsShown);
  }

  hideReadPages = async () => {
    const hiddenPages = await this.loadReadSegments();
    if (!this.unmounted) this.setState({ hiddenPages });
    return hiddenPages;
  }

  toggleReadPagesHidden = () => {
    if (this.state.hiddenPages) {
      this.setState({ hiddenPages: null });
    } else {
      this.onHideReadPagesClick();
    }
  }

  onHideReadPagesClick = async () => {
    const hiddenPages = await this.hideReadPages();
    const page = this.state.viewedPage;
    const nOfPages = this.state.pageSizes.length;
    if (hiddenPages.size === 0) {
      this.showToast('No page is fully read yet');
    } else if (hiddenPages.has(page)) {
      const unreadPage = shownNeighbourOf(page, 1, nOfPages, hiddenPages) || shownNeighbourOf(page, -1, nOfPages, hiddenPages);
      if (unreadPage) this.goToPage(unreadPage);
    }
  }

  nOfNewlyReadPages = () => (this.state.hiddenPages ? [...this.state.fullyReadPages].filter((page) => !this.state.hiddenPages.has(page)).length : 0)

  showMoveFolders = () => {
    readerCache.getMyFolders()
      .then((folders) => !this.unmounted && this.setState({ moveFolders: folders }))
      .catch(() => this.showToast("Couldn't load the folders - check your connection."));
  }

  markAsDone = () => {
    readerCache.getMyFolders()
      .then((folders) => {
        if (this.unmounted) return;
        const done = folders.find(folderTree.ifTopLevelNamed('Done'));
        if (done) {
          this.moveToFolder(done.id, done.name);
        } else {
          this.showToast("Couldn't find the Done folder.");
        }
      })
      .catch(() => this.showToast("Couldn't load the folders - check your connection."));
  }

  moveToFolder = (folderId, name) => {
    this.setState((state) => ({ pdf: { ...state.pdf, folderId }, ifMoreMenuOpen: false, moveFolders: null }));
    this.save('movePdf', { pdfId: this.state.pdf.id, folderId }).catch(this.saveFailed);
    this.showToast(`Moved to "${name}"`);
  }

  renderMoveFolders = () => {
    const folderId = this.state.pdf.folderId ? this.state.pdf.folderId : null;
    return <span className="more-menu" role="menu">
      <button type="button" role="menuitem" className="back" onClick={() => this.setState({ moveFolders: null })}>‹ Move to folder</button>
      {folderTree.treeOf(this.state.moveFolders, null, () => false).slice(1).map((id) => {
        const path = folderTree.pathOf(this.state.moveFolders, id);
        const name = path.map((f) => f.name).join(' / ');
        return <button type="button" role="menuitemradio" key={id} aria-checked={folderId === id} className={folderId === id ? '-current' : ''} onClick={() => this.moveToFolder(id, name)}>
          <span>{folderTree.ifTopLevelNamed('Done')(path[0]) && <Icon name="check_circle" className="done-mark"/>}{name}</span>
        </button>;
      })}
      <button type="button" role="menuitemradio" aria-checked={folderId === null} className={folderId === null ? '-current' : ''} onClick={() => this.moveToFolder(null, 'Unsorted')}>Unsorted</button>
    </span>;
  }

  chooseTrimMode = (mode) => {
    if (mode === 'manual') {
      this.setState({ ifMoreMenuOpen: false });
      if (this.viewer) this.viewer.startTrimming();
    } else {
      this.setTrim({ ...this.state.trim, mode });
    }
  }

  saveViewedPage = () => {
    clearTimeout(this.viewedPageTimeout);
    if (!this.state.pdf || this.savedViewedPage === `${this.state.viewedPage}/${this.state.pageSizes.length}`) return;
    this.savedViewedPage = `${this.state.viewedPage}/${this.state.pageSizes.length}`;
    this.save('updatePdf', { pdfId: this.state.pdf.id, viewedPage: this.state.viewedPage, nOfPages: this.state.pageSizes.length }).catch(() => {});
  }

  onSelectPlace = (place) => {
    this.setState({
      ifPlacesOpen: false,
      focus: { page: place.page, y: place.top, bookmarkId: place.bookmarks[0] ? place.bookmarks[0].id : null, key: `place-${place.key}-${Date.now()}` }
    });
  }

  // [claude comment] Ctrl/Cmd+F opens the book's own search instead of the browser's
  restoreRemovedBookmark = (bookmark) => {
    this.setState((state) => ({ bookmarks: [...state.bookmarks.filter((b) => b.id !== bookmark.id), bookmark] }));
    this.save('restoreBookmark', { bookmarkId: bookmark.id }).catch(this.saveFailed);
  }

  // ___undo
  // [claude comment] what was done in this book since it was opened, newest last: each entry is a list of steps { undo, redo } - strokes made or erased within a moment of each other (an eraser drag, a glide joining read bars) are one entry
  undoStack = []
  redoStack = []

  record = (step) => {
    if (this.ifReplaying) return;
    const last = this.undoStack[this.undoStack.length - 1];
    const now = Date.now();
    if (step.ifGrouped && last && last.ifGrouped && now - last.at < UNDO_GROUP_MS) {
      last.steps.push(step);
      last.at = now;
    } else {
      this.undoStack = [...this.undoStack.slice(-(UNDO_LIMIT - 1)), { steps: [step], ifGrouped: !!step.ifGrouped, at: now }];
    }
    this.redoStack = [];
    this.countUndos();
  }

  countUndos = () => {
    if (this.state.nOfUndos !== this.undoStack.length || this.state.nOfRedos !== this.redoStack.length) {
      this.setState({ nOfUndos: this.undoStack.length, nOfRedos: this.redoStack.length });
    }
  }

  replay = (from, to, direction) => {
    const entry = from.pop();
    if (!entry) return;
    this.ifReplaying = true;
    try {
      (direction === 'undo' ? [...entry.steps].reverse() : entry.steps).forEach((step) => step[direction]());
    } finally {
      this.ifReplaying = false;
    }
    to.push({ ...entry, at: 0 });
    this.countUndos();
  }

  undo = () => this.replay(this.undoStack, this.redoStack, 'undo')
  redo = () => this.replay(this.redoStack, this.undoStack, 'redo')

  onKeyDown = (event) => {
    const ifTyping = event.target.closest && event.target.closest('input, textarea, [contenteditable="true"]');
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !ifTyping && this.state.status === 'success') {
      event.preventDefault();
      if (event.shiftKey) { this.redo(); } else { this.undo(); }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y' && !ifTyping && this.state.status === 'success') {
      event.preventDefault();
      this.redo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f' && this.state.status === 'success') {
      event.preventDefault();
      this.setState({ ifSearchOpen: true, ifPlacesOpen: false });
    }
  }

  onSelectSearchResult = (result) => {
    const top = Math.min(...result.rects.map((rect) => rect.top));
    const key = `search-${result.key}-${Date.now()}`;
    this.setState({ focus: { page: result.page, y: top, key }, searchMark: { page: result.page, rects: result.rects, key } });
  }

  goToPage = (page) => {
    this.setState({ focus: { page, y: 0, key: `page-${page}-${Date.now()}` } });
  }

  setPageColor = (page, color) => {
    const previous = this.state.pageColors[page] || null;
    if (previous !== color) this.record({ undo: () => this.setPageColor(page, previous), redo: () => this.setPageColor(page, color) });
    if (this.state.epubIndex) {
      const index = this.state.epubIndex;
      const stored = {};
      Object.entries(this.state.epubStoredPageColors).forEach(([key, value]) => {
        if (pageColorsInLayoutOf(index, { [key]: value })[page] === undefined) stored[key] = value;
      });
      if (color) stored[positionKeyOf(positionOfPage(index, page))] = color;
      this.setState({ epubStoredPageColors: stored, pageColors: pageColorsInLayoutOf(index, stored) });
      this.save('updatePdf', { pdfId: this.state.pdf.id, pageColors: stored }).catch(this.saveFailed);
      return;
    }
    const pageColors = { ...this.state.pageColors };
    if (color) { pageColors[page] = color; } else { delete pageColors[page]; }
    this.setState({ pageColors });
    this.save('updatePdf', { pdfId: this.state.pdf.id, pageColors }).catch(this.saveFailed);
  }

  // [claude comment] per page, the read parts as [from, to] fractions of the page's text block (first to last line), so a page read from its first to its last line counts as fully read
  loadReadSegments = async () => {
    const marksByPage = {};
    this.state.highlights.filter((h) => h.color === READ_MARK_COLOR).forEach((h) => { (marksByPage[h.page] = marksByPage[h.page] || []).push(h); });
    const readSegments = {};
    await Promise.all(Object.keys(marksByPage).map(async (page) => {
      const lines = (await textLinesOf(this.state.pdfjs, this.state.pdfDocument, Number(page))).filter((line) => line.x1 - line.x0 > 0.01);
      const textTop = lines.length ? Math.min(...lines.map((line) => line.yCenter - line.height * 0.75)) : 0;
      const textBottom = lines.length ? Math.max(...lines.map((line) => line.yCenter + line.height * 0.55)) : 1;
      const toText = (y) => Math.max(0, Math.min(1, (y - textTop) / Math.max(0.01, textBottom - textTop)));
      readSegments[page] = marksByPage[page]
        .map((mark) => [toText(mark.points[0][1]), toText(mark.points[1][1])])
        .filter(([from, to]) => to - from > 0.005)
        .sort((a, b) => a[0] - b[0]);
    }));
    const ifCoversAll = (segments) => segments.reduce((at, [from, to]) => (from <= at + 0.001 ? Math.max(at, to) : at), 0) >= 0.999;
    const fullyReadPages = new Set(Object.keys(readSegments).filter((page) => ifCoversAll(readSegments[page])).map(Number));
    if (!this.unmounted) this.setState({ readSegments, fullyReadPages });
    return fullyReadPages;
  }

  readBackgroundOf = (page) => {
    const segments = (this.state.readSegments || {})[page];
    if (!segments || segments.length === 0) return null;
    const UNREAD = 'rgba(255, 255, 255, 0.05)';
    const stops = [];
    let at = 0;
    segments.forEach(([from, to]) => {
      if (from > at) stops.push(`${UNREAD} ${at * 100}%`, `${UNREAD} ${from * 100}%`);
      stops.push(`transparent ${Math.max(at, from) * 100}%`, `transparent ${to * 100}%`);
      at = Math.max(at, to);
    });
    if (at < 1) stops.push(`${UNREAD} ${at * 100}%`, `${UNREAD} 100%`);
    return `linear-gradient(to bottom, ${stops.join(', ')})`;
  }

  renderPageGrid = () => {
    const bookmarkedPages = new Set(this.state.bookmarks.map((b) => b.page));
    const viewedPage = this.state.viewedPage;
    const hiddenPages = this.state.hiddenPages || new Set();
    return <div className="page-grid-popup" role="dialog" aria-label="Go to page">
      <div className="page-color-row">
        <span className="label">Colour p. {viewedPage}</span>
        {MARKER_COLORS.map((color) =>
          <button
            type="button"
            key={color.value}
            className={`swatch ${this.state.pageColors[viewedPage] === color.value ? '-active' : ''}`}
            style={{ background: color.value }}
            onClick={() => this.setPageColor(viewedPage, this.state.pageColors[viewedPage] === color.value ? null : color.value)}
            aria-label={`${color.name} page`}
            aria-pressed={this.state.pageColors[viewedPage] === color.value}
          />
        )}
      </div>
      <div
        className="page-grid"
        ref={(el) => el && !el.dataset.scrolled && (el.dataset.scrolled = '1') && el.querySelector('.-current') && el.querySelector('.-current').scrollIntoView({ block: 'center' })}
      >
      {this.state.pageSizes.map((_, index) => {
        const page = index + 1;
        if (hiddenPages.has(page) && page !== viewedPage) return null;
        return <button
          type="button"
          key={page}
          className={`${page === this.state.viewedPage ? '-current' : ''} ${this.state.pageColors[page] ? '-colored' : ''} ${hiddenPages.has(page) ? '-hidden' : ''}`}
          style={this.state.pageColors[page] ? { '--page-color': this.state.pageColors[page] } : { '--read-background': this.readBackgroundOf(page) || undefined }}
          onClick={() => this.goToPage(page)}
        >
          {page}
          {bookmarkedPages.has(page) && <span className="bookmarked" aria-label="bookmarked"/>}
        </button>;
      })}
      </div>
      {
        hiddenPages.size > 0 &&
        <div className="hidden-pages-row">
          <span className="label">{hiddenPages.size} read {hiddenPages.size === 1 ? 'page' : 'pages'} hidden</span>
          <button type="button" onClick={() => this.setState({ hiddenPages: null })}>Show</button>
        </div>
      }
    </div>;
  }

  renderToolbar = () =>
    <div className="toolbar">
      <div className="left">
        <Link to={this.props.backTo || '/books'} state={this.state.pdf ? { fromBookId: this.state.pdf.id } : undefined} className="icon-button back" aria-label="Back to library">{icons.back}</Link>
        <div className="title-and-page">
          <div className="title-block">
            <div className="title">{this.state.pdf ? this.state.pdf.title : ''}</div>
            {
              this.state.pdf && this.state.pdf.sourceUrl &&
              <a className="source" href={this.state.pdf.sourceUrl} target="_blank" rel="noopener noreferrer">{this.state.pdf.sourceUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>
            }
          </div>
        </div>
      </div>

      <div className="center">
      <div className="tools">
        <span className="color-picker">
          <button
            type="button"
            className={`tool color-button ${this.state.ifFingerDrawing || this.state.ifLongPressDrawing ? '-selected' : ''}`}
            onClick={() => this.setFingerDrawing(!this.state.ifFingerDrawing)}
            aria-label="Draw with your finger"
            aria-pressed={this.state.ifFingerDrawing}
            title={this.state.ifFingerDrawing ? 'Fingers draw - tap to go back to holding a finger still to draw' : 'Tap to draw with your finger (or hold a finger still on the page)'}
          >
            <span className={`swatch ${this.state.color === ERASER_COLOR ? '-eraser' : ''}`} style={this.state.color === ERASER_COLOR ? null : { background: this.state.color }}/>
          </button>
          <button
            type="button"
            className={`tool color-menu-button ${this.state.ifColorMenuOpen ? '-open' : ''}`}
            onClick={() => this.setState((state) => ({ ifColorMenuOpen: !state.ifColorMenuOpen }))}
            aria-label="Marker colour"
            aria-expanded={this.state.ifColorMenuOpen}
          >
            <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
          {
            this.state.ifColorMenuOpen &&
            <span className="color-menu" role="menu">
              {MARKER_COLORS.map((color) =>
                <button
                  type="button"
                  role="menuitemradio"
                  key={color.value}
                  className={this.state.color === color.value ? '-active' : ''}
                  onClick={() => this.selectColor(color.value)}
                  aria-checked={this.state.color === color.value}
                >
                  <span className="swatch" style={{ background: color.value }}/>{color.name}
                </button>
              )}
              <button
                type="button"
                role="menuitemradio"
                className={this.state.color === ERASER_COLOR ? '-active' : ''}
                onClick={() => this.selectColor(ERASER_COLOR)}
                aria-checked={this.state.color === ERASER_COLOR}
              >
                <span className="swatch -eraser"/>Erase
              </button>
            </span>
          }
        </span>
        <button type="button" className="tool undo-button" onClick={this.undo} disabled={this.state.nOfUndos === 0} aria-label="Undo" title="Undo (Ctrl+Z)">{icons.undo}</button>
        <button type="button" className="tool redo-button" onClick={this.redo} disabled={this.state.nOfRedos === 0} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">{icons.redo}</button>
      </div>

      {
        this.state.status === 'success' &&
        <div className="pager">
          <button type="button" className="icon-button" onClick={() => this.viewer && this.viewer.previousPage()} disabled={!shownNeighbourOf(this.state.viewedPage, -1, this.state.pageSizes.length, this.state.hiddenPages)} aria-label="Previous page">
            {icons.back}
          </button>
          <button
            type="button"
            className={`page-number ${this.state.ifPageGridOpen ? '-open' : ''}`}
            onClick={() => this.setState((state) => ({ ifPageGridOpen: !state.ifPageGridOpen, ifColorMenuOpen: false, ifMoreMenuOpen: false }))}
            aria-expanded={this.state.ifPageGridOpen}
          >
            {this.state.viewedPage} <span className="of">/ {this.state.pageSizes.length}</span>
          </button>
          {this.state.ifPageGridOpen && this.renderPageGrid()}
          <button type="button" className="icon-button" onClick={() => this.viewer && this.viewer.nextPage()} disabled={!shownNeighbourOf(this.state.viewedPage, 1, this.state.pageSizes.length, this.state.hiddenPages)} aria-label="Next page">
            {icons.forward}
          </button>
        </div>
      }
      </div>

      <div className="right">
        <button
          type="button"
          className={`search-button ${this.state.ifSearchOpen ? '-active' : ''}`}
          onClick={() => this.setState((state) => ({ ifSearchOpen: !state.ifSearchOpen, ifPlacesOpen: false, ifFlashcardsOpen: false, searchMark: state.ifSearchOpen ? null : state.searchMark }))}
          disabled={this.state.status !== 'success'}
          aria-label="Search in this book"
          aria-expanded={this.state.ifSearchOpen}
        >
          {icons.search}
        </button>
        {
          this.state.bookmarks.length > 0 &&
          <button
            type="button"
            className={`places-button -has-count ${this.state.ifPlacesOpen ? '-active' : ''}`}
            onClick={() => this.setState((state) => ({ ifPlacesOpen: !state.ifPlacesOpen, ifSearchOpen: false, ifFlashcardsOpen: false, bookmarkPopover: null }))}
            aria-expanded={this.state.ifPlacesOpen}
            disabled={this.state.status !== 'success'}
          >
            {icons.bookmark}
            <span className="label">Bookmarks</span>
            <span className="count">{this.state.bookmarks.length}</span>
          </button>
        }
        {
          this.state.flashcards.length > 0 &&
          <button
            type="button"
            className={`places-button -has-count ${this.state.ifFlashcardsOpen ? '-active' : ''}`}
            onClick={() => this.setState((state) => ({ ifFlashcardsOpen: !state.ifFlashcardsOpen, ifPlacesOpen: false, ifSearchOpen: false, bookmarkPopover: null }))}
            aria-expanded={this.state.ifFlashcardsOpen}
          >
            {icons.flashcards}
            <span className="label">Flashcards</span>
            <span className="count">{this.state.flashcards.length}</span>
          </button>
        }
        <span className="more-holder">
          <button
            type="button"
            className={`more-button ${this.state.ifMoreMenuOpen ? '-active' : ''}`}
            onClick={() => this.setState((state) => ({ ifMoreMenuOpen: !state.ifMoreMenuOpen, moveFolders: null, ifTrimOptionsOpen: false, ifColorMenuOpen: false, ifPageGridOpen: false }))}
            disabled={this.state.status !== 'success'}
            aria-label="More"
            aria-expanded={this.state.ifMoreMenuOpen}
          >
            {icons.more}
          </button>
          {
            this.state.ifMoreMenuOpen && this.state.moveFolders && this.renderMoveFolders()
          }
          {
            this.state.ifMoreMenuOpen && !this.state.moveFolders &&
            <span className="more-menu" role="menu">
              <button type="button" role="menuitem" onClick={this.showMoveFolders}>Move to folder</button>
              <button type="button" role="menuitem" className="mark-read" onClick={this.markAsDone}>Mark as Done<Icon name="check_circle"/></button>
              <button type="button" role="menuitemcheckbox" aria-checked={this.state.ifReadBarsShown} onClick={this.toggleReadBars}>
                Progress bars<span className="value">{this.state.ifReadBarsShown ? 'on' : 'off'}</span>
              </button>
              <button type="button" role="menuitemcheckbox" aria-checked={!!this.state.hiddenPages} onClick={this.toggleReadPagesHidden}>
                Hide read pages<span className="value">{this.state.hiddenPages ? 'on' : 'off'}</span>
              </button>
              {
                this.nOfNewlyReadPages() > 0 &&
                <button type="button" role="menuitem" className="sub-action" onClick={this.onHideReadPagesClick}>
                  Hide {this.nOfNewlyReadPages()} newly read {this.nOfNewlyReadPages() === 1 ? 'page' : 'pages'}
                </button>
              }
              <span className="theme-row">
                Theme
                <span className="segmented" role="radiogroup" aria-label="Theme">
                  {Object.keys(READER_THEMES).map((theme) =>
                    <button
                      type="button"
                      role="radio"
                      key={theme}
                      className={this.state.theme === theme ? '-active' : ''}
                      aria-checked={this.state.theme === theme}
                      onClick={() => { this.setState({ theme }); writeSetting('theme', theme); }}
                    >
                      {READER_THEMES[theme].name}
                    </button>
                  )}
                </span>
              </span>
              {
                this.state.epubIndex &&
                <span className="text-size">
                  Text size
                  <span className="stepper">
                    <button type="button" onClick={() => this.changeTextSize(-1)} disabled={this.state.textSize <= TEXT_SIZES[0] || !!this.state.relayout} aria-label="Smaller text">A−</button>
                    <span className="value">{this.state.textSize}</span>
                    <button type="button" onClick={() => this.changeTextSize(1)} disabled={this.state.textSize >= TEXT_SIZES[TEXT_SIZES.length - 1] || !!this.state.relayout} aria-label="Bigger text">A+</button>
                  </span>
                </span>
              }
              <button
                type="button"
                aria-expanded={this.state.ifTrimOptionsOpen}
                onClick={() => this.setState((state) => ({ ifTrimOptionsOpen: !state.ifTrimOptionsOpen }))}
              >
                Trim margins
                <span className="value">
                  {TRIM_MODE_NAMES[this.state.trim.mode].toLowerCase()}
                  <svg className={this.state.ifTrimOptionsOpen ? '-open' : ''} viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </span>
              </button>
              {
                this.state.ifTrimOptionsOpen &&
                <span className="segmented" role="radiogroup" aria-label="Trim margins">
                  {['off', 'auto', 'manual'].map((mode) =>
                    <button
                      type="button"
                      role="radio"
                      key={mode}
                      className={this.state.trim.mode === mode ? '-active' : ''}
                      aria-checked={this.state.trim.mode === mode}
                      onClick={() => this.chooseTrimMode(mode)}
                    >
                      {TRIM_MODE_NAMES[mode]}
                    </button>
                  )}
                </span>
              }
            </span>
          }
        </span>
      </div>

      {
        this.state.ifSearchOpen &&
        <PdfSearch
          key={this.state.layoutKey}
          pdfjs={this.state.pdfjs}
          pdfDocument={this.state.pdfDocument}
          pdfId={this.props.pdfId}
          onSelect={this.onSelectSearchResult}
          onClose={() => this.setState({ ifSearchOpen: false, searchMark: null })}
        />
      }

      {
        this.state.ifPlacesOpen &&
        <PdfPlaces
          pdfjs={this.state.pdfjs}
          pdfDocument={this.state.pdfDocument}
          highlights={this.state.highlights}
          bookmarks={this.state.bookmarks}
          currentPage={this.state.viewedPage}
          onSelect={this.onSelectPlace}
          onRemoveBookmark={this.removeBookmark}
          onClose={() => this.setState({ ifPlacesOpen: false })}
        />
      }

      {
        this.state.ifFlashcardsOpen &&
        <PdfFlashcardList
          flashcards={this.state.flashcards.map((flashcard) => ({ ...flashcard, page: this.flashcardPlaceOf(flashcard).page }))}
          courseId={this.state.pdf.courseId}
          onSelect={this.onSelectFlashcard}
          onClose={() => this.setState({ ifFlashcardsOpen: false })}
        />
      }
    </div>

  renderLoading = () => {
    const progress = this.state.progress;
    return <div className="loading">
      {
        this.state.status === 'failure' ?
          <p className="error">{this.state.error}</p> :
          <>
            <div className="bar"><div style={{ width: progress && progress.total ? `${100 * progress.loaded / progress.total}%` : '15%' }}/></div>
            <p>
              {
                progress && progress.total && progress.phase === 'layout' ? `Laying out chapter ${progress.loaded} / ${progress.total}` :
                progress && progress.total && progress.phase === 'anchoring' ? `Updating your marks for the new layout, chapter ${progress.loaded} / ${progress.total}` :
                progress && progress.total ? `Downloading ${(progress.loaded / 1e6).toFixed(1)} / ${(progress.total / 1e6).toFixed(1)} MB` :
                progress && progress.phase === 'saving' ? 'Saving this page…' :
                'Opening…'
              }
            </p>
          </>
      }
    </div>;
  }

  onViewerPointerDown = (event) => {
    const isOnBookmark = !!event.target.closest('.ribbon, .ribbon-line, .ribbon-more, .region-handle');
    this.closedMenuOf = this.state.highlightMenu ? { highlightId: this.state.highlightMenu.highlight.id, at: Date.now() } : null;
    if (this.state.highlightMenu || this.state.bookmarkPopover || this.state.ifColorMenuOpen || this.state.ifMoreMenuOpen || this.state.ifPageGridOpen || (this.state.selectedBookmark && !isOnBookmark)) {
      this.setState((state) => ({
        bookmarkPopover:  isOnBookmark ? state.bookmarkPopover : null,
        highlightMenu:    null,
        selectedBookmark: isOnBookmark ? state.selectedBookmark : null,
        ifColorMenuOpen:  false,
        ifMoreMenuOpen:   false,
        ifPageGridOpen:   false
      }));
    }
  }

  renderBookmarkPopover = () => {
    const { bookmark, top, right } = this.state.bookmarkPopover;
    return <div className="bookmark-popover" style={{ top, right }} role="dialog" aria-label="Bookmark">
      <button type="button" className="remove" onClick={() => this.removeBookmark(bookmark.id)}>Remove</button>
    </div>;
  }

  render = () =>
    <div className={css.reader} ref={(el) => this.rootEl = el}>
      {this.renderToolbar()}

      <div className="viewer-area" ref={(el) => this.viewerAreaEl = el} onPointerDownCapture={this.onViewerPointerDown}>
        {
          this.state.status === 'success' ?
            <PdfViewer
              key={this.state.layoutKey}
              ref={(el) => this.viewer = el}
              maxPageWidth={this.state.epubDisplayWidth || undefined}
              ifEpub={!!this.state.epubIndex}
              theme={this.state.theme}
              pdfjs={this.state.pdfjs}
              pdfDocument={this.state.pdfDocument}
              pageSizes={this.state.pageSizes}
              highlights={this.state.highlights}
              bookmarks={this.state.bookmarks}
              color={this.state.color}
              zoom={1}
              focus={this.state.focus}
              searchMark={this.state.searchMark}
              onCreateHighlight={this.onCreateHighlight}
              onDeleteHighlight={this.onDeleteHighlight}
              onHighlightTap={this.onHighlightTap}
              ifFingerDrawing={this.state.ifFingerDrawing}
              onLongPressDrawing={(ifLongPressDrawing) => this.setState({ ifLongPressDrawing })}
              ifReadBarsShown={this.state.ifReadBarsShown}
              hiddenPages={this.state.hiddenPages}
              onBookmarkClick={this.onBookmarkClick}
              selectedBookmark={this.state.selectedBookmark}
              onBookmarkMenuClick={this.onBookmarkMenuClick}
              onBookmarkRegionChange={this.onBookmarkRegionChange}
              onPageChange={this.onPageChange}
              trimMode={this.state.trim.mode}
              manualTrim={this.state.trim.manual}
              onManualTrimSave={(manual) => this.setTrim({ mode: 'manual', manual })}
            /> :
            this.renderLoading()
        }
        {
          this.state.relayout &&
          <div className="relayout-note" role="status">
            Laying the book out for this size{this.state.relayout.total ? ` · chapter ${this.state.relayout.loaded} / ${this.state.relayout.total}` : '…'}
          </div>
        }
        {
          this.state.savedPreview &&
          <div className="saved-preview" role="status">
            <div className="caption"><span className="mini-ribbon"/>Bookmarked · p. {this.state.savedPreview.page}</div>
            <PlaceSnippet
              pdfjs={this.state.pdfjs}
              pdfDocument={this.state.pdfDocument}
              place={this.state.savedPreview}
              pageHighlights={this.state.highlights.filter((h) => h.page === this.state.savedPreview.page)}
            />
          </div>
        }
      </div>

      {this.state.bookmarkPopover && this.renderBookmarkPopover()}
      {this.state.highlightMenu && this.renderHighlightMenu()}
      {
        this.state.flashcardDraft &&
        <PdfFlashcards
          pdfId={this.state.pdf.id}
          courseId={this.state.pdf.courseId}
          bookTitle={this.state.pdf.title}
          marked={this.state.flashcardDraft.marked}
          passage={this.state.flashcardDraft.passage}
          place={this.state.flashcardDraft.place}
          color={this.state.flashcardDraft.color}
          onAdded={this.onFlashcardAdded}
          onClose={() => this.setState({ flashcardDraft: null })}
        />
      }
      {this.state.toast && <div className="toast" role="status">{this.state.toast}</div>}
      {this.props.footer}
    </div>
}

export default PdfReader;
