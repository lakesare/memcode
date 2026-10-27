import orFalse from '~/services/orFalse';

import Main from '~/appComponents/Main';
import Loading from '~/components/Loading';
import CourseActions from '~/components/CourseActions';
import ProblemBeingSolved from './components/ProblemBeingSolved';
import WhatsNext from './components/WhatsNext';
import Problem from '~/components/Problem';

import Subheader from './components/ProblemBeingSolved/components/Subheader';
import MyModel from '~/models/MyModel';

import css from './index.scss';
import cssProblemBeingSolved from './components/ProblemBeingSolved/index.scss';
import MyDuck from '~/ducks/MyDuck';
import SettingsDuck from '~/ducks/SettingsDuck';

// person pressed ENTER,
//   if there are answers in problem:
//     -> if person answered them all?
//       we accept problem and move to the next problem.
//     -> if person didnt answer some?
//       missing answers are inputted, get red and readonly.
//       person presses ENTER once again, we record their score and
//       move onto the next problem
//       WHATEVER I DONT CARE ACCEPT ANYWAY button
//
//   if there are no answers in problem:
//     -> we accept problem and move to the next problem
import selectors from './duck/selectors';
import actions from './duck/actions';
import withRouter from '~/services/withRouter';
import trackSimulatedReview from '~/services/trackSimulatedReview';
import testDriveProgress from '~/services/testDriveProgress';
import api from '~/api';
import FailedFlashcardsDuck from '~/ducks/FailedFlashcardsDuck';
class Page_courses_id_review extends React.Component {
  static propTypes = {
    courseId: PropTypes.number.isRequired,
    simulated: PropTypes.bool,
    // [claude comment] /courses/:id/presentation - a test drive to show to a class or in a website: nothing kept, nothing asked
    presentation: PropTypes.bool,
    persistent: PropTypes.bool,
    failed: PropTypes.bool,
    getPage: PropTypes.func.isRequired,
    location: PropTypes.object.isRequired,
    history: PropTypes.object.isRequired,

    speGetPage: PropTypes.object.isRequired,

    currentUser: orFalse(PropTypes.object).isRequired,
    currentProblem: PropTypes.object,
    statusOfSolving: PropTypes.object,
    enterPressed: PropTypes.func.isRequired,
    amountOfProblems: PropTypes.number,
    amountOfFailedProblems: PropTypes.number.isRequired,
    amountOfFailedProblemsLeft: PropTypes.number.isRequired,
    ifReviewingFailedProblems: PropTypes.bool.isRequired,

    separateAnswerSelfScoreGiven: PropTypes.func.isRequired,
    onRightAnswerGiven: PropTypes.func.isRequired,
    randomizeProblems: PropTypes.func.isRequired,
    switchQuestionAndAnswer: PropTypes.func.isRequired,

    MyActions: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired,
    Settings: PropTypes.object.isRequired
  }

  static defaultProps = {
    simulated: false,
    persistent: false,
    failed: false
  }

  state = {
    isEmbed: false
  }

  componentDidMount() {
    this.props.getPage(this.props.courseId);
    this.props.MyActions.apiGetCourseForActions(this.props.courseId);

    const queryParams = new URLSearchParams(window.location.search);
    const isEmbed = queryParams.get('embed');
    if (isEmbed) {
      this.setState({ isEmbed: true });
    }
    // [claude comment] embedded test drives were /review/simulated?embed=true (now /test-drive?embed=true) before presentations had their own address
    if (isEmbed && this.props.simulated && !this.props.presentation && !this.props.failed) {
      setTimeout(() => this.props.history.replace(`/courses/${this.props.courseId}/presentation?embed=true`), 0);
    }
    this.importTestDrive();
  }

  componentWillUnmount = () => {
    if (this.props.simulated && !this.props.failed && !this.props.presentation) trackSimulatedReview.flush();
  }

  // [claude comment] a saved test drive of the same flashcards, not finished - carried on instead of starting over
  savedTestDriveOf = (problems) => {
    const saved = testDriveProgress.read(this.props.courseId);
    const ids = problems.map((problem) => problem.id);
    const ifSameFlashcards = saved && !saved.ifFinished && saved.problemIds.length === ids.length && saved.problemIds.every((id) => ids.includes(id));
    return !saved || saved.ifFinished ? null : (ifSameFlashcards && saved.index < ids.length ? saved : null);
  }

  // [claude comment] a test drive is kept in this browser as it goes (testDriveProgress), and its progress is sent to the analytics - a flashcard counts as answered when the review moves on from it
  trackTestDrive = (prevProps) => {
    const spe = this.props.speGetPage;
    if (spe.status === 'success' && prevProps.speGetPage.status !== 'success') {
      const saved = this.savedTestDriveOf(spe.payload.problems);
      if (saved) {
        this.ifRestoring = true;
        this.props.restoreTestDrive(saved);
        trackSimulatedReview.start(this.props.courseId, spe.payload.problems.length, saved.tracking);
      } else {
        trackSimulatedReview.start(this.props.courseId, spe.payload.problems.length);
      }
    } else if (spe.status === 'success') {
      if (this.ifRestoring) {
        this.ifRestoring = false;
      } else {
        const prevIndex = prevProps.statusOfSolving ? prevProps.statusOfSolving.index : null;
        if (prevIndex !== null && (!this.props.statusOfSolving || this.props.statusOfSolving.index !== prevIndex)) trackSimulatedReview.answered(prevIndex);
      }
      if (prevProps.currentProblem && !this.props.currentProblem) {
        trackSimulatedReview.finished();
        testDriveProgress.save(this.props.courseId, { ifFinished: true });
      } else if (this.props.statusOfSolving && (this.props.statusOfSolving !== prevProps.statusOfSolving || this.props.indexesOfFailedProblems !== prevProps.indexesOfFailedProblems)) {
        testDriveProgress.save(this.props.courseId, {
          problemIds: spe.payload.problems.map((problem) => problem.id),
          index: this.props.statusOfSolving.index,
          indexesOfFailedProblems: this.props.indexesOfFailedProblems,
          ifReviewingFailedProblems: this.props.ifReviewingFailedProblems,
          amountOfFailedProblems: this.props.amountOfFailedProblems,
          tracking: trackSimulatedReview.snapshot()
        });
      }
    }
  }

  // [claude comment] forgets the test drive and its FAILED pile - e.g. to show the flashcards to a class again
  // [claude comment] back from signing up (or signed in by the email form here): the test drive done while signed out becomes the start of learning the course, and the course opens
  importTestDrive = () => {
    if (!this.props.simulated || this.props.presentation || !this.props.currentUser || this.ifImporting) return;
    const courseId = this.props.courseId;
    const answers = Object.entries(testDriveProgress.readAnswers(courseId)).map(([problemId, score]) => ({ problemId: parseInt(problemId), score }));
    if (answers.length === 0) return;
    this.ifImporting = true;
    const failedIds = testDriveProgress.readFailed(courseId);
    api.post.CourseUserIsLearningApi.importTestDrive(false, { courseId, answers })
      .then(() => {
        testDriveProgress.clearAll(courseId);
        this.props.addToFailedPile(courseId, failedIds);
        this.props.MyActions.apiGetCourses();
        this.props.history.replace(`/courses/${courseId}`);
      })
      .catch(() => { this.ifImporting = false; });
  }

  startTestDriveOver = () => {
    if (!this.props.presentation) testDriveProgress.clearAll(this.props.courseId);
    if (this.props.failed) {
      this.props.history.push(`/courses/${this.props.courseId}/test-drive`);
    } else {
      this.props.getPage(this.props.courseId);
    }
  }

  // [claude comment] for the TEST DRIVE (n) and FAILED (n) buttons: flashcards not yet seen in the test drive (read from where it was left while drilling the FAILED pile), and the pile
  testDriveCounts = () => {
    if (this.props.presentation) return { ifPresentation: true };
    const nFailed = testDriveProgress.readFailed(this.props.courseId).length;
    if (this.props.failed) {
      const saved = testDriveProgress.read(this.props.courseId);
      return { nLeft: saved ? testDriveProgress.nLeftOf(saved) : null, nFailed, ifStarted: true };
    } else if (this.props.speGetPage.status !== 'success') {
      return { nLeft: null, nFailed, ifStarted: false };
    } else {
      const ifFinished = !this.props.currentProblem;
      const nLeft = ifFinished || this.props.ifReviewingFailedProblems || !this.props.statusOfSolving ? 0 : this.props.amountOfProblems - this.props.statusOfSolving.index;
      return { nLeft, nFailed, ifStarted: ifFinished || nFailed > 0 || (!!this.props.statusOfSolving && (this.props.statusOfSolving.index > 0 || this.props.ifReviewingFailedProblems)) };
    }
  }

  componentDidUpdate = (prevProps) => {
    if (this.props.simulated && !this.props.failed && !this.props.presentation) this.trackTestDrive(prevProps);
    if (this.props.currentUser && !prevProps.currentUser) this.importTestDrive();
    // [claude comment] restarts the review when you click a REVIEW link to this same course (in "What's next?" or in the header courses dropdown), or switch between /review and /review/failed
    if (prevProps.location.key !== this.props.location.key) {
      this.props.getPage(this.props.courseId);
      this.props.MyActions.apiGetCourseForActions(this.props.courseId);
    }
  }

  renderProblemContentCachingMechanism = (problems) =>
    <div style={{ display: 'none' }}>{
      problems.map((problem) =>
        <Problem
          key={problem.id}
          mode="show"
          problemContent={problem.content}
          problemType={problem.type}
        />
      )
    }</div>

  renderPlaceholder = () => {
    const dto = this.props.My.courses.find((someDto) => someDto.course.id === this.props.courseId);
    const nOfProblemsToReview = dto && MyModel.getProblemsToReview(dto).length;

    return <section className={`ProblemBeingSolved ${cssProblemBeingSolved.section}`}>
      <Subheader
        statusOfSolving={{
          index: 0,
          status: 'solving',
          typeSpecific: { selfScore: 5 }
        }}
        amountOfProblems={dto ? nOfProblemsToReview : 1}
        amountOfFailedProblems={0}
        amountOfFailedProblemsLeft={0}

        randomizeProblems={() => {}}
        switchQuestionAndAnswer={() => {}}

        ifReviewIsSimulated={this.props.simulated}
        ifReviewIsPersistent={this.props.persistent}
        ifReviewIsFailed={this.props.failed}
        ifReviewingFailedProblems={false}
      />
    </section>;
  }

  render = () =>
    <Main className={`${css.main} ${this.state.isEmbed ? '-is-embed' : ''} ${this.props.presentation ? '-is-presentation' : ''}`} dontLinkToLearnOrReview={this.props.courseId}>
      <CourseActions
        courseId={this.props.courseId}
        currentUser={this.props.currentUser}
        type="review"
        My={this.props.My}
        Settings={this.props.Settings}
        MyActions={this.props.MyActions}
        SettingsActions={this.props.SettingsActions}
        currentProblem={this.props.currentProblem}
        updateCurrentProblem={this.props.updateCurrentProblem}
        ignoreCurrentFlashcard={this.props.ignoreCurrentFlashcard}
        restartReview={this.props.simulated ? this.startTestDriveOver : (this.props.failed ? undefined : () => this.props.getPage(this.props.courseId))}
        testDrive={this.props.simulated ? this.testDriveCounts() : null}
        restartFailedReview={this.props.failed && !this.props.simulated ? () => this.props.getPage(this.props.courseId) : undefined}
      />

      {
        this.props.currentProblem &&
        <ProblemBeingSolved
          problem={this.props.currentProblem}
          ifReviewIsSimulated={this.props.simulated}
          ifPresentation={!!this.props.presentation}
          ifReviewIsPersistent={this.props.persistent}
          ifReviewIsFailed={this.props.failed}
          ifReviewingFailedProblems={this.props.ifReviewingFailedProblems}
          statusOfSolving={this.props.statusOfSolving}
          amountOfProblems={this.props.amountOfProblems}
          amountOfFailedProblems={this.props.amountOfFailedProblems}
          amountOfFailedProblemsLeft={this.props.amountOfFailedProblemsLeft}
          clozeDeletionMode={this.props.Settings.clozeDeletionMode}

          enterPressed={this.props.enterPressed}
          separateAnswerSelfScoreGiven={this.props.separateAnswerSelfScoreGiven}
          onRightAnswerGiven={this.props.onRightAnswerGiven}
          randomizeProblems={this.props.randomizeProblems}
          switchQuestionAndAnswer={this.props.switchQuestionAndAnswer}
        />
      }
      <Loading className="loading-flashcards" placeholder={this.renderPlaceholder()} spe={this.props.speGetPage}/>

      <WhatsNext
        ifPresentation={!!this.props.presentation}
        onStartOver={this.startTestDriveOver}
        courseId={parseInt(this.props.courseId)}
        currentUser={this.props.currentUser}
        ifDisplay={this.props.speGetPage.status === 'success' && !this.props.currentProblem}
        My={this.props.My}
      />

      {
        this.props.speGetPage.status === 'success' &&
        this.renderProblemContentCachingMechanism(this.props.speGetPage.payload.problems)
      }
    </Main>
}

export default withRouter(connect(
  (state, ownProps) => {
    const pageState = state.pages.Page_courses_id_review;
    return {
      courseId: Number.parseInt(ownProps.match.params.id),
      currentUser: state.global.Authentication.currentUser || false,
      currentProblem: selectors.deriveCurrentProblem(pageState),
      speGetPage: pageState.speGetPage,
      ifReviewingFailedProblems: pageState.ifReviewingFailedProblems,

      ...pageState.speGetPage.status === 'success' &&
        {
          statusOfSolving:  pageState.statusOfSolving,
          amountOfProblems: pageState.speGetPage.payload.problems.length
        },
      amountOfFailedProblems: pageState.amountOfFailedProblems,
      amountOfFailedProblemsLeft: pageState.indexesOfFailedProblems.length,
      indexesOfFailedProblems: pageState.indexesOfFailedProblems,

      My: state.global.My,
      Settings: state.global.Settings
    };
  },
  (dispatch, ownProps) => ({
    restoreTestDrive: (saved) => dispatch({ type: 'RESTORE_TEST_DRIVE', payload: saved }),
    addToFailedPile: (courseId, problemIds) => dispatch((thunkDispatch, getState) => {
      const FailedFlashcardsActions = FailedFlashcardsDuck.getActions(thunkDispatch, getState);
      problemIds.forEach((problemId) => FailedFlashcardsActions.addProblem(courseId, problemId));
    }),
    getPage: (courseId) => dispatch(
      actions.getPage(courseId, ownProps.simulated, ownProps.persistent, ownProps.failed)
    ),
    enterPressed: () => {
      if (ownProps.simulated){
        dispatch(actions.enterPressedInSimulatedReview(false, !!ownProps.presentation));
      } else if (ownProps.persistent){
        dispatch(actions.enterPressedInPersistentReview());
      } else {
        dispatch(actions.enterPressed());
      }
    },
    separateAnswerSelfScoreGiven: (selfScore) =>
      dispatch({
        type: 'SEPARATE_ANSWER_SELF_SCORE_GIVEN',
        payload: selfScore
      }),
    onRightAnswerGiven: (answer) => dispatch({ type: 'INLINED_ANSWER_GIVEN', payload: answer }),
    randomizeProblems: () => dispatch({ type: 'RANDOMIZE_PROBLEMS' }),
    switchQuestionAndAnswer: () => dispatch({ type: 'SWITCH_QUESTION_AND_ANSWER' }),

    MyActions: dispatch(MyDuck.getActions),
    SettingsActions: SettingsDuck.getActions(dispatch),
    ignoreCurrentFlashcard: () => dispatch(actions.ignoreCurrentFlashcard()),
    updateCurrentProblem: (problem) => dispatch(actions.updateCurrentProblem(problem))
  })
)(Page_courses_id_review));
