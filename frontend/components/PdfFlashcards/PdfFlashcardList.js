import { Link } from 'react-router';
import OpenModal from '~/components/OpenModal';

import css from './PdfFlashcardList.scss';

// [claude comment] "All flashcards": the words flashcards were made from in this book, in page order - tapping one goes to its place
class PdfFlashcardList extends React.Component {
  static propTypes = {
    flashcards: PropTypes.array.isRequired,
    courseId:   PropTypes.number,
    onSelect:   PropTypes.func.isRequired,
    onClose:    PropTypes.func.isRequired,
    // [claude comment] a memcode modal (in the library) instead of a dropdown under the reader's toolbar button
    ifModal:    PropTypes.bool,
    title:      PropTypes.string
  }

  // [claude comment] the modal closes on Escape by itself
  componentDidMount = () => {
    if (!this.props.ifModal) document.addEventListener('keydown', this.onKeyDown);
  }

  componentWillUnmount = () => {
    document.removeEventListener('keydown', this.onKeyDown);
  }

  onKeyDown = (event) => {
    if (event.key === 'Escape') this.props.onClose();
  }

  renderList = (groups) =>
    <ul className="list">
      {groups.map((flashcard) =>
        <li key={flashcard.id}>
          <button type="button" onClick={() => this.props.onSelect(flashcard)}>
            <span className="word">{flashcard.marked}{flashcard.nOfCards > 1 && <span className="n-of-cards"> ×{flashcard.nOfCards}</span>}</span>
            <span className="page">p. {flashcard.page}</span>
          </button>
        </li>
      )}
    </ul>

  render = () => {
    // [claude comment] the cards picked together from one mark show as one word
    const groups = [];
    [...this.props.flashcards].sort((a, b) => (a.page - b.page) || (a.y - b.y)).forEach((flashcard) => {
      const group = groups.find((one) => one.marked === flashcard.marked && one.page === flashcard.page && Math.abs(one.y - flashcard.y) < 0.001);
      if (group) { group.nOfCards++; } else { groups.push({ ...flashcard, nOfCards: 1 }); }
    });
    if (this.props.ifModal) {
      return <OpenModal onClose={this.props.onClose}>
        <section className={`standard-modal standard-modal--sm ${css.flashcardListModal}`} aria-label="Flashcards">
          <div className="standard-modal__header">
            <h2 className={`standard-modal__title ${this.props.title ? '-book-title' : ''}`}>{this.props.title ? this.props.title : 'Flashcards'}</h2>
          </div>
          <div className="standard-modal__main">
            {this.renderList(groups)}
            {this.props.courseId && <Link to={`/courses/${this.props.courseId}`} className="button -purple open-course">Open course</Link>}
          </div>
        </section>
      </OpenModal>;
    } else {
      return <div className={css.flashcardList} role="dialog" aria-label="Flashcards">
        <header>
          <h3>Flashcards <span className="count">{this.props.flashcards.length}</span></h3>
          <div className="header-buttons">
            {this.props.courseId && <Link to={`/courses/${this.props.courseId}`} className="course">Open course</Link>}
            <button type="button" className="close" onClick={this.props.onClose} aria-label="Close">×</button>
          </div>
        </header>
        {this.renderList(groups)}
      </div>;
    }
  }
}

export default PdfFlashcardList;
