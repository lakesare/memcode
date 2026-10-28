import EditFlashcardModal from '~/appComponents/EditFlashcardModal';
import DeleteFlashcardModal from '~/appComponents/DeleteFlashcardModal';

const blue = 'rgb(120, 175, 244)';
const red  = 'rgb(252, 126, 126)';

// [claude comment] the flashcard's <li>s of a <ul className="standard-tooltip-dropdown"> - Ignore, Unignore and Unlearn are only shown when their handler is passed
class FlashcardDropdownOptions extends React.Component {
  static propTypes = {
    problem: PropTypes.object.isRequired,
    canEdit: PropTypes.bool.isRequired,
    closeDropdown: PropTypes.func.isRequired,
    onSaved: PropTypes.func.isRequired,
    onDelete: PropTypes.func.isRequired,
    onIgnore: PropTypes.func,
    onUnignore: PropTypes.func,
    onUnlearn: PropTypes.func
  }

  renderButton = (text, comment, color, onClick) =>
    <button
      type="button"
      style={{ color }}
      onClick={() => {
        this.props.closeDropdown();
        if (onClick) onClick();
      }}
    >
      <div className="text">{text}</div>
      <div className="comment -white">{comment}</div>
    </button>

  render = () =>
    <>
      {
        this.props.canEdit &&
        <li>
          <EditFlashcardModal
            problem={this.props.problem}
            onSaved={this.props.onSaved}
            toggler={this.renderButton('Edit', 'Edit this flashcard', blue)}
          />
        </li>
      }

      {
        this.props.onIgnore &&
        <li>{this.renderButton('Ignore', 'Ignore this flashcard', blue, this.props.onIgnore)}</li>
      }

      {
        this.props.onUnignore &&
        <li>{this.renderButton('Unignore', 'Stop ignoring this flashcard', blue, this.props.onUnignore)}</li>
      }

      {
        this.props.onUnlearn &&
        <li>{this.renderButton('Unlearn', 'Unlearn this flashcard', blue, this.props.onUnlearn)}</li>
      }

      {
        this.props.canEdit &&
        <li>
          <DeleteFlashcardModal
            courseId={this.props.problem.courseId}
            problemIds={[this.props.problem.id]}
            onDelete={this.props.onDelete}
            toggler={this.renderButton('Delete', 'Permanently delete this flashcard', red)}
          />
        </li>
      }
    </>
}

export default FlashcardDropdownOptions;
