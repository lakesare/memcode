import orFalse from '~/services/orFalse';
import api from '~/api';
import offlineApi from '~/services/offline/offlineApi';
import FailedFlashcardsDuck from '~/ducks/FailedFlashcardsDuck';

import { Link } from 'react-router';
import withRouter from '~/services/withRouter';
import disableOnSpeRequest from '~/services/disableOnSpeRequest';
import StandardTooltip from '~/components/StandardTooltip';
import TogglerAndModal from '~/components/TogglerAndModal';
import CourseModal from './CourseModal';
import LearningSettingsModal from './LearningSettingsModal';
import MakeAllDueModal from './MakeAllDueModal';
import ImportExportModal from '~/appComponents/ImportExportModal';
import EditFlashcardModal from '~/appComponents/EditFlashcardModal';
import DeleteFlashcardModal from '~/appComponents/DeleteFlashcardModal';
import Icon from '~/components/Icon';
import testDriveProgress from '~/services/testDriveProgress';
import SignInButtons from '~/appComponents/SignInButtons';

class CuilButtons extends React.Component {
  static propTypes = {
    history: PropTypes.object.isRequired,
    currentUser: orFalse(PropTypes.object).isRequired,

    nOfProblemsToLearn: PropTypes.number.isRequired,
    nOfProblemsToReview: PropTypes.number.isRequired,
    nOfFailedProblems: PropTypes.number.isRequired,
    repetitionsDue: PropTypes.number,
    courseDto: PropTypes.shape({
      course: PropTypes.object.isRequired,
      amountOfProblems: PropTypes.number.isRequired,
      courseUserIsLearning: PropTypes.object
    }).isRequired,
    author: PropTypes.object,
    coauthors: PropTypes.array,

    apiStartLearning: PropTypes.func.isRequired,
    apiStopLearning: PropTypes.func.isRequired,
    apiResumeLearning: PropTypes.func.isRequired,
    MyActions: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired,
    Settings: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired,
    currentProblem: PropTypes.object,
    updateCurrentProblem: PropTypes.func,
    ignoreCurrentFlashcard: PropTypes.func,
    type: PropTypes.string.isRequired,
    canIEditCourse: PropTypes.bool,
    restartReview: PropTypes.func,
    restartFailedReview: PropTypes.func,
    onProblemsImported: PropTypes.func,
    uiUpdateCourse: PropTypes.func
  }

  state = {
    speDuplicate: {},
  }

  constructor(props) {
    super(props);
    this.tippyInstance = null;
  }

  closeDropdown = () => {
    if (this.tippyInstance) {
      this.tippyInstance.hide();
    }
  }

  renderStartLearningButton = () =>
    <button className="button -orange start-learning-button" type="button" onClick={this.props.apiStartLearning}>
      Start Learning
    </button>

  renderResumeLearningButton = () =>
    <button className="button -orange resume-learning-button" type="button" onClick={this.props.apiResumeLearning}>
      Resume Learning
    </button>

  apiDuplicateCourse = () =>
    api.post.CourseApi.duplicate(
      (spe) => this.setState({ speDuplicate: spe }),
      { courseId: this.props.courseDto.course.id }
    )
      .then((payload) => {
        // stuff needs to be refetched, as history.push() doesn't trigger a rerender
        this.props.MyActions.apiGetCourses();
        this.props.history.push(`/courses/${payload.courseId}`);
      })

  ifCourseIsLearnedAndActive = () => {
    // this.props.My.speCourses.status === 'request'
    const cuil = this.props.courseDto.courseUserIsLearning;
    return cuil && cuil.active;
  }

  ifReviewMode = () => this.props.type === 'review'

  // [claude comment] focusing on a course replaces the focus on a folder (Settings.focusedFolderId)
  toggleFocus = () => {
    const courseId = this.props.courseDto.course.id;
    this.props.SettingsActions.updateSetting('focusedFolderId', null);
    this.props.SettingsActions.updateSetting('focusedCourseId', this.props.Settings.focusedCourseId === courseId ? null : courseId);
    this.closeDropdown();
  }

  renderLearnButton = () =>
    <Link
      to={`/courses/${this.props.courseDto.course.id}/learn`}
      className="button -to-learn"
    >LEARN ({this.props.nOfProblemsToLearn})</Link>

  // You have ${this.props.nOfProblemsToReview} flashcards to repeat! Click here, and try to recall the answers to your flashcards.
  // [claude comment] on the review page itself a <Link/> goes nowhere - react-router won't remount the route it is already on - so catching up on a fixed-interval course would leave you stuck on "you successfully reviewed this course"
  renderReviewButton = () =>
    this.props.restartReview ?
      <button
        type="button"
        className="button -to-review"
        onClick={this.props.restartReview}
      >REVIEW ({this.props.nOfProblemsToReview})</button> :
      <Link
        to={`/courses/${this.props.courseDto.course.id}/review`}
        className="button -to-review"
      >REVIEW ({this.props.nOfProblemsToReview})</Link>

  // [claude comment] the pile of flashcards you got wrong, counted in this browser alone (~/ducks/FailedFlashcardsDuck) - a button on the failed review page itself, since react-router won't remount the route it is already on
  renderFailedButton = () =>
    this.props.restartFailedReview ?
      <button
        type="button"
        className="button -to-failed"
        onClick={this.props.restartFailedReview}
      >FAILED ({this.props.nOfFailedProblems})</button> :
      <Link
        to={`/courses/${this.props.courseDto.course.id}/review/failed`}
        className="button -to-failed"
      >FAILED ({this.props.nOfFailedProblems})</Link>

  // [claude comment] signed out, a test drive works as learning a course does: TEST DRIVE (n) opens its learn page and is LEARN (n) from then on, REVIEW (n) reviews the learned flashcards not answered yet, FAILED (n) drills the ones gotten wrong - all kept in this browser (testDriveProgress)
  renderTestDriveButtons = () => {
    const courseId = this.props.courseDto.course.id;
    const counts = this.props.testDrive ? this.props.testDrive : testDriveProgress.countsOf(courseId);
    const nToLearn = this.props.courseDto.amountOfProblems - counts.nLearned;
    const ifStarted = counts.nLearned > 0 || counts.nAnswered > 0 || counts.nFailed > 0;
    // [claude comment] outside the test drive (e.g. on the course page) starting over forgets it here and opens its learn page
    const startOver = this.props.restartReview ? this.props.restartReview : () => {
      testDriveProgress.clearAll(courseId);
      this.props.history.push(`/courses/${courseId}/test-drive/learn`);
    };
    return <>
      {
        !this.props.currentUser && counts.nAnswered > 0 &&
        <StandardTooltip
          width={270}
          tooltipEl={
            <div className="save-progress-tooltip">
              <p>
                {
                  counts.nAnswered === 1 ? 'Sign up, and Memcode keeps the 1 flashcard you\'ve answered and shows it to you again right before you\'d forget it.' :
                  `Sign up, and Memcode keeps the ${counts.nAnswered} flashcards you've answered and shows you each one again right before you'd forget it.`
                }
              </p>
              <div onClickCapture={() => testDriveProgress.keep(courseId)}>
                <SignInButtons text="Sign up with"/>
              </div>
            </div>
          }
          tooltipProps={{ interactive: true, trigger: 'click', placement: 'bottom-end', appendTo: () => document.body }}
        >
          <button type="button" className="save-progress-button">Save my progress</button>
        </StandardTooltip>
      }
      {
        ifStarted &&
        <button type="button" className="start-over-button" onClick={startOver}>Start over</button>
      }
      {
        counts.nFailed > 0 &&
        <Link to={`/courses/${courseId}/test-drive/failed`} className="button -to-failed">FAILED ({counts.nFailed})</Link>
      }
      {
        nToLearn > 0 &&
        <Link to={`/courses/${courseId}/test-drive/learn`} className="button -to-learn">{this.props.testDrive || ifStarted ? 'LEARN' : 'TEST DRIVE'} ({nToLearn})</Link>
      }
      {
        counts.nLeft > 0 &&
        <Link to={`/courses/${courseId}/test-drive`} className="button -to-review">REVIEW ({counts.nLeft})</Link>
      }
    </>;
  }

  // [claude comment] /courses/:id/presentation - the bar at the bottom shows how far the class is, this starts again
  renderPresentationButtons = () =>
    <div className="buttons">
      <div className="learn-and-review-buttons">
        <button type="button" className="start-over-button" onClick={this.props.restartReview}>Start over</button>
      </div>
    </div>

  renderRepetitionsDue = () =>
    <StandardTooltip
      tooltipEl={`You've missed some repetitions of this course - go through it ${this.props.repetitionsDue} times to catch up.`}
      tooltipProps={{ placement: 'bottom' }}
    >
      <div className="repetitions-due">&times;{this.props.repetitionsDue}</div>
    </StandardTooltip>

  renderDropdown = () =>
    <ul className="standard-tooltip-dropdown">
      {(!this.ifReviewMode() || !this.props.currentProblem) && <>
      {
        this.props.canIEditCourse &&
        <li className="mobile-only-edit-button">
          <CourseModal
            toggler={
              <button
                type="button"
                style={{ color: 'rgb(120, 175, 244)' }}
                onClick={this.closeDropdown}
              >
                <div className="text">Edit Course</div>
                <div className="comment -white">
                  Edit the course details and who can see it.
                </div>
              </button>
            }
            course={this.props.courseDto.course}
            uiUpdateCourse={this.props.uiUpdateCourse}
            MyActions={this.props.MyActions}
            author={this.props.author}
            coauthors={this.props.coauthors}
            amountOfProblems={this.props.courseDto.amountOfProblems}
            amountOfLearners={this.props.courseDto.amountOfLearners}
          />
        </li>
      }

      {
        this.props.canIEditCourse &&
        <li className="mobile-only-import-button">
          <ImportExportModal
            course={this.props.courseDto.course}
            MyActions={this.props.MyActions}
            onProblemsImported={this.props.onProblemsImported}
            toggler={
              <button
                type="button"
                style={{ color: 'rgb(120, 175, 244)' }}
                onClick={this.closeDropdown}
              >
                <div className="text">Import/Export</div>
                <div className="comment -white">
                  Import flashcards from Anki or text.
                </div>
              </button>
            }
          />
        </li>
      }
      {
        this.ifCourseIsLearnedAndActive() &&
        <li>
          <LearningSettingsModal
            toggler={
              <button
                type="button"
                style={{ color: 'rgb(120, 175, 244)' }}
                onClick={this.closeDropdown}
              >
                <div className="text">Learning Settings</div>
                <div className="comment -white">
                  Choose how you want to review this course.
                </div>
              </button>
            }
            courseUserIsLearning={this.props.courseDto.courseUserIsLearning}
            MyActions={this.props.MyActions}
          />
        </li>
      }

      {
        this.ifCourseIsLearnedAndActive() &&
        <li>
          <button
            type="button"
            onClick={() => {
              const courseId = this.props.courseDto.course.id;
              const currentIds = this.props.Settings.pinnedCourseIds;
              const isPinned = currentIds.includes(courseId);
              if (isPinned) {
                this.props.SettingsActions.removePinnedCourse(courseId, currentIds);
              } else {
                this.props.SettingsActions.addPinnedCourse(courseId, currentIds);
              }
              this.closeDropdown();
            }}
            style={{ color: 'rgb(247, 54, 54)' }}
          >
            <div className="text">
              {
                this.props.Settings.pinnedCourseIds.includes(this.props.courseDto.course.id) ?
                  'Unpin' : 'Pin'
              }
            </div>
            <div className="comment -white">
              Pin your course to see it in the header.
            </div>
          </button>
        </li>
      }

      {
        this.ifCourseIsLearnedAndActive() &&
        <li>
          <button type="button" onClick={this.toggleFocus}>
            <div className="text">{this.props.Settings.focusedCourseId === this.props.courseDto.course.id ? 'Unfocus' : 'Focus'}</div>
            <div className="comment -white">
              {
                this.props.Settings.focusedCourseId === this.props.courseDto.course.id ?
                  'Show all your courses in the header and its review count again.' :
                  'Show only this course in the header and its review count.'
              }
            </div>
          </button>
        </li>
      }

      {
        this.props.courseDto.amountOfProblems > 0 && !this.ifCourseIsLearnedAndActive() &&
        <li>
          <Link
            to={`/courses/${this.props.courseDto.course.id}/test-drive`}
            style={{ color: 'rgb(236, 236, 133)' }}
            onClick={this.closeDropdown}
          >
            <div className="text">Test Drive</div>
            <div className="comment -white">
              Review all flashcards of this course (results won't be recorded).
            </div>
          </Link>
        </li>
      }

      {
        this.props.courseDto.amountOfProblems > 0 &&
        <li>
          <Link
            to={`/courses/${this.props.courseDto.course.id}/presentation`}
            style={{ color: 'rgb(236, 236, 133)' }}
            onClick={this.closeDropdown}
          >
            <div className="text">Present</div>
            <div className="comment -white">
              Go through the flashcards in front of a class - nothing is recorded.
            </div>
          </Link>
        </li>
      }

      {
        false &&
        this.props.courseDto.amountOfProblems > 0 && this.ifCourseIsLearnedAndActive() &&
        <li>
          <Link
            to={`/courses/${this.props.courseDto.course.id}/review/persistent`}
            style={{ color: 'rgb(236, 236, 133)' }}
            onClick={this.closeDropdown}
          >
            <div className="text">Review All</div>
            <div className="comment -white">
              Review all the flashcards you learned without waiting for their due time.
            </div>
          </Link>
        </li>
      }

      {
        this.props.courseDto.amountOfProblems > 0 && this.ifCourseIsLearnedAndActive() &&
        <li>
          <MakeAllDueModal
            courseUserIsLearning={this.props.courseDto.courseUserIsLearning}
            MyActions={this.props.MyActions}
            toggler={
              <button
                type="button"
                style={{ color: 'rgb(219, 119, 67)' }}
                onClick={this.closeDropdown}
              >
                <div className="text">Make All Flashcards Due</div>
                <div className="comment -white">
                  Bring every flashcard you learned back into the review pile right now.
                </div>
              </button>
            }
          />
        </li>
      }

      {
        this.ifCourseIsLearnedAndActive() &&
        <li>
          <TogglerAndModal
            toggler={
              <button
                type="button"
                style={{ color: 'rgb(219, 219, 216)' }}
                onClick={this.closeDropdown}
              >
                <div className="text">Print</div>
                <div className="comment -white">
                  Open a page suitable for printing the flashcards.
                </div>
              </button>
            }
          >{(closeModal) =>
            <section className="standard-modal standard-modal--sm">
              <div className="standard-modal__header">
                <h2 className="standard-modal__title">Print</h2>
              </div>

              <div className="standard-modal__main">
                <section className="buttons" style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                  <Link
                    to={`/courses/${this.props.courseDto.course.id}/print-due`}
                    target="_blank"
                    className="button -white"
                    onClick={closeModal}
                  >
                    Print Due Flashcards
                  </Link>
                  <Link
                    to={`/courses/${this.props.courseDto.course.id}/print-learned`}
                    target="_blank"
                    className="button -white"
                    onClick={closeModal}
                  >
                    Print All Learned Flashcards
                  </Link>
                  <Link
                    to={`/courses/${this.props.courseDto.course.id}/print`}
                    target="_blank"
                    className="button -white"
                    onClick={closeModal}
                  >
                    Print All Flashcards
                  </Link>
                </section>
              </div>
            </section>
          }</TogglerAndModal>
        </li>
      }

      {
        this.ifCourseIsLearnedAndActive() &&
        <li>
          <button
            type="button"
            onClick={() => {
              this.props.apiStopLearning();
              this.closeDropdown();
            }}
            style={{ color: 'rgb(252, 126, 126)' }}
          >
            <div className="text">Stop Learning</div>
            <div className="comment -white">
              You won't be asked to review flashcards from this course again.
            </div>
          </button>
        </li>
      }

      {
        this.props.courseDto.course.userId !== this.props.currentUser.id &&
        <li>
          <button
            type="button"
            onClick={() => {
              this.apiDuplicateCourse();
              this.closeDropdown();
            }}
            style={{ color: 'rgb(120, 175, 244)', ...disableOnSpeRequest(this.state.speDuplicate) }}
          >
            <div className="text">Duplicate</div>
            <div className="comment -white">
              Make your own private copy of this course.
            </div>
          </button>
        </li>
      }
      </>}

      {
        this.props.currentProblem &&
        this.props.canIEditCourse &&
        <li>
          <EditFlashcardModal
            problem={this.props.currentProblem}
            onSaved={this.props.updateCurrentProblem}
            toggler={
              <button
                type="button"
                style={{ color: 'rgb(120, 175, 244)' }}
                onClick={this.closeDropdown}
              >
                <div className="text">Edit</div>
                <div className="comment -white">
                  Edit this flashcard
                </div>
              </button>
            }
          />
        </li>
      }

      {
        this.props.currentProblem &&
        <li>
          <button
            type="button"
            onClick={() => {
              this.props.MyActions.ignoreProblem(this.props.courseDto.course.id, this.props.currentProblem.id);
              this.props.ignoreCurrentFlashcard();
              offlineApi.ProblemUserIsLearningApi.ignoreAlreadyLearnedProblem(false, { problemId: this.props.currentProblem.id, cuilId: this.props.courseDto.courseUserIsLearning.id }, { courseId: this.props.courseDto.course.id });
              this.closeDropdown();
            }}
            style={{ color: 'rgb(120, 175, 244)' }}
          >
            <div className="text">Ignore</div>
            <div className="comment -white">
              Ignore this flashcard
            </div>
          </button>
        </li>
      }

      {
        this.props.currentProblem &&
        <li>
          <button
            type="button"
            onClick={() => {
              this.props.MyActions.unlearnUnignoreProblem(this.props.courseDto.course.id, this.props.currentProblem.id);
              this.props.ignoreCurrentFlashcard();
              offlineApi.ProblemUserIsLearningApi.unlearnAlreadyLearnedProblem(false, { problemId: this.props.currentProblem.id, cuilId: this.props.courseDto.courseUserIsLearning.id }, { courseId: this.props.courseDto.course.id });
              this.closeDropdown();
            }}
            style={{ color: 'rgb(120, 175, 244)' }}
          >
            <div className="text">Unlearn</div>
            <div className="comment -white">
              Unlearn this flashcard
            </div>
          </button>
        </li>
      }

      {
        this.props.currentProblem &&
        this.props.canIEditCourse &&
        <li>
          <DeleteFlashcardModal
            courseId={this.props.courseDto.course.id}
            problemIds={[this.props.currentProblem.id]}
            onDelete={() => {
              this.props.MyActions.deleteProblem(this.props.courseDto.course.id, this.props.currentProblem.id);
              this.props.ignoreCurrentFlashcard();
            }}
            toggler={
              <button
                type="button"
                style={{ color: 'rgb(252, 126, 126)' }}
                onClick={this.closeDropdown}
              >
                <div className="text">Delete</div>
                <div className="comment -white">
                  Permanently delete this flashcard
                </div>
              </button>
            }
          />
        </li>
      }
    </ul>

  render = () =>
    this.props.testDrive && this.props.testDrive.ifPresentation ?
      this.renderPresentationButtons() :
    this.props.currentUser && !this.props.testDrive ?
      <div className="buttons">
        <section className="start-stop-or-resume-learning-course">
          {
            !this.props.courseDto.courseUserIsLearning &&
            this.renderStartLearningButton()
          }
          {
            this.props.courseDto.courseUserIsLearning && !this.props.courseDto.courseUserIsLearning.active &&
            this.renderResumeLearningButton()
          }
        </section>

        <div className="learn-and-review-buttons">
          {
            this.props.courseDto.courseUserIsLearning &&
            this.props.nOfFailedProblems > 0 &&
            this.renderFailedButton()
          }

          {
            this.props.courseDto.courseUserIsLearning &&
            this.props.nOfProblemsToLearn > 0 &&
            this.renderLearnButton()
          }

          {
            this.props.courseDto.courseUserIsLearning &&
            this.props.nOfProblemsToReview > 0 &&
            this.props.repetitionsDue > 1 &&
            this.renderRepetitionsDue()
          }

          {
            this.props.courseDto.courseUserIsLearning &&
            this.props.nOfProblemsToReview > 0 &&
            this.renderReviewButton()
          }

          <StandardTooltip
            tooltipEl={this.renderDropdown()}
            tooltipProps={{
              interactive: true,
              placement: 'bottom-end',
              trigger: 'click',
              onCreate: (instance) => {
                this.tippyInstance = instance;
              }
            }}
          >
            <button type="button" className="button more-button">
              <Icon name="more_vert"/>
            </button>
          </StandardTooltip>
        </div>
      </div> :
      <div className="buttons">
        <div className="learn-and-review-buttons">
          {this.renderTestDriveButtons()}
        </div>
      </div>
}

export default withRouter(connect(
  (state, ownProps) => ({
    nOfFailedProblems: FailedFlashcardsDuck.getProblemIds(
      state.global.FailedFlashcards, ownProps.courseDto.course.id
    ).length
  })
)(CuilButtons));
