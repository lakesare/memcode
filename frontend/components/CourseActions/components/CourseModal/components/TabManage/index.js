import Urls from '~/services/Urls';
import api from '~/api';
import pluralize from '~/services/pluralize';

import Loading from '~/components/Loading';

import css from './index.scss';

class TabManage extends React.Component {
  static propTypes = {
    course: PropTypes.object.isRequired,
    currentUser: PropTypes.object.isRequired,
    amountOfProblems: PropTypes.number,
    amountOfLearners: PropTypes.number
  }

  state = {
    ifConfirmingDelete: false,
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
    <div className={css.tab}>
      <section className="delete-zone">
        <h3>Delete course</h3>
        {
          this.state.ifConfirmingDelete ?
            <div className="confirm">
              <p>Delete "{this.props.course.title}" with {this.whatGetsDeleted()}? This can't be undone.</p>
              <div className="buttons">
                <button type="button" className="button -red delete-button" disabled={this.state.speDelete.status === 'request'} onClick={this.apiDeleteCourse}>
                  {this.state.speDelete.status === 'request' ? 'Deleting...' : 'Delete course'}
                </button>
                <button type="button" className="cancel-button" onClick={() => this.setState({ ifConfirmingDelete: false })}>Cancel</button>
              </div>
              <Loading enabledStatuses={['failure']} spe={this.state.speDelete}/>
            </div> :
            <>
              <p className="note">Deletes the course with all of its flashcards, and everyone's progress in it.</p>
              <button type="button" className="delete-link" onClick={() => this.setState({ ifConfirmingDelete: true })}>Delete course…</button>
            </>
        }
      </section>
    </div>
}

export default connect((state) => ({
  currentUser: state.global.Authentication.currentUser
}))(TabManage);
