import { Link } from 'react-router';

import css from './PdfFlashcardList.scss';

// [claude comment] "All flashcards": the words flashcards were made from in this book, in page order - tapping one goes to its place
class PdfFlashcardList extends React.Component {
  static propTypes = {
    flashcards: PropTypes.array.isRequired,
    courseId:   PropTypes.number,
    onSelect:   PropTypes.func.isRequired,
    onClose:    PropTypes.func.isRequired,
    // [claude comment] shown in the middle of the screen over a dimmed page (the library) instead of under the reader's toolbar button
    ifModal:    PropTypes.bool,
    title:      PropTypes.string
  }

  componentDidMount = () => {
    document.addEventListener('keydown', this.onKeyDown);
  }

  componentWillUnmount = () => {
    document.removeEventListener('keydown', this.onKeyDown);
  }

  onKeyDown = (event) => {
    if (event.key === 'Escape') this.props.onClose();
  }

  render = () => {
    // [claude comment] the cards picked together from one mark show as one word
    const groups = [];
    [...this.props.flashcards].sort((a, b) => (a.page - b.page) || (a.y - b.y)).forEach((flashcard) => {
      const group = groups.find((one) => one.marked === flashcard.marked && one.page === flashcard.page && Math.abs(one.y - flashcard.y) < 0.001);
      if (group) { group.nOfCards++; } else { groups.push({ ...flashcard, nOfCards: 1 }); }
    });
    const list = <div className={`${css.flashcardList} ${this.props.ifModal ? '-modal' : ''}`} role="dialog" aria-label="Flashcards" onClick={(event) => event.stopPropagation()}>
      <header>
        <h3>{this.props.title ? this.props.title : <>Flashcards <span className="count">{this.props.flashcards.length}</span></>}</h3>
        <div className="header-buttons">
          {this.props.courseId && !this.props.ifModal && <Link to={`/courses/${this.props.courseId}`} className="course">Open course</Link>}
          <button type="button" className="close" onClick={this.props.onClose} aria-label="Close">×</button>
        </div>
      </header>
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
      {
        this.props.courseId && this.props.ifModal &&
        <footer><Link to={`/courses/${this.props.courseId}`} className="course">Open course</Link></footer>
      }
    </div>;
    if (this.props.ifModal) {
      return <div className={css.overlay} onClick={this.props.onClose}>{list}</div>;
    } else {
      return list;
    }
  }
}

export default PdfFlashcardList;
