import Urls from '~/services/Urls';
import api from '~/api';
import pluralize from '~/services/pluralize';

import Loading from '~/components/Loading';

import css from './index.scss';

class DeleteCourse extends React.Component {
  static propTypes = {
    course: PropTypes.object.isRequired,
    currentUser: PropTypes.object.isRequired,
    onCancel: PropTypes.func.isRequired,
    amountOfProblems: PropTypes.number,
    amountOfLearners: PropTypes.number
  }

  state = {
    speDelete: {}
  }

  apiDeleteCourse = () =>
    api.post.CourseApi.deleteCourse(
      (speDelete) => this.setState({ speDelete }),
      { courseId: this.props.course.id }
    )
      .then(() => { window.location = Urls.userShow(this.props.currentUser.id); })

  // [claude comment] what goes with the course, for the confirmation - the numbers that are known where the modal was opened
  whatGetsDeleted = () => {
    const { amountOfProblems, amountOfLearners } = this.props;
    return [
      amountOfProblems > 0 && `its ${amountOfProblems} ${pluralize(amountOfProblems, 'flashcard', 'flashcards')}`,
      amountOfLearners > 1 ? `the progress of the ${amountOfLearners} people learning it` : amountOfLearners === 1 ? 'your progress in it' : 'everyone\'s progress in it'
    ].filter(Boolean).join(' and ');
  }

  render = () =>
    <section className={`delete-course ${css.deleteCourse}`}>
      <p>Delete "{this.props.course.title}" with {this.whatGetsDeleted()}? This can't be undone.</p>
      <div className="buttons">
        <button type="button" className="button -red delete-button" disabled={this.state.speDelete.status === 'request'} onClick={this.apiDeleteCourse}>
          {this.state.speDelete.status === 'request' ? 'Deleting...' : 'Delete course'}
        </button>
        <button type="button" className="cancel-button" onClick={this.props.onCancel}>Cancel</button>
      </div>
      <Loading enabledStatuses={['failure']} spe={this.state.speDelete}/>
    </section>
}

export default connect((state) => ({
  currentUser: state.global.Authentication.currentUser
}))(DeleteCourse);
