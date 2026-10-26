import { Link } from 'react-router';
import api from '~/api';
import offlineApi from '~/services/offline/offlineApi';
import Problem from '~/components/Problem';
import MyDuck from '~/ducks/MyDuck';
import OpenModal from '~/components/OpenModal';

import css from './index.scss';

const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// [claude comment] made on this device when the suggestions can't be fetched (offline): the sentence with the marked words as its blank, and a card with the words on the front and the sentence on the back
const offlineCardsOf = (marked, passage) => {
  const words = escapeHtml(marked);
  const sentence = passage ? escapeHtml(passage) : null;
  const at = sentence ? sentence.indexOf(words) : -1;
  return [
    ...(at === -1 ? [] : [{
      type: 'inlinedAnswers',
      content: { content: `${sentence.slice(0, at)}<mark class="answer">${words}</mark>${sentence.slice(at + words.length)}`, explanation: '' }
    }]),
    { type: 'separateAnswer', content: { content: words, answer: sentence ? sentence : '' } }
  ];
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
    ifMadeOffline: false
  }

  componentDidMount = () => {
    if (this.props.marked) this.suggest();
  }

  componentWillUnmount = () => {
    this.unmounted = true;
  }

  suggest = () => {
    this.setState({ selected: [], addedIndexes: [], addError: null, added: null, ifMadeOffline: false });
    api.post.PdfApi.suggestBookFlashcards(
      (speSuggest) => this.setState(speSuggest.status === 'success' ? { speSuggest, flashcards: speSuggest.payload.flashcards } : { speSuggest }),
      { pdfId: this.props.pdfId, marked: this.props.marked, passage: this.props.passage }
    ).catch((error) => {
      // [claude comment] the server can't be reached - the cards are made here instead, already picked, so adding them is one tap
      if (error instanceof TypeError && !this.unmounted) {
        const flashcards = offlineCardsOf(this.props.marked, this.props.passage);
        this.setState({ speSuggest: {}, flashcards, selected: flashcards.map((_, index) => index), ifMadeOffline: true });
      }
    });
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
          { pdfId: this.props.pdfId, problem: this.state.flashcards[index], place: { ...this.props.place, marked: this.props.marked } },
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
    if (!this.props.marked) {
      return <p className="status">There's no text under this mark - on a scanned page without a text layer the words can't be read.</p>;
    } else {
      const ifThinking = this.state.speSuggest.status === 'request';
      const nOfSelected = this.state.selected.length;
      return <>
        {
          this.state.flashcards.length > 0 ?
            <ul className={`cards ${ifThinking ? '-stale' : ''}`}>{this.state.flashcards.map(this.renderCard)}</ul> :
            <ul className="cards -placeholders">{[0, 1, 2].map((index) => <li key={index} className="placeholder"/>)}</ul>
        }
        <footer>
          <div className="footer-buttons">
            <button type="button" className="secondary" onClick={this.suggest} disabled={ifThinking || this.state.adding}>Suggest others</button>
            {
              this.state.added && nOfSelected === 0 && !this.state.adding ?
                <button type="button" className="primary" onClick={this.props.onClose}>Done</button> :
                <button type="button" className="primary" onClick={this.add} disabled={nOfSelected === 0 || ifThinking || this.state.adding}>
                  {this.state.adding ? 'Adding…' : (nOfSelected > 1 ? `Add ${nOfSelected} flashcards` : 'Add flashcard')}
                </button>
            }
          </div>
          <div className="footer-status">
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
          </div>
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
            {this.props.marked && <>: <mark className="marked" style={{ '--mark-color': this.props.color ? this.props.color : '#6aaeff' }}>{this.props.marked}</mark></>}
          </h2>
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
