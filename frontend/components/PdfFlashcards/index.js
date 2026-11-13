import { Link } from 'react-router';
import api from '~/api';
import offlineApi from '~/services/offline/offlineApi';
import Problem from '~/components/Problem';
import MyDuck from '~/ducks/MyDuck';
import OpenModal from '~/components/OpenModal';
import Icon from '~/components/Icon';
import offlineCardsOf from './offlineCardsOf';

import css from './index.scss';

const userLanguage = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(navigator.language.split('-')[0]);
  } catch {
    return 'English';
  }
})();

const cardLanguageKey = (pdfId) => `pdfs.cardLanguage.${pdfId}`;

const readCardLanguage = (pdfId) => {
  try {
    const value = localStorage.getItem(cardLanguageKey(pdfId));
    return value ? value : userLanguage;
  } catch {
    return userLanguage;
  }
};

// [claude comment] "Add as flashcard": suggests 3 flashcards for the marked words, the reader picks any of them and they go into the book's own course, learned
class PdfFlashcards extends React.Component {
  static propTypes = {
    pdfId:   PropTypes.number.isRequired,
    // [claude comment] the book's course (null until its first flashcard makes one) and the book's title, which a new course is named after - for adding offline
    courseId:  PropTypes.number,
    bookTitle: PropTypes.string.isRequired,
    marked:  PropTypes.string,
    passage: PropTypes.string,
    color:   PropTypes.string,
    place:   PropTypes.object.isRequired,
    onAdded: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired,
    My:        PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired
  }

  state = {
    speSuggest: {},
    // [claude comment] the last suggestions that came back, still shown (faded) while others are being thought of, so the modal keeps its size
    flashcards: [],
    selected:   [],
    // [claude comment] suggestions already added from this modal - they stay shown, green, and can't be added twice
    addedIndexes: [],
    adding:     false,
    addError:   null,
    added:      null,
    ifMadeOffline: false,
    cardLanguage: readCardLanguage(this.props.pdfId),
    bookLanguage: null,
    marked: this.props.marked,
    editingMarked: null
  }

  componentDidMount = () => {
    if (this.state.marked) this.suggest();
  }

  componentWillUnmount = () => {
    this.unmounted = true;
  }

  suggest = () => {
    this.setState({ selected: [], addedIndexes: [], addError: null, added: null, ifMadeOffline: false });
    api.post.PdfApi.suggestBookFlashcards(
      (speSuggest) => this.setState(speSuggest.status === 'success' ? { speSuggest, flashcards: speSuggest.payload.flashcards, bookLanguage: speSuggest.payload.bookLanguage } : { speSuggest }),
      { pdfId: this.props.pdfId, marked: this.state.marked, passage: this.props.passage, cardLanguage: this.state.cardLanguage === 'book' ? null : this.state.cardLanguage }
    ).catch((error) => {
      // [claude comment] the server can't be reached - the cards are made here instead, already picked, so adding them is one tap
      if (error instanceof TypeError && !this.unmounted) {
        const flashcards = offlineCardsOf(this.state.marked, this.props.passage);
        this.setState({ speSuggest: {}, flashcards, selected: flashcards.map((_, index) => index), ifMadeOffline: true });
      }
    });
  }

  chooseCardLanguage = (cardLanguage) => {
    try { localStorage.setItem(cardLanguageKey(this.props.pdfId), cardLanguage); } catch { /* private mode */ }
    this.setState({ cardLanguage }, this.suggest);
  }

  renderCardLanguage = () => {
    const bookLanguage = this.state.bookLanguage;
    if (!bookLanguage || bookLanguage.toLowerCase() === userLanguage.toLowerCase()) return null;
    const ifInBookLanguage = this.state.cardLanguage === 'book';
    const ifThinking = this.state.speSuggest.status === 'request';
    return <div className="card-language" role="radiogroup" aria-label="Language of the flashcards">
      Cards in
      <span className="options">
        <button type="button" role="radio" aria-checked={!ifInBookLanguage} className={ifInBookLanguage ? '' : '-active'} disabled={ifThinking} onClick={() => ifInBookLanguage && this.chooseCardLanguage(userLanguage)}>{userLanguage}</button>
        <button type="button" role="radio" aria-checked={ifInBookLanguage} className={ifInBookLanguage ? '-active' : ''} disabled={ifThinking} onClick={() => !ifInBookLanguage && this.chooseCardLanguage('book')}>{bookLanguage}</button>
      </span>
    </div>;
  }

  saveMarked = () => {
    if (this.state.editingMarked === null) return;
    const marked = this.state.editingMarked.trim();
    this.setState({ editingMarked: null });
    if (marked && marked !== this.state.marked) this.setState({ marked }, this.suggest);
  }

  renderMarked = () => {
    const style = { '--mark-color': this.props.color ? this.props.color : '#6aaeff' };
    if (this.state.editingMarked === null) {
      return <button type="button" className="marked-button" onClick={() => this.setState({ editingMarked: this.state.marked })} aria-label={`Edit "${this.state.marked}"`}>
        <mark className="marked" style={style}>{this.state.marked}</mark>
      </button>;
    } else {
      return <input
        autoComplete="off"
        id="flashcard-marked"
        className="marked marked-input"
        style={style}
        size={Math.max(4, this.state.editingMarked.length + 1)}
        value={this.state.editingMarked}
        onChange={(event) => this.setState({ editingMarked: event.target.value })}
        onKeyDown={(event) => {
          if (event.key === 'Enter') { event.preventDefault(); this.saveMarked(); }
          if (event.key === 'Escape') { event.stopPropagation(); this.setState({ editingMarked: null }); }
        }}
        onBlur={this.saveMarked}
        aria-label="Marked words"
        autoFocus
      />;
    }
  }

  toggle = (index) => {
    if (this.state.addedIndexes.includes(index)) return;
    this.setState((state) => ({
      selected: state.selected.includes(index) ? state.selected.filter((one) => one !== index) : [...state.selected, index]
    }));
  }

  // [claude comment] one after another, so the first one makes the book's course and the rest go into it
  add = async () => {
    if (this.state.adding) return;
    const indexes = [...this.state.selected].sort((a, b) => a - b);
    this.setState({ adding: true, addError: null, added: null });
    let course = null;
    let nOfAdded = 0;
    try {
      for (const index of indexes) {
        const result = await offlineApi.PdfApi.addBookFlashcard(
          false,
          { pdfId: this.props.pdfId, problem: this.state.flashcards[index], place: { ...this.props.place, marked: this.state.marked } },
          { pdfId: this.props.pdfId, courseId: course ? course.id : this.props.courseId, courseTitle: this.props.bookTitle.length >= 2 ? this.props.bookTitle : `${this.props.bookTitle} (book)` }
        );
        course = result.course;
        nOfAdded++;
        this.setState((state) => ({ addedIndexes: [...state.addedIndexes, index], selected: state.selected.filter((one) => one !== index) }));
        this.props.onAdded(result.flashcard, result.course);
        // [claude comment] the flashcard is saved by now - updating memcode's in-memory courses failing mustn't make it look like it wasn't
        try {
          this.tellMyCourses(result.course.id, result.flashcard.problemId);
        } catch (error) {
          console.error('Updating the courses in memory:', error);
        }
      }
      this.setState({ adding: false, added: { course, nOfAdded } });
    } catch {
      this.setState({ adding: false, addError: nOfAdded > 0 ? `Added ${nOfAdded} of ${indexes.length} - couldn't add the rest.` : "Couldn't add this flashcard." });
    }
  }

  // [claude comment] the courses memcode keeps in memory (their learn/review counts) only get re-read on a page load - so they're told about the new flashcard the way creating and learning one in memcode does, and a course they don't have yet (made by this flashcard) makes them get re-read
  tellMyCourses = (courseId, problemId) => {
    const My = this.props.My;
    if (My.courses.some((dto) => dto.course.id === courseId) || (My.speCourseForActions.payload && My.speCourseForActions.payload.course.id === courseId)) {
      this.props.MyActions.createProblem(courseId, problemId);
      this.props.MyActions.learnProblem(courseId, problemId);
    }
    // [claude comment] a course made offline (a temporary, negative id) gets read in once the server has made it
    if (courseId > 0 && My.coursesAlreadyFetched && !My.courses.some((dto) => dto.course.id === courseId)) {
      this.props.MyActions.apiGetCourses();
    }
  }

  // [claude comment] looks like a flashcard on the learn page: picked ones are green, as learned flashcards
  renderCard = (problem, index) => {
    const ifSelected = this.state.selected.includes(index);
    const ifAdded = this.state.addedIndexes.includes(index);
    return <li key={index} className="problem-wrapper-wrapper">
      <div
        className={`problem-wrapper ${ifSelected || ifAdded ? '-learned' : '-yet-to-learn'} ${ifAdded ? '-added' : ''}`} role="button" tabIndex={0} aria-pressed={ifSelected || ifAdded}
        onClick={() => this.toggle(index)}
        onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && this.toggle(index)}
      >
        {ifAdded && <span className="added-label">Added</span>}
        <Problem mode="show" problemType={problem.type} problemContent={problem.content}/>
      </div>
    </li>;
  }

  renderBody = () => {
    if (!this.state.marked) {
      return <p className="status">There's no text under this mark - on a scanned page without a text layer the words can't be read.</p>;
    } else {
      const ifThinking = this.state.speSuggest.status === 'request';
      const nOfSelected = this.state.selected.length;
      const ifDone = this.state.added && nOfSelected === 0 && !this.state.adding;
      return <>
        {
          this.state.flashcards.length > 0 ?
            <ul className={`cards ${ifThinking ? '-stale' : ''}`}>{this.state.flashcards.map(this.renderCard)}</ul> :
            <ul className="cards -placeholders">{[0, 1, 2].map((index) => <li key={index} className="placeholder"/>)}</ul>
        }
        <footer>
          <button type="button" className="suggest-others" onClick={this.suggest} disabled={ifThinking || this.state.adding}>
            <Icon name="refresh"/>Suggest others
          </button>
          <span className="footer-status">
            {ifThinking && 'Thinking about flashcards…'}
            {this.state.speSuggest.status === 'failure' && <span className="error">Couldn't get flashcards - try again.</span>}
            {this.state.ifMadeOffline && !this.state.added && 'Offline - made from the sentence on the page. You can edit them in the course later.'}
            {this.state.speSuggest.status === 'success' && this.state.flashcards.length === 0 && 'No flashcards came back - try again.'}
            {this.state.addError && <span className="error">{this.state.addError}</span>}
            {
              this.state.added &&
              <span className="added">
                {this.state.added.nOfAdded === 1 ? 'Added to ' : `Added ${this.state.added.nOfAdded} flashcards to `}
                <Link to={`/courses/${this.state.added.course.id}`}>{this.state.added.course.title}</Link>.
              </span>
            }
          </span>
          {!ifDone && <button type="button" className="cancel" onClick={this.props.onClose}>Cancel</button>}
          {
            ifDone ?
              <button type="button" className="primary" onClick={this.props.onClose}>Done</button> :
            (nOfSelected > 0 || this.state.adding) &&
              <button type="button" className="primary" onClick={this.add} disabled={ifThinking || this.state.adding}>
                {this.state.adding ? 'Adding…' : (nOfSelected > 1 ? `Add ${nOfSelected} flashcards` : 'Add flashcard')}
              </button>
          }
        </footer>
      </>;
    }
  }

  render = () =>
    <OpenModal onClose={this.props.onClose} ifPinnedToTop>
      <section className={`standard-modal ${css.flashcards}`} aria-label="Add as flashcard">
        <div className="standard-modal__header">
          <h2 className="standard-modal__title">
            Add as flashcard
            {this.state.marked && <>: {this.renderMarked()}</>}
          </h2>
          {this.renderCardLanguage()}
        </div>
        <div className="standard-modal__main">
          {this.renderBody()}
        </div>
      </section>
    </OpenModal>
}

export default connect(
  (state) => ({ My: state.global.My }),
  (dispatch) => ({ MyActions: dispatch(MyDuck.getActions) })
)(PdfFlashcards);
