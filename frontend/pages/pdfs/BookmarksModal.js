import offlineApi from '~/services/offline/offlineApi';
import readerCache from '~/services/offline/readerCache';
import { loadPdf } from '~/services/pdf/loadPdf';
import { DEFAULT_TEXT_SIZE, epubDimsFor, ifNeedsAnchors, anchorOldMarks, indexOf, marksInLayout } from '~/services/epub/epubMarks';
import PdfPlaces, { forgetSnapshots } from '~/components/PdfPlaces';
import OpenModal from '~/components/OpenModal';

import css from './BookmarksModal.scss';

// [claude comment] a book's bookmarks opened from the library - loads the pdf (usually from the browser's cache) to draw the snapshots
class BookmarksModal extends React.Component {
  static propTypes = {
    pdfId: PropTypes.number.isRequired,
    title: PropTypes.string.isRequired,
    onOpenInBook: PropTypes.func.isRequired,
    onBookmarkRemoved: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired
  }

  state = {
    status: 'loading',
    error: null,
    pdfjs: null,
    pdfDocument: null,
    highlights: [],
    bookmarks: []
  }

  componentDidMount = () => {
    this.load();
  }

  componentWillUnmount = () => {
    this.unmounted = true;
    if (this.state.pdfDocument) forgetSnapshots(this.state.pdfDocument);
    if (this.loadingTask) this.loadingTask.destroy();
  }

  load = async () => {
    try {
      let { pdf, highlights, bookmarks } = await readerCache.getPdf(this.props.pdfId);
      // [claude comment] an epub is laid out as the reader on this screen would, so the layout measured there is reused
      const textSize = (() => { try { return JSON.parse(localStorage.getItem('pdfs.epubTextSize')) || DEFAULT_TEXT_SIZE; } catch { return DEFAULT_TEXT_SIZE; } })();
      const loaded = await loadPdf(pdf, null, epubDimsFor(window.innerWidth, window.innerHeight - 80, textSize).dims);
      const { pdfjs, pdfDocument, loadingTask } = loaded;
      this.loadingTask = loadingTask;
      if (this.unmounted) { loadingTask.destroy(); return; }
      if (loaded.epub) {
        if (ifNeedsAnchors(pdf, highlights, bookmarks)) ({ highlights, bookmarks } = await anchorOldMarks(loaded.epub.book, pdf, highlights, bookmarks));
        ({ highlights, bookmarks } = marksInLayout(indexOf(loaded.epub), { highlights, bookmarks }));
      }
      if (this.unmounted) return;
      this.setState({ status: 'success', pdfjs, pdfDocument, highlights, bookmarks });
    } catch (error) {
      if (!this.unmounted) this.setState({ status: 'failure', error: typeof error === 'string' ? error : (error.message || "Couldn't open this book") });
    }
  }

  removeBookmark = (bookmarkId) => {
    this.setState((state) => ({ bookmarks: state.bookmarks.filter((b) => b.id !== bookmarkId) }));
    offlineApi.PdfApi.removeBookmark(false, { bookmarkId }, { pdfId: this.props.pdfId })
      .then(this.props.onBookmarkRemoved)
      .catch(() => this.setState({ error: "Couldn't remove that bookmark - check your connection." }));
  }

  render = () => {
    if (this.state.status === 'success') {
      return <PdfPlaces
        pdfjs={this.state.pdfjs}
        pdfDocument={this.state.pdfDocument}
        highlights={this.state.highlights}
        bookmarks={this.state.bookmarks}
        title={this.props.title}
        ifAlwaysBig
        onSelect={(place) => this.props.onOpenInBook({ page: place.page, y: place.top, bookmarkId: place.bookmarks[0].id })}
        onRemoveBookmark={this.removeBookmark}
        onClose={this.props.onClose}
      />;
    } else {
      return <OpenModal onClose={this.props.onClose}>
        <section className={`standard-modal standard-modal--sm ${css.loading}`} aria-label={`Bookmarks of ${this.props.title}`}>
          <div className="standard-modal__header">
            <h2 className="standard-modal__title">{this.props.title}</h2>
          </div>
          <div className="standard-modal__main">
            <p>{this.state.status === 'failure' ? this.state.error : 'Opening the book…'}</p>
          </div>
        </section>
      </OpenModal>;
    }
  }
}

export default BookmarksModal;
