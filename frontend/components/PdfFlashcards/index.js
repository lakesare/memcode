import { Link } from 'react-router';
import api from '~/api';
import Problem from '~/components/Problem';
import MyDuck from '~/ducks/MyDuck';

import css from './index.scss';

// [claude comment] "Add as flashcard": suggests 3 flashcards for the marked words, the reader picks any of them and they go into the book's own course, learned
class PdfFlashcards extends React.Component {
  static propTypes = {
    pdfId:   PropTypes.number.isRequired,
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
    added:      null
  }

  componentDidMount = () => {
    document.addEventListener('keydown', this.onKeyDown);
    if (this.props.marked) this.suggest();
  }

  componentWillUnmount = () => {
    document.removeEventListener('keydown', this.onKeyDown);
  }

  onKeyDown = (event) => {
    if (event.key === 'Escape') this.props.onClose();
  }

  suggest = () => {
    this.setState({ selected: [], addedIndexes: [], addError: null, added: null });
    api.post.PdfApi.suggestBookFlashcards(
      (speSuggest) => this.setState(speSuggest.status === 'success' ? { speSuggest, flashcards: speSuggest.payload.flashcards } : { speSuggest }),
      { pdfId: this.props.pdfId, marked: this.props.marked, passage: this.props.passage }
    );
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
        const result = await api.post.PdfApi.addBookFlashcard(false, { pdfId: this.props.pdfId, problem: this.state.flashcards[index], place: { ...this.props.place, marked: this.props.marked } });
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
      this.setState({ adding: false, addError: nOfAdded > 0 ? `Added ${nOfAdded} of ${indexes.length} - couldn't add the rest, check your connection.` : "Couldn't add - check your connection." });
    }
  }

  // [claude comment] the courses memcode keeps in memory (their learn/review counts) only get re-read on a page load - so they're told about the new flashcard the way creating and learning one in memcode does, and a course they don't have yet (made by this flashcard) makes them get re-read
  tellMyCourses = (courseId, problemId) => {
    const My = this.props.My;
    if (My.courses.some((dto) => dto.course.id === courseId) || (My.speCourseForActions.payload && My.speCourseForActions.payload.course.id === courseId)) {
      this.props.MyActions.createProblem(courseId, problemId);
      this.props.MyActions.learnProblem(courseId, problemId);
    }
    if (My.coursesAlreadyFetched && !My.courses.some((dto) => dto.course.id === courseId)) {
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
    <div className={css.flashcards} onClick={(event) => event.target === event.currentTarget && this.props.onClose()}>
      <section className="panel" role="dialog" aria-modal="true" aria-label="Add as flashcard">
        <header>
          <h3>
            Add as flashcard
            {this.props.marked && <>: <mark className="marked" style={{ '--mark-color': this.props.color ? this.props.color : '#6aaeff' }}>{this.props.marked}</mark></>}
          </h3>
          <button type="button" className="close" onClick={this.props.onClose} aria-label="Close">×</button>
        </header>
        {this.renderBody()}
      </section>
    </div>
}

export default connect(
  (state) => ({ My: state.global.My }),
  (dispatch) => ({ MyActions: dispatch(MyDuck.getActions) })
)(PdfFlashcards);
