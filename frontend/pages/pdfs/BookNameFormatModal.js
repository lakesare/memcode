import api from '~/api';
import OpenModal from '~/components/OpenModal';

import css from './BookNameFormatModal.scss';

const FORMATS = [
  { name: 'Title (Author)',       value: 'Title (Author)' },
  { name: 'Title (Author, Year)', value: 'Title (Author, Year)' }
];

const BOOKS_PER_BATCH = 4;
const BATCHES_AT_ONCE = 3;
const BOOKS_READ_AT_ONCE = 4;

// [claude comment] the format the user's books are named in (new uploads and links get it automatically), and renaming the books whose titles aren't in it: the server reads what each book says about itself (once per book), names them, then searches the web for the ones it still can't tell
class BookNameFormatModal extends React.Component {
  static propTypes = {
    pdfs: PropTypes.array.isRequired,
    onRename: PropTypes.func.isRequired,
    onMarkNamed: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired
  }

  state = {
    format: FORMATS[0].value,
    savedFormat: null,
    customFormat: '',
    ifCustom: false,
    status: 'loading',
    progress: null,
    error: null,
    suggestions: []
  }

  componentDidMount = () => {
    api.get.PdfApi.getBookNameFormat(false, {})
      .then(({ format }) => {
        if (this.unmounted) return;
        const ifPreset = FORMATS.some((f) => f.value === format);
        this.setState({ status: 'choosing', savedFormat: format, format: ifPreset ? format : FORMATS[0].value, ifCustom: !ifPreset, customFormat: ifPreset ? '' : format });
      })
      .catch(() => !this.unmounted && this.setState({ status: 'choosing', error: "Couldn't load your format - check your connection." }));
  }

  componentWillUnmount = () => {
    this.unmounted = true;
  }

  formatOf = () => (this.state.ifCustom ? this.state.customFormat.trim() : this.state.format)

  saveFormat = (format) => {
    if (!format || format === this.state.savedFormat) return;
    this.setState({ savedFormat: format, error: null });
    api.post.PdfApi.setBookNameFormat(false, { format }).catch(() => !this.unmounted && this.setState({ error: "Couldn't save the format - check your connection." }));
  }

  chooseFormat = (format) => {
    this.setState({ format, ifCustom: false });
  }

  // [claude comment] runs makeRequest on batches of pdfIds, a few at a time, counting finished books into progress
  inBatches = async (pdfIds, makeRequest, step) => {
    const batches = [];
    for (let i = 0; i < pdfIds.length; i += BOOKS_PER_BATCH) batches.push(pdfIds.slice(i, i + BOOKS_PER_BATCH));
    let done = 0;
    const results = [];
    this.setState({ progress: { ...step, done, total: pdfIds.length } });
    for (let i = 0; i < batches.length; i += BATCHES_AT_ONCE) {
      await Promise.all(batches.slice(i, i + BATCHES_AT_ONCE).map(async (batch) => {
        results.push(...(await makeRequest(batch)).books);
        done += batch.length;
        if (!this.unmounted) this.setState({ progress: { ...step, done, total: pdfIds.length } });
      }));
    }
    return results;
  }

  // [claude comment] asks again for every book; renaming also saves the format
  suggest = async () => {
    const format = this.formatOf();
    if (!format) return;
    this.saveFormat(format);
    const books = this.props.pdfs;
    const pdfIds = books.map((pdf) => pdf.id);
    this.setState({ status: 'thinking', progress: { step: 1, label: 'Reading the books', done: 0, total: pdfIds.length }, error: null });
    try {
      // [claude comment] one book per request, several at a time, so the count goes up book by book
      let nOfRead = 0;
      const queue = [...pdfIds];
      await Promise.all(Array.from({ length: BOOKS_READ_AT_ONCE }, async () => {
        while (queue.length > 0 && !this.unmounted) {
          await api.post.PdfApi.collectBookClues(false, { pdfIds: [queue.shift()] });
          nOfRead += 1;
          if (!this.unmounted) this.setState({ progress: { step: 1, label: 'Reading the books', done: nOfRead, total: pdfIds.length } });
        }
      }));
      if (this.unmounted) return;
      const first = await this.inBatches(pdfIds, (batch) => api.post.PdfApi.suggestBookTitles(false, { format, pdfIds: batch }), { step: 2, label: 'Thinking about the new titles' });
      if (this.unmounted) return;
      // [claude comment] searched: books the model can't tell, and books missing a part of the format, like the year
      const unsureIds = first.filter((b) => !b.ifSure || !b.ifComplete).map((b) => b.id);
      const searched = await this.inBatches(unsureIds, (batch) => api.post.PdfApi.suggestBookTitles(false, { format, pdfIds: batch, ifSearching: true }), { step: 3, label: 'Searching the web for unclear books' });
      if (this.unmounted) return;
      const suggestions = books.map((pdf) => {
        const suggestion = searched.find((b) => b.id === pdf.id) || first.find((b) => b.id === pdf.id);
        // [claude comment] a suggestion that only changes capitalisation isn't offered
        const title = suggestion && suggestion.title.toLowerCase() !== pdf.title.toLowerCase() ? suggestion.title : pdf.title;
        return { pdfId: pdf.id, oldTitle: pdf.title, title, ifSure: suggestion ? suggestion.ifSure : false, ifChecked: title !== pdf.title };
      });
      this.setState({ status: 'reviewing', suggestions });
    } catch (error) {
      if (!this.unmounted) this.setState({ status: 'choosing', error: typeof error === 'string' ? error : "Couldn't get suggestions - try again." });
    }
  }

  updateSuggestion = (pdfId, change) => {
    this.setState((state) => ({ suggestions: state.suggestions.map((s) => (s.pdfId === pdfId ? { ...s, ...change } : s)) }));
  }

  // [claude comment] renamed books, and books already right in this format, count as named in it; the rest stay offered next time
  apply = () => {
    const format = this.state.savedFormat;
    this.state.suggestions.forEach((s) => {
      if (s.ifChecked && s.title.trim() && s.title.trim() !== s.oldTitle) {
        this.props.onRename(s.pdfId, s.title.trim(), format);
      } else if (s.ifSure && s.title === s.oldTitle) {
        this.props.onMarkNamed(s.pdfId, format);
      }
    });
    this.props.onClose();
  }

  renderProgress = () => {
    const { step, label, done, total } = this.state.progress;
    return <div className="thinking">
      <div className="step">Step {step} of 3</div>
      <div className="label">
        <span>{label}</span>
        <span className="count">{done} of {total} {total === 1 ? 'book' : 'books'}</span>
      </div>
      <div className="bar"><div style={{ width: `${total ? 100 * done / total : 0}%` }}/></div>
    </div>;
  }

  renderChoosing = () => {
    const format = this.formatOf();
    const ifSaved = format === this.state.savedFormat;
    return <>
      <h4 className="section-title">Formats</h4>
      <div className="formats" role="radiogroup" aria-label="Book name format">
        {FORMATS.map((f) =>
          <button
            type="button"
            role="radio"
            key={f.value}
            aria-checked={!this.state.ifCustom && this.state.format === f.value}
            className={!this.state.ifCustom && this.state.format === f.value ? '-active' : ''}
            onClick={() => this.chooseFormat(f.value)}
          >{f.name}</button>
        )}
        <button
          type="button"
          role="radio"
          aria-checked={this.state.ifCustom}
          className={this.state.ifCustom ? '-active' : ''}
          onClick={() => this.setState({ ifCustom: true })}
        >Your own…</button>
      </div>
      {
        this.state.ifCustom &&
        <>
          <input
            autoComplete="off"
            id="book-name-format"
            className="custom-format"
            placeholder="e.g. Author - Title (Year)"
            value={this.state.customFormat}
            onChange={(event) => this.setState({ customFormat: event.target.value })}
            aria-label="Your own format"
            autoFocus
          />
          <p className="format-hint">Use the words Title, Author and Year.<br/>E.g. "Author - Title (Year)" gives "Jane Austen - Pride and Prejudice (1813)", or "Jane Austen - Pride and Prejudice" when the year can't be found.</p>
        </>
      }
      {this.state.error && <p className="error">{this.state.error}</p>}
      <footer>
        <button type="button" className="rename-all" onClick={this.suggest} disabled={!format}>Rename all books (automatically)</button>
        <button type="button" className="secondary" onClick={this.props.onClose}>Close</button>
        <button type="button" className="primary" onClick={() => this.saveFormat(format)} disabled={!format || ifSaved}>{ifSaved ? 'Saved' : 'Save'}</button>
      </footer>
    </>;
  }

  renderReviewing = () => {
    const nOfChecked = this.state.suggestions.filter((s) => s.ifChecked).length;
    return <>
      <ul className="suggestions">
        {this.state.suggestions.map((s) =>
          <li key={s.pdfId} className={s.ifChecked ? '' : '-unchecked'}>
            <input
              id={`rename-check-${s.pdfId}`}
              type="checkbox"
              checked={s.ifChecked}
              onChange={(event) => this.updateSuggestion(s.pdfId, { ifChecked: event.target.checked })}
              aria-label={`Rename ${s.oldTitle}`}
            />
            <div className="titles">
              <span className="old">{s.oldTitle}</span>
              <input
                autoComplete="off"
                id={`rename-title-${s.pdfId}`}
                className="new"
                value={s.title}
                onChange={(event) => this.updateSuggestion(s.pdfId, { title: event.target.value, ifChecked: true })}
                aria-label="New title"
              />
              {!s.ifSure && <span className="unsure">Not sure which book this is</span>}
            </div>
          </li>
        )}
      </ul>
      <footer>
        <button type="button" className="secondary" onClick={() => this.setState({ status: 'choosing' })}>Back</button>
        <button type="button" className="primary" onClick={this.apply} disabled={nOfChecked === 0}>
          Rename {nOfChecked} {nOfChecked === 1 ? 'book' : 'books'}
        </button>
      </footer>
    </>;
  }

  render = () =>
    <OpenModal onClose={this.props.onClose}>
      <section className={`standard-modal standard-modal--md ${css.bookNameFormat}`}>
        <div className="standard-modal__header">
          <h2 className="standard-modal__title">Book name format</h2>
          <div className="standard-modal__description">New books and links are named in this format automatically.</div>
        </div>
        <div className="standard-modal__main">
          {
            this.state.status === 'loading' ?
              <p className="loading">Loading…</p> :
            this.state.status === 'thinking' ?
              this.renderProgress() :
            this.state.status === 'reviewing' ?
              this.renderReviewing() :
              this.renderChoosing()
          }
        </div>
      </section>
    </OpenModal>
}

export default BookNameFormatModal;
