import orFalse from '~/services/orFalse';

import Main from '~/appComponents/Main';
import CourseActions from '~/components/CourseActions';
import Tabs from './components/Tabs';
import TestDriveFlashcards from './components/TestDriveFlashcards';
import testDriveProgress from '~/services/testDriveProgress';

import css from './index.scss';
import MyDuck from '~/ducks/MyDuck';
import SettingsDuck from '~/ducks/SettingsDuck';
import withRouter from '~/services/withRouter';

class Page extends React.Component {
  static propTypes = {
    courseId: PropTypes.number.isRequired,
    // [claude comment] /courses/:id/test-drive/learn - learning a course signed out, before its test drive
    testDrive: PropTypes.bool,
    history: PropTypes.object.isRequired,
    location: PropTypes.object.isRequired,
    currentUser: orFalse(PropTypes.object).isRequired,
    MyActions: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired,
    Settings: PropTypes.object.isRequired
  }

  state = {
    learnedIds: testDriveProgress.readLearned(this.props.courseId)
  }

  // [claude comment] signed in, a test drive's learn page goes on to the test drive (which turns what was done signed out into learning the course) or to the course's own learn page
  componentDidMount = () => {
    this.props.MyActions.apiGetCourseForActions(this.props.courseId);
    if (this.props.testDrive && this.props.currentUser) {
      const counts = testDriveProgress.countsOf(this.props.courseId);
      const url = counts.nLearned > 0 || counts.nAnswered > 0 ? `/courses/${this.props.courseId}/test-drive` : `/courses/${this.props.courseId}/learn`;
      setTimeout(() => this.props.history.replace(url), 0);
    }
  }

  toggleLearned = (problemId) => {
    const courseId = this.props.courseId;
    if (this.state.learnedIds.includes(problemId)) {
      testDriveProgress.unlearn(courseId, problemId);
    } else {
      testDriveProgress.learn(courseId, problemId);
    }
    this.setState({ learnedIds: testDriveProgress.readLearned(courseId) });
  }

  componentDidUpdate = (prevProps) => {
    if (prevProps.courseId !== this.props.courseId) {
      this.props.MyActions.apiGetCourseForActions(this.props.courseId);
      this.setState({ learnedIds: testDriveProgress.readLearned(this.props.courseId) });
    } else if (prevProps.location.key !== this.props.location.key) {
      // [claude comment] Start over, pressed on this page, clears the learned flashcards and opens this page again
      this.setState({ learnedIds: testDriveProgress.readLearned(this.props.courseId) });
    }
  }

  render = () =>
    <Main className={css.main} dontLinkToLearnOrReview={this.props.courseId}>
      <CourseActions
        courseId={this.props.courseId}
        currentUser={this.props.currentUser}
        type="learn"
        My={this.props.My}
        Settings={this.props.Settings}
        MyActions={this.props.MyActions}
        SettingsActions={this.props.SettingsActions}
        testDrive={this.props.testDrive ? testDriveProgress.countsOf(this.props.courseId) : null}
      />

      {
        this.props.testDrive ?
          <TestDriveFlashcards courseId={this.props.courseId} learnedIds={this.state.learnedIds} toggleLearned={this.toggleLearned}/> :
          <Tabs courseId={this.props.courseId}/>
      }
    </Main>
}

export default withRouter(connect(
  (state, ownProps) => ({
    courseId: Number.parseInt(ownProps.match.params.id),
    currentUser: state.global.Authentication.currentUser || false,
    My: state.global.My,
    Settings: state.global.Settings
  }),
  (dispatch) => ({
    MyActions: dispatch(MyDuck.getActions),
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(Page));
