import { pointsToHighlight, highlightToPathD, toReadMark, wordAt, READ_MARK_COLOR, ERASER_COLOR } from '~/services/pdf/geometry';
import { textLinesOf, lineSpacingOf, SNAPSHOT_CONTEXT_LINES } from '~/services/pdf/textLinesOf';
import { autoTrimOf } from '~/services/pdf/autoTrim';

import { flushSync } from 'react-dom';

import READER_THEMES from '~/services/pdf/readerThemes';

import css from './index.scss';

const PAGE_PADDING_TOP = 0;
const MAX_PAGE_WIDTH = 1200;
const MAX_CANVAS_PIXELS = 5 * 1000 * 1000;
const MAX_RENDER_ATTEMPTS = 3;
const STUCK_RENDER_MS = 20000;
const MAX_BLANK_REDRAWS = 2;
const VIEW_WIDTH = 1000;
const DEFAULT_MARKER_WIDTH = 0.017;
const SVG_NS = 'http://www.w3.org/2000/svg';
const MIN_TRIMMED_WIDTH = 0.3;
const MIN_REGION_HEIGHT = 0.02;
const SWIPE_TURN_MS = 220;
const PEEK_GAP = 24;

// [claude comment] the strip along the right edge of the shown page where a glide makes a read bar - the same size on every page, bookmarks hang at its left edge
const STRIP_WIDTH = 40;
// [claude comment] a finger held still this long starts a mark where it is - before that, moving scrolls or turns the page
const LONG_PRESS_MS = 350;
const LONG_PRESS_SLOP = 10;
const DOUBLE_TAP_MS = 300;
const zoneLeftOf = (visibleRight) => `calc(${visibleRight * 100}% - ${STRIP_WIDTH}px)`;

const shownNeighbourOf = (page, step, nOfPages, hiddenPages) => {
  let next = page + step;
  while (hiddenPages && hiddenPages.has(next)) next += step;
  return next >= 1 && next <= nOfPages ? next : null;
};

class PdfPage extends React.PureComponent {
  static propTypes = {
    pageNumber: PropTypes.number.isRequired,
    width: PropTypes.number.isRequired,
    height: PropTypes.number.isRequired,
    sheetWidth: PropTypes.number.isRequired,
    sheetLeft: PropTypes.number.isRequired,
    trimEdit: PropTypes.array,
    onTrimHandleDown: PropTypes.func.isRequired,
    searchRects: PropTypes.array,
    textRight: PropTypes.number.isRequired,
    ifReadBarsShown: PropTypes.bool.isRequired,
    visibleRight: PropTypes.number.isRequired,
    textLeft: PropTypes.number.isRequired,
    searchKey: PropTypes.string,
    highlights: PropTypes.array.isRequired,
    bookmarks: PropTypes.array.isRequired,
    focusedBookmarkId: PropTypes.string,
    selectedBookmark: PropTypes.object,
    onBookmarkMenuClick: PropTypes.func.isRequired,
    onRegionHandleDown: PropTypes.func.isRequired,
    registerPage: PropTypes.func.isRequired,
    onBookmarkClick: PropTypes.func.isRequired
  }

  render = () => {
    const viewHeight = VIEW_WIDTH * this.props.height / this.props.sheetWidth;
    const ribbonLeft = zoneLeftOf(this.props.visibleRight);
    const trimEdit = this.props.trimEdit;
    return <div
      className="page"
      data-page={this.props.pageNumber}
      ref={(el) => this.props.registerPage(this.props.pageNumber, el)}
      style={{ width: this.props.width, height: this.props.height }}
    >
      <div className="canvas-holder"/>
      <div className="page-placeholder">
        <span className="spinner"/>
        <span className="text">p. {this.props.pageNumber}</span>
        <button type="button" className="retry" data-retry-page={this.props.pageNumber} onPointerDown={(event) => event.stopPropagation()}>Couldn't show this page · Retry</button>
        <pre className="error-text" onPointerDown={(event) => event.stopPropagation()}/>
        <button type="button" className="copy-error" data-copy-error onPointerDown={(event) => event.stopPropagation()}>Copy error</button>
      </div>
      {/* [claude comment] the full page, shifted left by the trimmed margin - strokes and their coordinates are always relative to it */}
      <div className="sheet" style={{ left: this.props.sheetLeft, width: this.props.sheetWidth }}>
      <svg className="highlights" viewBox={`0 0 ${VIEW_WIDTH} ${viewHeight}`} preserveAspectRatio="none">
        {this.props.highlights.filter((highlight) => highlight.color !== READ_MARK_COLOR).map((highlight) =>
          <path
            key={highlight.key || highlight.id}
            data-highlight-id={highlight.id}
            d={highlightToPathD(highlight.points, VIEW_WIDTH, viewHeight)}
            stroke={highlight.color}
            strokeWidth={highlight.width * viewHeight}
            strokeLinecap={highlight.points.length === 2 ? 'butt' : 'round'}
          />
        )}
      </svg>
      <svg className="live-layer" viewBox={`0 0 ${this.props.sheetWidth} ${this.props.height}`}/>
      {this.props.ifReadBarsShown && <div className="glide-zone" style={{ left: ribbonLeft, width: STRIP_WIDTH }}/>}
      {this.props.ifReadBarsShown && this.props.highlights.filter((highlight) => highlight.color === READ_MARK_COLOR).map((mark) =>
        <div
          key={mark.key || mark.id}
          className={`read-bar ${mark.points[0][1] <= 0 ? '-from-top' : ''} ${mark.points[1][1] >= 1 ? '-to-bottom' : ''}`}
          data-highlight-id={mark.id}
          style={{ left: ribbonLeft, width: STRIP_WIDTH, top: `${mark.points[0][1] * 100}%`, height: `${(mark.points[1][1] - mark.points[0][1]) * 100}%` }}
        />
      )}
      {this.props.bookmarks.map((bookmark) => {
        const selection = this.props.selectedBookmark && this.props.selectedBookmark.id === bookmark.id ? this.props.selectedBookmark : null;
        const isFocused = !selection && bookmark.id === this.props.focusedBookmarkId;
        const state = selection ? '-selected' : isFocused ? '-focused' : '';
        return <React.Fragment key={bookmark.id}>
          {
            (selection || isFocused) &&
            <div
              key={selection ? `${selection.key}-area` : 'focus-area'}
              className={`focus-area ${state}`}
              style={{
                '--ribbon-color': bookmark.color || undefined,
                left: `calc(${this.props.textLeft * 100}% - 8px)`,
                width: `calc(${this.props.visibleRight * 100}% - ${this.props.textLeft * 100}% + 8px)`,
                top: `${bookmark.top * 100}%`,
                height: `${Math.max(0, bookmark.bottom - bookmark.top) * 100}%`
              }}
            />
          }
          <div
            className={`ribbon-line ${state}`}
            style={{ '--ribbon-color': bookmark.color || undefined, left: ribbonLeft, top: `${bookmark.top * 100}%`, height: `${Math.max(0, bookmark.bottom - bookmark.top) * 100}%` }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => this.props.onBookmarkClick(bookmark)}
          />
          <button
            key={selection ? `${selection.key}-ribbon` : 'ribbon'}
            type="button"
            className={`ribbon ${state}`}
            style={{ '--ribbon-color': bookmark.color || undefined, left: ribbonLeft, top: `${bookmark.top * 100}%`, '--ribbon-travel': `${Math.max(0, (bookmark.bottom - bookmark.top) * this.props.height - 30)}px` }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => this.props.onBookmarkClick(bookmark)}
            aria-label={`Bookmark on page ${this.props.pageNumber}`}
          />
          {
            selection &&
            ['top', 'bottom'].map((edge) =>
              <div
                key={edge}
                className={`region-handle -${edge}`}
                style={{ left: `calc(${(this.props.textLeft + this.props.textRight) * 50}% + 20px)`, top: `${bookmark[edge] * 100}%` }}
                onPointerDown={(event) => this.props.onRegionHandleDown(bookmark, edge, event)}
              />
            )
          }
          {
            selection &&
            <button
              type="button"
              className="ribbon-more"
              style={{ left: `calc(${ribbonLeft} - 36px)`, top: `${bookmark.top * 100}%` }}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => this.props.onBookmarkMenuClick(bookmark, event.currentTarget)}
              aria-label="Bookmark options"
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>
            </button>
          }
        </React.Fragment>;
      })}
      {(this.props.searchRects || []).map((rect, index) =>
        <div
          key={`${this.props.searchKey}-${index}`}
          className="search-mark"
          style={{ left: `${rect.left * 100}%`, width: `${(rect.right - rect.left) * 100}%`, top: `${rect.top * 100}%`, height: `${(rect.bottom - rect.top) * 100}%` }}
        />
      )}
      </div>

      {
        trimEdit &&
        <>
          <div className="trim-shade -left" style={{ width: `${trimEdit[0] * 100}%` }}/>
          <div className="trim-shade -right" style={{ width: `${(1 - trimEdit[1]) * 100}%` }}/>
          <div className="trim-handle" style={{ left: `${trimEdit[0] * 100}%` }} onPointerDown={(event) => this.props.onTrimHandleDown(0, event)} role="slider" aria-label="Left trim" aria-valuenow={Math.round(trimEdit[0] * 100)}/>
          <div className="trim-handle" style={{ left: `${trimEdit[1] * 100}%` }} onPointerDown={(event) => this.props.onTrimHandleDown(1, event)} role="slider" aria-label="Right trim" aria-valuenow={Math.round(trimEdit[1] * 100)}/>
        </>
      }


    </div>
  }
}

class PdfViewer extends React.Component {
  static propTypes = {
    pdfjs: PropTypes.object.isRequired,
    pdfDocument: PropTypes.object.isRequired,
    pageSizes: PropTypes.array.isRequired,
    highlights: PropTypes.array.isRequired,
    bookmarks: PropTypes.array.isRequired,
    color: PropTypes.string.isRequired,
    zoom: PropTypes.number.isRequired,
    focus: PropTypes.object,
    searchMark: PropTypes.object,
    onCreateHighlight: PropTypes.func.isRequired,
    onDeleteHighlight: PropTypes.func.isRequired,
    onHighlightTap: PropTypes.func.isRequired,
    // [claude comment] epubs are laid out for a page width; they're drawn at it rather than stretched to the screen
    maxPageWidth: PropTypes.number,
    ifEpub: PropTypes.bool,
    theme: PropTypes.string.isRequired,
    ifFingerDrawing: PropTypes.bool.isRequired,
    // [claude comment] (true) when a mark started by holding a finger still begins, (false) the moment that finger lifts - the toolbar's marker button is lit meanwhile
    onLongPressDrawing: PropTypes.func,
    ifReadBarsShown: PropTypes.bool.isRequired,
    hiddenPages: PropTypes.object,
    onBookmarkClick: PropTypes.func.isRequired,
    selectedBookmark: PropTypes.object,
    onBookmarkMenuClick: PropTypes.func.isRequired,
    onBookmarkRegionChange: PropTypes.func.isRequired,
    onPageChange: PropTypes.func.isRequired,
    trimMode: PropTypes.oneOf(['off', 'auto', 'manual']).isRequired,
    manualTrim: PropTypes.array,
    onManualTrimSave: PropTypes.func.isRequired
  }

  state = {
    containerWidth: 0,
    page: this.props.focus ? this.props.focus.page : 1,
    // [claude comment] automatically found [left, right] edges of the book's text block, as fractions of the page width
    autoTrim: null,
    // [claude comment] per page: distance between text lines (how far down a bookmark's snapshot reaches) and the right edge of the text (where bookmarks hang), { page: { spacing, right } }
    pageMetrics: {},
    regionDrag: null,
    // [claude comment] [left, right] being set by hand (for every page), or null
    trimEdit: null
  }

  // [claude comment] drawn pages (current and its two neighbours) as images, { pageNumber: { img, url, width } } - a page is drawn by pdf.js into a canvas, checked, turned into an image file, and the canvas is freed, so no canvas stays on screen (Firefox can lose a displayed canvas's contents and show white)
  pages = {}
  rendering = null
  renderAttempts = {}
  renderErrors = {}
  blankRedraws = {}

  componentDidMount = () => {
    this.watchdog = setInterval(this.checkRendering, 1000);
    document.addEventListener('keydown', this.onKeyDown);
    this.resizeObserver = new ResizeObserver((entries) => {
      const containerWidth = Math.round(entries[0].contentRect.width);
      if (containerWidth !== this.state.containerWidth) {
        this.setState({ containerWidth });
      }
    });
    this.resizeObserver.observe(this.scrollerEl);
    this.props.onPageChange(this.state.page);
  }

  componentDidUpdate = (prevProps, prevState) => {
    if (this.props.focus && (!prevProps.focus || prevProps.focus.key !== this.props.focus.key)) {
      this.goToPage(this.props.focus.page, this.props.focus.y);
      return;
    }
    if (prevState.page !== this.state.page) {
      this.props.onPageChange(this.state.page);
      if (this.state.trimEdit) this.setState({ trimEdit: null });
    }
    if (prevState.containerWidth === 0 && this.state.containerWidth > 0 && this.props.focus) {
      this.scrollToY(this.props.focus.y);
    } else if (this.pendingY !== undefined && this.state.containerWidth > 0) {
      this.scrollToY(this.pendingY);
    }
    this.pendingY = undefined;
    this.showAndSchedule();
  }

  componentWillUnmount = () => {
    this.unmounted = true;
    this.cancelLongPress();
    if (this.barTap) clearTimeout(this.barTap.timer);
    clearInterval(this.watchdog);
    clearTimeout(this.swipeTimeout);
    document.removeEventListener('keydown', this.onKeyDown);
    this.resizeObserver.disconnect();
    if (this.rendering) this.rendering.cancel();
    Object.values(this.pages).forEach(forgetImage);
  }

  // ___navigation
  // [claude comment] targetPage moves synchronously, so quick repeated taps on an arrow each count (this.state.page only updates after a render)
  targetPage = this.state.page

  goToPage = (page, y = 0) => {
    const clamped = Math.max(1, Math.min(this.props.pageSizes.length, page));
    this.pendingY = y;
    this.targetPage = clamped;
    if (clamped === this.state.page) {
      this.scrollToY(y);
      this.pendingY = undefined;
    } else {
      this.setState({ page: clamped });
    }
  }

  neighbourOf = (page, step) => shownNeighbourOf(page, step, this.props.pageSizes.length, this.props.hiddenPages)

  wantedPages = () => [this.state.page, this.neighbourOf(this.state.page, 1), this.neighbourOf(this.state.page, -1)].filter(Boolean)

  previousPage = () => this.goToPage(this.neighbourOf(this.targetPage, -1) || this.targetPage)
  nextPage     = () => this.goToPage(this.neighbourOf(this.targetPage, 1) || this.targetPage)

  onKeyDown = (event) => {
    if (event.target.closest && event.target.closest('input, textarea, [contenteditable="true"]')) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      event.preventDefault();
      this.nextPage();
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault();
      this.previousPage();
    }
  }

  // ___layout
  pageWidth = () => Math.max(200, Math.min(this.state.containerWidth, this.props.maxPageWidth || MAX_PAGE_WIDTH) * this.props.zoom)

  // [left, right] of the page that's shown, or null while the automatic trim isn't known yet
  trimOf = (pageNumber) => {
    if (this.state.trimEdit && pageNumber === this.state.page) return [0, 1];
    if (this.props.trimMode === 'off') return [0, 1];
    if (this.props.trimMode === 'manual') return this.props.manualTrim || [0, 1];
    if (!this.state.autoTrim || !this.props.ifReadBarsShown) return this.state.autoTrim;
    // [claude comment] with progress bars on, the automatic trim leaves room for the strip right of the text: extra solves extra * sheetWidth = STRIP_WIDTH
    const [left, right] = this.state.autoTrim;
    const extra = STRIP_WIDTH * (right - left) / Math.max(1, this.pageWidth() - STRIP_WIDTH);
    return [left, Math.min(1, right + extra)];
  }

  // the shown part fills the page width; the full page (the sheet) is wider by 1 / (right - left)
  layoutOf = (pageNumber) => {
    const [left, right] = this.trimOf(pageNumber) || [0, 1];
    const size = this.props.pageSizes[pageNumber - 1];
    const width = this.pageWidth();
    const sheetWidth = width / (right - left);
    return { left, right, width, sheetWidth, height: sheetWidth * size.height / size.width };
  }

  pageHeight = () => this.layoutOf(this.state.page).height

  // [claude comment] the bottom of what the bookmark's snapshot shows: its marked lines plus the context lines below them
  snapshotBottomOf = (bookmark) => {
    const own = this.props.highlights.filter((h) => h.bookmarkId === bookmark.id && h.page === bookmark.page);
    const marked = own.length ? Math.max(...own.map((h) => Math.max(...h.points.map((p) => p[1])) + h.width / 2)) : bookmark.y + 0.03;
    const metrics = this.pageMetricsOf(bookmark.page);
    return Math.min(1, marked + (metrics ? metrics.spacing * SNAPSHOT_CONTEXT_LINES : 0.05));
  }

  regionOf = (bookmark) => {
    if (this.state.regionDrag && this.state.regionDrag.bookmarkId === bookmark.id) {
      return this.state.regionDrag;
    } else if (bookmark.regionTop !== null && bookmark.regionTop !== undefined) {
      return { top: bookmark.regionTop, bottom: bookmark.regionBottom };
    } else {
      return { top: bookmark.y, bottom: this.snapshotBottomOf(bookmark) };
    }
  }

  // ___stretching a bookmark
  onRegionHandleDown = (bookmark, edge, event) => {
    event.stopPropagation();
    event.preventDefault();
    this.pagesEl.setPointerCapture(event.pointerId);
    this.regionDrag = { pointerId: event.pointerId, bookmarkId: bookmark.id, edge, ...this.regionOf(bookmark) };
    this.setState({ regionDrag: this.regionDrag });
  }

  moveRegionHandle = (event) => {
    const rect = this.pageEl.querySelector('.sheet').getBoundingClientRect();
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    const drag = this.regionDrag;
    this.regionDrag = drag.edge === 'top' ?
      { ...drag, top: Math.min(y, drag.bottom - MIN_REGION_HEIGHT) } :
      { ...drag, bottom: Math.max(y, drag.top + MIN_REGION_HEIGHT) };
    this.setState({ regionDrag: this.regionDrag });
  }

  finishRegionDrag = () => {
    const { bookmarkId, top, bottom } = this.regionDrag;
    this.regionDrag = null;
    this.props.onBookmarkRegionChange(bookmarkId, Math.round(top * 10000) / 10000, Math.round(bottom * 10000) / 10000);
    this.setState({ regionDrag: null });
  }

  // [claude comment] a bookmark takes the marker colour of the strokes it was made with
  colorOf = (bookmark) => {
    const own = this.props.highlights.find((h) => h.bookmarkId === bookmark.id);
    return own ? own.color : null;
  }

  pageMetricsOf = (pageNumber) => {
    if (!this.state.pageMetrics[pageNumber] && !this.pageMetricsRequests[pageNumber]) {
      this.pageMetricsRequests[pageNumber] = true;
      textLinesOf(this.props.pdfjs, this.props.pdfDocument, pageNumber).then((lines) => {
        const rights = lines.filter((line) => line.x1 - line.x0 > 0.05).map((line) => line.x1).sort((a, b) => a - b);
        const right = rights.length >= 3 ? rights[Math.floor(rights.length * 0.95)] : 0.9;
        const lefts = lines.filter((line) => line.x1 - line.x0 > 0.05).map((line) => line.x0).sort((a, b) => a - b);
        const left = lefts.length >= 3 ? lefts[Math.floor(lefts.length * 0.05)] : 0.1;
        if (!this.unmounted) this.setState((state) => ({ pageMetrics: { ...state.pageMetrics, [pageNumber]: { spacing: lineSpacingOf(lines), right, left } } }));
      });
    }
    return this.state.pageMetrics[pageNumber] || null;
  }

  pageMetricsRequests = {}

  requestAutoTrim = () => {
    if (this.ifAutoTrimRequested) return;
    this.ifAutoTrimRequested = true;
    autoTrimOf(this.props.pdfjs, this.props.pdfDocument).then((autoTrim) => !this.unmounted && this.setState({ autoTrim }));
  }

  // ___manual trim
  startTrimming = () => {
    this.setState({ trimEdit: [...(this.props.manualTrim || this.state.autoTrim || [0.08, 0.92])] });
  }

  saveTrim = () => {
    this.props.onManualTrimSave(this.state.trimEdit.map((x) => Math.round(x * 1000) / 1000));
    this.setState({ trimEdit: null });
  }

  onTrimHandleDown = (side, event) => {
    event.stopPropagation();
    event.preventDefault();
    this.pagesEl.setPointerCapture(event.pointerId);
    this.trimDrag = { side, pointerId: event.pointerId };
  }

  moveTrimHandle = (event) => {
    const rect = this.pageEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const [left, right] = this.state.trimEdit;
    const trimEdit = this.trimDrag.side === 0 ?
      [Math.min(x, right - MIN_TRIMMED_WIDTH), right] :
      [left, Math.max(x, left + MIN_TRIMMED_WIDTH)];
    this.setState({ trimEdit: trimEdit.map((v) => Math.max(0, Math.min(1, v))) });
  }

  // [claude comment] y=0 shows the top of the page; any other y is put 30% down the screen, the line getPosition() reads back
  scrollToY = (y) => {
    if (!this.scrollerEl) return;
    this.scrollerEl.scrollTop = y > 0 ? PAGE_PADDING_TOP + y * this.pageHeight() - this.scrollerEl.clientHeight * 0.3 : 0;
  }

  getPosition = () => {
    const position = this.scrollerEl.scrollTop + this.scrollerEl.clientHeight * 0.3 - PAGE_PADDING_TOP;
    return { page: this.state.page, y: Math.max(0, Math.min(1, position / this.pageHeight())) };
  }

  // ___canvases
  imageKeyOf = (pageNumber) => {
    const trim = this.trimOf(pageNumber);
    return trim ? `${Math.round(this.pageWidth() * pixelRatio())}|${trim[0].toFixed(4)}|${trim[1].toFixed(4)}|${this.props.ifEpub ? this.props.theme : ''}` : null;
  }

  showAndSchedule = () => {
    if (this.state.containerWidth === 0 || this.unmounted) return;
    const page = this.state.page;
    const wanted = this.wantedPages();
    if (this.props.trimMode === 'auto') this.requestAutoTrim();
    // [claude comment] bookmarked pages are drawn ahead of time and kept (as small images), so jumping to a bookmark is instant
    const kept = new Set(this.props.bookmarks.map((b) => b.page));
    const ifNeedsDrawing = (n) => this.imageKeyOf(n) && (!this.pages[n] || this.pages[n].key !== this.imageKeyOf(n)) && (this.renderAttempts[n] || 0) < MAX_RENDER_ATTEMPTS;

    Object.keys(this.pages).map(Number).filter((n) => !wanted.includes(n) && !kept.has(n)).forEach((n) => {
      forgetImage(this.pages[n]);
      delete this.pages[n];
      this.releasePage(n);
    });
    if (this.rendering && !wanted.includes(this.rendering.pageNumber) && (!kept.has(this.rendering.pageNumber) || wanted.some(ifNeedsDrawing))) {
      this.rendering.cancel();
      this.rendering = null;
    }

    const entry = this.pages[page] && this.pages[page].key === this.imageKeyOf(page) ? this.pages[page] : null;
    if (entry && this.pageEl && this.pageEl.dataset.page === String(page)) {
      const holder = this.pageEl.querySelector('.canvas-holder');
      if (holder.firstChild !== entry.img) holder.replaceChildren(entry.img);
      this.pageEl.classList.add('-rendered');
    }
    if (this.pageEl && !entry) {
      this.pageEl.classList.remove('-rendered');
      if (this.pageEl.querySelector('.canvas-holder').firstChild) this.pageEl.querySelector('.canvas-holder').replaceChildren();
    }
    if (this.pageEl) {
      const ifFailed = (this.renderAttempts[page] || 0) >= MAX_RENDER_ATTEMPTS && !entry;
      this.pageEl.classList.toggle('-failed', ifFailed);
      const errorText = ifFailed ? this.renderErrors[page] : '';
      const errorEl = this.pageEl.querySelector('.error-text');
      if (errorEl.textContent !== errorText) errorEl.textContent = errorText;
    }

    if (this.rendering) return;
    const keptByDistance = [...kept].sort((a, b) => Math.abs(a - page) - Math.abs(b - page));
    const next = wanted.find(ifNeedsDrawing) || keptByDistance.find(ifNeedsDrawing);
    if (next) this.renderPage(next, this.layoutOf(next), this.imageKeyOf(next));
  }

  // [claude comment] only the shown (trimmed) part of the page is drawn, at the screen's resolution
  renderPage = async (pageNumber, layout, key) => {
    const job = { pageNumber, startedAt: Date.now(), cancelled: false, cancel: () => { job.cancelled = true; } };
    this.rendering = job;
    let canvas = null;
    try {
      const page = await this.props.pdfDocument.getPage(pageNumber);
      if (job.cancelled) return;
      const base = page.getViewport({ scale: 1 });
      let ratio = pixelRatio();
      if (layout.width * layout.height * ratio * ratio > MAX_CANVAS_PIXELS) {
        ratio = Math.sqrt(MAX_CANVAS_PIXELS / (layout.width * layout.height));
      }
      const viewport = page.getViewport({ scale: layout.sheetWidth * ratio / base.width });
      canvas = document.createElement('canvas');
      canvas.width = Math.round(layout.width * ratio);
      canvas.height = Math.round(layout.height * ratio);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No canvas memory left');

      const task = page.render({ canvasContext: context, viewport, transform: [1, 0, 0, 1, -layout.left * viewport.width, 0], theme: this.props.ifEpub ? READER_THEMES[this.props.theme] : null });
      job.cancel = () => { job.cancelled = true; task.cancel(); };
      await task.promise;
      if (job.cancelled || this.isBlankAndShouldRedraw(pageNumber, canvas)) return;

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.95));
      if (!blob) throw new Error('Could not turn the drawn page into an image');
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.alt = '';
      img.src = url;
      await img.decode();
      if (job.cancelled) {
        URL.revokeObjectURL(url);
        return;
      }
      if (this.pages[pageNumber]) forgetImage(this.pages[pageNumber]);
      this.pages[pageNumber] = { img, url, key };
      delete this.renderAttempts[pageNumber];
      delete this.renderErrors[pageNumber];
      // [claude comment] a page drawn ahead of time gives back its decoded scan right away - toBlob above already read the finished drawing
      if (!this.wantedPages().includes(pageNumber)) page.cleanup();
    } catch (error) {
      if (!job.cancelled && !(error && error.name === 'RenderingCancelledException')) {
        console.error(`Page ${pageNumber}:`, error);
        this.renderAttempts[pageNumber] = (this.renderAttempts[pageNumber] || 0) + 1;
        this.renderErrors[pageNumber] = errorTextOf(error);
      }
    } finally {
      if (canvas) freeCanvas(canvas);
      if (this.rendering === job) this.rendering = null;
      if (!this.unmounted) setTimeout(this.showAndSchedule, 0);
    }
  }

  // [claude comment] a fully white drawing of a page is redrawn - only twice, since a page can really be blank
  isBlankAndShouldRedraw = (pageNumber, canvas) => {
    if ((this.blankRedraws[pageNumber] || 0) >= MAX_BLANK_REDRAWS || !isBlank(canvas)) return false;
    this.blankRedraws[pageNumber] = (this.blankRedraws[pageNumber] || 0) + 1;
    console.warn(`Page ${pageNumber}: came out completely white, drawing it again (${this.blankRedraws[pageNumber]}/${MAX_BLANK_REDRAWS})`);
    return true;
  }

  checkRendering = () => {
    if (this.rendering && Date.now() - this.rendering.startedAt > STUCK_RENDER_MS) {
      console.warn(`Page ${this.rendering.pageNumber}: render took over ${STUCK_RENDER_MS / 1000}s, restarting it`);
      this.rendering.cancel();
      this.rendering = null;
    }
    this.showAndSchedule();
  }

  // [claude comment] a decoded 600dpi scan is ~80MB, so a page that's no longer current or a neighbour gives it back - never right after drawing, the browser may still be painting from it
  releasePage = (pageNumber) => {
    this.props.pdfDocument.getPage(pageNumber).then((page) => {
      const ifNeeded = this.wantedPages().includes(pageNumber) || (this.rendering && this.rendering.pageNumber === pageNumber);
      if (!this.unmounted && !ifNeeded) page.cleanup();
    }).catch(() => {});
  }

  retryPage = () => {
    delete this.renderAttempts[this.state.page];
    this.showAndSchedule();
  }

  copyError = (button) => {
    navigator.clipboard.writeText(this.renderErrors[this.state.page] || '').then(
      () => { button.textContent = 'Copied'; },
      () => { button.textContent = "Couldn't copy, please screenshot the error"; }
    );
  }

  onPagesClick = (event) => {
    if (event.target.closest('[data-retry-page]')) {
      this.retryPage();
    } else if (event.target.closest('[data-copy-error]')) {
      this.copyError(event.target.closest('[data-copy-error]'));
    }
  }

  registerPage = (pageNumber, el) => {
    if (el) this.pageEl = el;
  }

  textLinesOf = (pageNumber) =>
    textLinesOf(this.props.pdfjs, this.props.pdfDocument, pageNumber)

  // ___pointer handling
  // [claude comment] the stylus (or a mouse) always marks, fingers always scroll and pinch natively - the stylus's own touches are cancelled so it never scrolls
  onTouchStart = (event) => {
    const ifStylus = Array.from(event.changedTouches).some((touch) => touch.touchType === 'stylus');
    if (ifStylus || this.penDownId !== undefined) event.preventDefault();
  }

  // ___swiping between pages
  // [claude comment] a one-finger sideways drag moves the page with the finger, the neighbouring page showing beside it; letting go far or fast enough turns the page, otherwise it springs back
  // [claude comment] the point a swipe follows: the finger, or with "Draw with finger" on, the middle between two fingers
  swipePointOf = (touches) => (this.props.ifFingerDrawing ?
    [(touches[0].clientX + touches[1].clientX) / 2, (touches[0].clientY + touches[1].clientY) / 2] :
    [touches[0].clientX, touches[0].clientY])

  onSwipeStart = (event) => {
    const fingersNeeded = this.props.ifFingerDrawing ? 2 : 1;
    const ifStylus = Array.from(event.touches).some((touch) => touch.touchType === 'stylus') || this.penDownId !== undefined || (!this.props.ifFingerDrawing && !!this.stroke);
    const ifOnHandle = event.target.closest && event.target.closest('.region-handle, .trim-handle, .glide-zone, .read-bar');
    if (this.swipe && this.swipe.axis === 'x') this.springBack();
    if (!ifStylus && !(ifOnHandle && fingersNeeded === 1) && !this.state.trimEdit && event.touches.length === fingersNeeded) {
      const [x, y] = this.swipePointOf(event.touches);
      this.swipe = { x, y, lastY: y, dx: 0, axis: null, samples: [[Date.now(), x]] };
    } else {
      this.swipe = null;
    }
  }

  onSwipeMove = (event) => {
    // [claude comment] a mark started by holding a finger still - the page mustn't scroll under it
    if (this.stroke && this.stroke.ifLongPress) {
      event.preventDefault();
      return;
    }
    const swipe = this.swipe;
    if (!swipe) return;
    const fingersNeeded = this.props.ifFingerDrawing ? 2 : 1;
    if (event.touches.length !== fingersNeeded) {
      if (swipe.axis === 'x') this.springBack();
      this.swipe = null;
      return;
    }
    const [x, y] = this.swipePointOf(event.touches);
    const dx = x - swipe.x;
    const dy = y - swipe.y;
    if (!swipe.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
        if (this.props.ifFingerDrawing) event.preventDefault();
        return;
      }
      const ifZoomed = window.visualViewport && window.visualViewport.scale > 1.05;
      const ifWiderThanScreen = this.scrollerEl.scrollWidth > this.scrollerEl.clientWidth + 1;
      swipe.axis = Math.abs(dx) > Math.abs(dy) * 1.2 && !ifZoomed && !ifWiderThanScreen ? 'x' : 'y';
      if (swipe.axis === 'x') this.showPeeks();
    }
    // [claude comment] with "Draw with finger" on, the browser doesn't scroll the page, so two fingers moving up or down scroll it here
    if (swipe.axis === 'y') {
      if (this.props.ifFingerDrawing) {
        event.preventDefault();
        this.scrollerEl.scrollTop -= y - swipe.lastY;
        swipe.lastY = y;
      }
      return;
    }
    event.preventDefault();
    const ifNoNeighbour = !this.neighbourOf(this.state.page, dx < 0 ? 1 : -1);
    swipe.dx = ifNoNeighbour ? dx * 0.25 : dx;
    swipe.samples = [...swipe.samples.slice(-4), [Date.now(), x]];
    this.pagesEl.style.transition = 'none';
    this.pagesEl.style.transform = `translateX(${swipe.dx}px)`;
  }

  onSwipeEnd = (event) => {
    if (this.swipe && this.props.ifFingerDrawing && event.touches.length >= 2) return;
    const swipe = this.swipe;
    this.swipe = null;
    if (!swipe || swipe.axis !== 'x') return;
    const [[t0, x0]] = swipe.samples;
    const [t1, x1] = swipe.samples[swipe.samples.length - 1];
    const velocity = (x1 - x0) / Math.max(1, t1 - t0);
    const direction = swipe.dx < 0 ? 1 : -1;
    const target = this.neighbourOf(this.state.page, direction);
    const ifFarEnough = Math.abs(swipe.dx) > this.pageWidth() * 0.25 || (Math.abs(swipe.dx) > 30 && Math.abs(velocity) > 0.4 && Math.sign(velocity) === -direction);
    if (ifFarEnough && target) {
      this.pagesEl.style.transition = `transform ${SWIPE_TURN_MS}ms ease-out`;
      this.pagesEl.style.transform = `translateX(${-direction * (this.pageWidth() + PEEK_GAP)}px)`;
      clearTimeout(this.swipeTimeout);
      this.swipeTimeout = setTimeout(() => {
        flushSync(() => this.goToPage(target));
        this.clearSwipe();
      }, SWIPE_TURN_MS);
    } else {
      this.springBack();
    }
  }

  springBack = () => {
    this.pagesEl.style.transition = `transform ${SWIPE_TURN_MS}ms ease-out`;
    this.pagesEl.style.transform = 'translateX(0px)';
    clearTimeout(this.swipeTimeout);
    this.swipeTimeout = setTimeout(this.clearSwipe, SWIPE_TURN_MS);
  }

  clearSwipe = () => {
    if (!this.pagesEl) return;
    this.pagesEl.style.transition = '';
    this.pagesEl.style.transform = '';
    this.pagesEl.querySelectorAll('.page-peek').forEach((el) => el.remove());
  }

  // [claude comment] the neighbouring pages beside the current one, from the drawn-ahead images, their tops level with the top of the screen
  showPeeks = () => {
    if (!this.pageEl) return;
    this.pagesEl.querySelectorAll('.page-peek').forEach((el) => el.remove());
    const top = Math.max(this.pageEl.offsetTop, this.scrollerEl.scrollTop + PAGE_PADDING_TOP);
    [this.neighbourOf(this.state.page, -1), this.neighbourOf(this.state.page, 1)].forEach((n) => {
      if (!n) return;
      const layout = this.layoutOf(n);
      const peek = document.createElement('div');
      peek.className = 'page-peek';
      peek.style.top = `${top}px`;
      peek.style.width = `${layout.width}px`;
      peek.style.height = `${layout.height}px`;
      peek.style.left = n < this.state.page ?
        `${this.pageEl.offsetLeft - layout.width - PEEK_GAP}px` :
        `${this.pageEl.offsetLeft + this.pageEl.offsetWidth + PEEK_GAP}px`;
      const entry = this.pages[n] && this.pages[n].key === this.imageKeyOf(n) ? this.pages[n] : null;
      if (entry) {
        const img = document.createElement('img');
        img.src = entry.url;
        img.alt = '';
        peek.appendChild(img);
      } else {
        peek.textContent = `p. ${n}`;
      }
      this.pagesEl.appendChild(peek);
    });
  }

  // [claude comment] a finger held still starts a mark (beginStroke) - moving first, lifting, or a second finger (pinching) cancels the wait
  waitForLongPress = (event) => {
    this.cancelLongPress();
    if (this.state.trimEdit || !event.target.closest('[data-page]')) return;
    const press = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, target: event.target };
    press.timer = setTimeout(() => {
      if (this.longPress !== press) return;
      this.longPress = null;
      if (this.swipe && this.swipe.axis) return;
      this.swipe = null;
      this.beginStroke({ ...press, pointerType: 'touch', button: 0, preventDefault: () => {} }, false);
      if (this.stroke) {
        this.stroke.ifLongPress = true;
        if (navigator.vibrate) navigator.vibrate(12);
        if (this.props.onLongPressDrawing) this.props.onLongPressDrawing(true);
        this.markPressedWord(this.stroke);
      }
    }, LONG_PRESS_MS);
    this.longPress = press;
  }

  // [claude comment] a mark started by holding a finger still first covers the whole word under the finger - lifting without moving keeps that word marked, moving draws as usual from there
  markPressedWord = (stroke) => {
    if (!stroke.pathEl) return;
    // [claude comment] holding still on a word that's already marked opens that mark's menu when lifted (as a tap does), rather than marking it twice
    if (document.elementsFromPoint(...stroke.startClient).some((el) => el.getAttribute && el.getAttribute('data-highlight-id'))) return;
    this.textLinesOf(stroke.pageNumber).then((lines) => {
      if (this.stroke !== stroke || stroke.ifMovedFromWord) return;
      const [x, y] = stroke.points[0];
      const word = wordAt(lines, x / stroke.rect.width, y / stroke.rect.height);
      if (!word) return;
      stroke.word = word;
      const { width, height } = stroke.rect;
      stroke.pathEl.setAttribute('stroke-width', String(word.height * 1.35 * height));
      stroke.pathEl.setAttribute('d', `M${(word.x0 * width).toFixed(1)} ${(word.yCenter * height).toFixed(1)} L${(word.x1 * width).toFixed(1)} ${(word.yCenter * height).toFixed(1)}`);
    });
  }

  cancelLongPress = () => {
    if (this.longPress) clearTimeout(this.longPress.timer);
    this.longPress = null;
  }

  onPointerDown = (event) => {
    if (event.pointerType === 'pen') this.penDownId = event.pointerId;
    // [claude comment] a finger only scrolls, except in the margin right of the text, where it glides a read bar like the stylus does
    const ifFingerInMargin = event.pointerType === 'touch' && !!event.target.closest('.glide-zone, .read-bar');
    if (event.pointerType === 'touch' && this.longPress) {
      this.cancelLongPress();
      return;
    }
    // [claude comment] a second finger turns a finger stroke into two-finger scrolling
    if (event.pointerType === 'touch' && this.stroke) {
      this.finishStroke(true);
      return;
    }
    if (event.pointerType === 'touch' && !ifFingerInMargin && !this.props.ifFingerDrawing) {
      this.waitForLongPress(event);
      return;
    }
    this.beginStroke(event, ifFingerInMargin);
  }

  beginStroke = (event, ifFingerInMargin) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    if (this.state.trimEdit) return;
    const pageEl = event.target.closest('[data-page]');
    if (!pageEl) return;
    const pageNumber = parseInt(pageEl.dataset.page, 10);
    const rect = pageEl.querySelector('.sheet').getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    event.preventDefault();
    this.pagesEl.setPointerCapture(event.pointerId);

    if (this.props.color === ERASER_COLOR && !ifFingerInMargin) {
      this.stroke = { pointerId: event.pointerId, pageNumber, rect, points: [[x, y]], erasedIds: new Set() };
      this.eraseAt(event.clientX, event.clientY, this.stroke.erasedIds);
      return;
    }
    this.textLinesOf(pageNumber);
    const visibleRight = this.layoutOf(pageNumber).right;
    if (this.props.ifReadBarsShown && x > visibleRight * rect.width - STRIP_WIDTH) {
      const barEl = document.createElement('div');
      barEl.className = 'read-bar -live';
      barEl.style.left = zoneLeftOf(visibleRight);
      barEl.style.width = `${STRIP_WIDTH}px`;
      barEl.style.top = `${y}px`;
      barEl.style.height = '0px';
      pageEl.querySelector('.sheet').appendChild(barEl);
      this.stroke = { pointerId: event.pointerId, pageNumber, rect, points: [[x, y]], barEl, startClient: [event.clientX, event.clientY] };
      return;
    }
    const liveLayer = pageEl.querySelector('.live-layer');
    const pathEl = document.createElementNS(SVG_NS, 'path');
    pathEl.setAttribute('stroke', this.props.color);
    pathEl.setAttribute('stroke-width', String(DEFAULT_MARKER_WIDTH * rect.height));
    liveLayer.appendChild(pathEl);
    this.stroke = { pointerId: event.pointerId, pageNumber, rect, points: [[x, y]], pathEl, startClient: [event.clientX, event.clientY] };
  }

  // [claude comment] a second tap in the read-bar margin of the same page right after the first - the double tap that marks the whole page read
  ifSecondBarTap = (stroke) => {
    const first = this.barTap;
    const ifSecond = !!first && first.pageNumber === stroke.pageNumber && Date.now() - first.time < DOUBLE_TAP_MS;
    if (ifSecond) {
      clearTimeout(first.timer);
      this.barTap = null;
    }
    return ifSecond;
  }

  // [claude comment] a single tap in the margin (on a read bar it opens the bar's menu) waits to see whether a second one follows
  awaitSecondBarTap = (stroke) => {
    const tap = { pageNumber: stroke.pageNumber, time: Date.now(), client: stroke.startClient };
    tap.timer = setTimeout(() => {
      if (this.barTap !== tap) return;
      this.barTap = null;
      this.tapAt(...tap.client);
    }, DOUBLE_TAP_MS);
    this.barTap = tap;
  }

  onPointerMove = (event) => {
    if (this.longPress && event.pointerId === this.longPress.pointerId && Math.hypot(event.clientX - this.longPress.clientX, event.clientY - this.longPress.clientY) > LONG_PRESS_SLOP) {
      this.cancelLongPress();
    }
    if (this.regionDrag && event.pointerId === this.regionDrag.pointerId) {
      this.moveRegionHandle(event);
      return;
    }
    if (this.trimDrag && event.pointerId === this.trimDrag.pointerId) {
      this.moveTrimHandle(event);
      return;
    }
    if (this.stroke && event.pointerId === this.stroke.pointerId) {
      if (this.stroke.ifLongPress && !this.stroke.ifMovedFromWord) {
        if (Math.hypot(event.clientX - this.stroke.startClient[0], event.clientY - this.stroke.startClient[1]) <= LONG_PRESS_SLOP) return;
        this.stroke.ifMovedFromWord = true;
        this.stroke.word = null;
        if (this.stroke.pathEl) this.stroke.pathEl.setAttribute('stroke-width', String(DEFAULT_MARKER_WIDTH * this.stroke.rect.height));
      }
      const events = event.getCoalescedEvents ? event.getCoalescedEvents() : [event];
      const { rect } = this.stroke;
      if (this.stroke.erasedIds) {
        (events.length ? events : [event]).forEach((e) => this.eraseAt(e.clientX, e.clientY, this.stroke.erasedIds));
        return;
      }
      (events.length ? events : [event]).forEach((e) => this.stroke.points.push([e.clientX - rect.left, e.clientY - rect.top]));
      if (this.stroke.barEl) {
        const ys = this.stroke.points.map((p) => p[1]);
        this.stroke.barEl.style.top = `${Math.min(...ys)}px`;
        this.stroke.barEl.style.height = `${Math.max(...ys) - Math.min(...ys)}px`;
        return;
      }
      this.stroke.pathEl.setAttribute('d', this.stroke.points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '));
    }
  }

  onPointerUp = (event) => {
    // [claude comment] a finger lifted before the hold started a mark, without having moved, is a tap - on a mark it opens that mark's menu
    if (this.longPress && event.pointerId === this.longPress.pointerId) {
      this.cancelLongPress();
      if (event.type === 'pointerup') this.tapAt(event.clientX, event.clientY);
    }
    if (event.pointerId === this.penDownId) this.penDownId = undefined;
    if (this.trimDrag && event.pointerId === this.trimDrag.pointerId) this.trimDrag = null;
    if (this.regionDrag && event.pointerId === this.regionDrag.pointerId) this.finishRegionDrag();

    if (this.stroke && event.pointerId === this.stroke.pointerId) {
      this.finishStroke(event.type === 'pointercancel' && !this.stroke.barEl);
    }
  }

  finishStroke = async (ifCancelled) => {
    const stroke = this.stroke;
    this.stroke = null;
    if (stroke.ifLongPress && this.props.onLongPressDrawing) this.props.onLongPressDrawing(false);
    if (stroke.erasedIds) return;
    const liveEl = stroke.barEl ? stroke.barEl : stroke.pathEl;
    if (ifCancelled) {
      liveEl.remove();
      return;
    }
    if (stroke.word) {
      const word = stroke.word;
      this.props.onCreateHighlight({
        page: stroke.pageNumber, color: this.props.color, width: word.height * 1.35,
        points: [[word.x0, word.yCenter], [word.x1, word.yCenter]],
        bookmarkId: this.bookmarkIdOfBand(stroke.pageNumber, word.yCenter - word.height * 0.7, word.yCenter + word.height * 0.7)
      });
      requestAnimationFrame(() => liveEl.remove());
      return;
    }
    // [claude comment] a tap (no real movement) with the marker removes the highlight under it, there's no separate eraser
    const [x0, y0] = stroke.points[0];
    const ifTap = stroke.points.every(([x, y]) => Math.hypot(x - x0, y - y0) < 6);
    if (ifTap && stroke.barEl && this.ifSecondBarTap(stroke)) {
      stroke.ifWholePage = true;
    } else if (ifTap) {
      liveEl.remove();
      if (stroke.barEl) {
        this.awaitSecondBarTap(stroke);
      } else {
        this.tapAt(...stroke.startClient);
      }
      return;
    }
    const textLines = await this.textLinesOf(stroke.pageNumber);
    if (stroke.barEl) {
      const ys = stroke.ifWholePage ? [0, 1] : stroke.points.map((p) => p[1] / stroke.rect.height);
      const metrics = this.pageMetricsOf(stroke.pageNumber);
      const readMarks = this.props.highlights.filter((h) => h.page === stroke.pageNumber && h.color === READ_MARK_COLOR);
      const mark = toReadMark(Math.min(...ys), Math.max(...ys), textLines, metrics ? metrics.spacing : 0.022, readMarks);
      mark.mergedIds.forEach((id) => this.props.onDeleteHighlight(id));
      this.props.onCreateHighlight({ page: stroke.pageNumber, color: READ_MARK_COLOR, width: 0, points: [[0, mark.top], [0, mark.bottom]] });
      requestAnimationFrame(() => liveEl.remove());
      return;
    }
    pointsToHighlight(stroke.points, stroke.rect.width, stroke.rect.height, textLines, DEFAULT_MARKER_WIDTH).forEach((shape) => {
      // [claude comment] a stroke drawn within a bookmark's band becomes part of that bookmark
      const ys = shape.points.map((p) => p[1]);
      this.props.onCreateHighlight({ page: stroke.pageNumber, color: this.props.color, ...shape, bookmarkId: this.bookmarkIdOfBand(stroke.pageNumber, Math.min(...ys) - shape.width / 2, Math.max(...ys) + shape.width / 2) });
    });
    // [claude comment] removed on the next frame so the stored highlight is already painted - no flicker
    requestAnimationFrame(() => stroke.pathEl.remove());
  }

  bookmarkIdOfBand = (pageNumber, top, bottom) => {
    const bookmark = this.props.bookmarks.find((b) => {
      if (b.page !== pageNumber) return false;
      const region = this.regionOf(b);
      return top < region.bottom && bottom > region.top;
    });
    return bookmark ? bookmark.id : null;
  }

  eraseAt = (clientX, clientY, erasedIds) => {
    const offsets = [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]];
    offsets.forEach(([dx, dy]) => {
      document.elementsFromPoint(clientX + dx, clientY + dy).forEach((el) => {
        const id = el.getAttribute && el.getAttribute('data-highlight-id');
        if (id && !erasedIds.has(id)) {
          erasedIds.add(id);
          this.props.onDeleteHighlight(id);
        }
      });
    });
  }

  tapAt = (clientX, clientY) => {
    const offsets = [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6]];
    for (const [dx, dy] of offsets) {
      const hit = document.elementsFromPoint(clientX + dx, clientY + dy).find((el) => el.getAttribute && el.getAttribute('data-highlight-id'));
      if (hit) {
        this.props.onHighlightTap(hit.getAttribute('data-highlight-id'), clientX, clientY);
        return;
      }
    }
  }

  setPagesEl = (el) => {
    if (this.pagesEl) this.pagesEl.removeEventListener('touchstart', this.onTouchStart);
    this.pagesEl = el;
    if (el) el.addEventListener('touchstart', this.onTouchStart, { passive: false });
  }

  setScrollerEl = (el) => {
    if (this.scrollerEl) {
      this.scrollerEl.removeEventListener('touchstart', this.onSwipeStart);
      this.scrollerEl.removeEventListener('touchmove', this.onSwipeMove);
      this.scrollerEl.removeEventListener('touchend', this.onSwipeEnd);
      this.scrollerEl.removeEventListener('touchcancel', this.onSwipeEnd);
    }
    this.scrollerEl = el;
    if (el) {
      el.addEventListener('touchstart', this.onSwipeStart, { passive: true });
      el.addEventListener('touchmove', this.onSwipeMove, { passive: false });
      el.addEventListener('touchend', this.onSwipeEnd);
      el.addEventListener('touchcancel', this.onSwipeEnd);
    }
  }

  // [claude comment] a pdf page is a picture, so a theme recolours it with a filter: white becomes the theme's page colour and black its text colour, every shade in between in proportion
  renderThemeFilter = (theme) => {
    const channels = (rgb) => rgb.match(/\d+/g).map((n) => Number(n) / 255);
    const background = channels(theme.background);
    const color = channels(theme.color);
    return <svg className="theme-filter" width="0" height="0" aria-hidden="true">
      <filter id={`reader-theme-${this.props.theme}`} colorInterpolationFilters="sRGB">
        <feComponentTransfer>
          {['R', 'G', 'B'].map((channel, i) => {
            const Func = `feFunc${channel}`;
            return <Func key={channel} type="linear" slope={background[i] - color[i]} intercept={color[i]}/>;
          })}
        </feComponentTransfer>
      </filter>
    </svg>;
  }

  render = () => {
    const page = this.state.page;
    const highlights = this.props.highlights.filter((h) => h.page === page);
    const bookmarks = this.props.bookmarks.filter((b) => b.page === page).map((b) => ({ ...b, ...this.regionOf(b), color: this.colorOf(b) }));
    const focusedBookmarkId = this.props.focus ? this.props.focus.bookmarkId : null;
    const layout = this.layoutOf(page);
    const width = layout.width;

    const theme = READER_THEMES[this.props.theme] || READER_THEMES.paper;
    return <div className={`${css.viewer} -theme-${this.props.theme} ${this.props.ifEpub ? '-epub' : '-pdf'}`} style={{ '--page-background': theme.background, '--page-ink': theme.color, '--theme-filter': `url(#reader-theme-${this.props.theme})` }}>
      {this.renderThemeFilter(theme)}
      <div className="scroller" ref={this.setScrollerEl}>
        <div
          className={`pages ${this.props.ifFingerDrawing ? '-finger-drawing' : ''}`}
          ref={this.setPagesEl}
          style={{ width }}
          onPointerDown={this.onPointerDown}
          onPointerMove={this.onPointerMove}
          onPointerUp={this.onPointerUp}
          onPointerCancel={this.onPointerUp}
          onClick={this.onPagesClick}
          onContextMenu={(event) => event.preventDefault()}
        >
          {
            this.state.containerWidth > 0 &&
            <PdfPage
              key={page}
              pageNumber={page}
              width={width}
              height={layout.height}
              sheetWidth={layout.sheetWidth}
              sheetLeft={-layout.left * layout.sheetWidth}
              trimEdit={this.state.trimEdit}
              textRight={this.pageMetricsOf(page) ? this.pageMetricsOf(page).right : 0.9}
              visibleRight={layout.right}
              ifReadBarsShown={this.props.ifReadBarsShown}
              textLeft={this.pageMetricsOf(page) ? this.pageMetricsOf(page).left : 0.1}
              searchRects={this.props.searchMark && this.props.searchMark.page === page ? this.props.searchMark.rects : null}
              searchKey={this.props.searchMark ? this.props.searchMark.key : null}
              onTrimHandleDown={this.onTrimHandleDown}
              highlights={highlights}
              bookmarks={bookmarks}
              focusedBookmarkId={focusedBookmarkId}
              selectedBookmark={this.props.selectedBookmark}
              registerPage={this.registerPage}
              onBookmarkClick={this.props.onBookmarkClick}
              onBookmarkMenuClick={this.props.onBookmarkMenuClick}
              onRegionHandleDown={this.onRegionHandleDown}
            />
          }
        </div>
      </div>
      {
        this.state.trimEdit &&
        <div className="trim-bar" role="toolbar" aria-label="Trim margins">
          <span className="what">Drag the edges · applies to every page</span>
          <button type="button" onClick={() => this.setState({ trimEdit: null })}>Cancel</button>
          <button type="button" className="-primary" onClick={this.saveTrim}>Save</button>
        </div>
      }
    </div>
  }
}

// [claude comment] browsers keep a removed canvas's pixels until garbage collection - shrinking frees them immediately
const isBlank = (canvas) => {
  if (!canvas.width || !canvas.height) return true;
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < 200 || data[i + 1] < 200 || data[i + 2] < 200) return false;
  }
  return true;
};

const errorTextOf = (error) => {
  const stack = error && error.stack ? String(error.stack) : '';
  const message = stack.startsWith(String(error)) ? stack : [String(error), stack].filter(Boolean).join('\n');
  return `${message}\n\n${navigator.userAgent}`;
};

const pixelRatio = () => Math.min(window.devicePixelRatio || 1, 2);

const forgetImage = (entry) => {
  URL.revokeObjectURL(entry.url);
  entry.img.removeAttribute('src');
};

const freeCanvas = (canvas) => {
  canvas.width = 0;
  canvas.height = 0;
};

export { shownNeighbourOf };
export default PdfViewer;
