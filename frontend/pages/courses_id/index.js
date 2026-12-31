import orFalse from '~/services/orFalse';
import _update from 'lodash/update';
import injectFromOldToNewIndex from '~/services/injectFromOldToNewIndex';

import api from '~/api';
import withOfflineFallback from '~/services/offline/withOfflineFallback';
import offlineFallbacks from '~/services/offline/fallbacks';
import tempIds from '~/services/offline/tempIds';
import offlineApi from '~/services/offline/offlineApi';
import Roles from '~/services/Roles';
import MyModel from '~/models/MyModel';

import { DragDropContext, Droppable } from '@hello-pangea/dnd';
import { Link } from 'react-router';
import Main from '~/appComponents/Main';
import LockedNotice from '~/appComponents/LockedNotice';
import Loading from '~/components/Loading';
import Problem from '~/components/Problem';
import CourseActions from '~/components/CourseActions';
import OldProblem from './components/OldProblem';
import NewProblem from './components/NewProblem';
import FlashcardStatus from './components/FlashcardStatus';
// import { Cheatsheet } from './components/Cheatsheet';
// import { Instructions } from './components/Instructions';

import css from './index.scss';

import MyDuck from '~/ducks/MyDuck';
import SettingsDuck from '~/ducks/SettingsDuck';
import withRouter from '~/services/withRouter';

class Page_courses_id extends React.Component {
  static propTypes = {
    courseId: PropTypes.number.isRequired,
    currentUser: orFalse(PropTypes.object).isRequired,
    MyActions: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired,
    Settings: PropTypes.object.isRequired
  }

  state = {
    speGetProblems: {},
    idsOfCheckedProblems: [],
    lastClickedIndex: null,
    isShiftPressed: false,
    hoveredIndex: null
  }

  componentDidMount = () => {
    this.apiGetPage();

    // Add global keyboard event listeners for shift key tracking
    document.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('keyup', this.handleKeyUp);
  }

  componentWillUnmount = () => {
    // Clean up global keyboard event listeners
    document.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('keyup', this.handleKeyUp);
  }

  componentDidUpdate = (prevProps) => {
    if (prevProps.courseId !== this.props.courseId) {
      this.apiGetPage();
    }
  }

  handleKeyDown = (event) => {
    if (event.key === 'Shift' && !this.state.isShiftPressed) {
      this.setState({ isShiftPressed: true });
    }
  }

  handleKeyUp = (event) => {
    if (event.key === 'Shift' && this.state.isShiftPressed) {
      this.setState({ isShiftPressed: false, hoveredIndex: null });
    }
  }

  setHoveredIndex = (index) => {
    this.setState({ hoveredIndex: index });
  }

  apiGetPage = () => {
    const courseId = this.props.courseId;
    withOfflineFallback(
      (spe) => this.setState({ speGetProblems: spe }),
      (dispatchSpe) => api.get.PageApi.getCoursePage(dispatchSpe, { courseId }),
      () => offlineFallbacks.getCoursePage(courseId),
      { ifOnlyOffline: tempIds.isTempId(courseId) }
    );
    this.props.MyActions.apiGetCourseForActions(this.props.courseId);
  }

  uiAddOptimisticProblem = (optimisticProblem) => {
    this.setState({
      speGetProblems:
      _update(this.state.speGetProblems, `payload.problems`,
        (problems) => [...problems, optimisticProblem]
      )
    });
  }

  uiAddOptimisticCopy = (optimisticProblem, originalId) => {
    this.setState({
      speGetProblems:
      _update(this.state.speGetProblems, `payload.problems`,
        (problems) => {
          const index = problems.findIndex((problem) => problem.id === originalId);
          return [...problems.slice(0, index + 1), optimisticProblem, ...problems.slice(index + 1)];
        }
      )
    });
  }

  // [claude comment] the server puts a new flashcard last, so the copy gets its place next to the original by a reorder, and is checked so it stands out
  uiUpdateOptimisticCopyIntoOld = (optimisticId, createdProblem) => {
    const problems = this.state.speGetProblems.payload.problems;
    const index = problems.findIndex((problem) => problem._optimistic_id === optimisticId);
    this.uiUpdateOptimisticProblemIntoOld(optimisticId, createdProblem);
    const displayIndex = this.props.Settings.flashcardOrder ? problems.length - 1 - index : index;
    this.setState({ idsOfCheckedProblems: [createdProblem.id], lastClickedIndex: displayIndex }, this.apiReorderProblems);
  }

  uiUpdateOptimisticProblemIntoOld = (optimisticId, createdProblem) => {
    const index = this.state.speGetProblems.payload.problems.findIndex(
      (problem) => problem._optimistic_id === optimisticId
    );

    this.setState({
      speGetProblems:
      _update(this.state.speGetProblems, `payload.problems[${index}]`, () => createdProblem)
    });

    this.props.MyActions.createProblem(this.props.courseId, createdProblem.id);
  }

  updateOldProblem = (updatedProblem) => {
    const index = this.state.speGetProblems.payload.problems.findIndex(
      (problem) => problem.id === updatedProblem.id
    );

    this.setState({
      speGetProblems:
      _update(this.state.speGetProblems, `payload.problems[${index}]`, () => updatedProblem)
    });
  }

  removeOldProblem = (problemId) => {
    this.setState({
      speGetProblems:
      _update(this.state.speGetProblems, `payload.problems`,
        (problems) => problems.filter((problem) => problem.id !== problemId)
      ),
      idsOfCheckedProblems: this.state.idsOfCheckedProblems.filter((id) => id !== problemId)
    });
    this.props.MyActions.deleteProblem(this.props.courseId, problemId);
  }

  // TODO is performance ok, are we not dying?
  uiRemoveOldProblems = (problemIds) => {
    this.setState({
      speGetProblems:
      _update(this.state.speGetProblems, `payload.problems`,
        (problems) => problems.filter((problem) => !problemIds.includes(problem.id))
      ),
      idsOfCheckedProblems: []
    });

    problemIds.forEach((problemId) => {
      this.props.MyActions.deleteProblem(this.props.courseId, problemId);
    });
  }

  apiReorderProblems = () =>
    offlineApi.ProblemApi.reorder(
      false,
      this.state.speGetProblems.payload.problems.map((problem, index) => ({
        id: problem.id,
        position: index + 1
      })),
      { courseId: this.props.courseId }
    )

  onDragEnd = (result) => {
    // if dropped outside the list
    if (!result.destination) {
      return;
    }

    const from = result.source.index;
    const to = result.destination.index;

    this.setState({
      speGetProblems:
      _update(this.state.speGetProblems, `payload.problems`,
        (problems) => injectFromOldToNewIndex(problems, from, to, { direction: this.props.Settings.flashcardOrder })
      )
    }, this.apiReorderProblems);
  }

  // null - we don't learn this course, so there is no status to show, false - not learned yet
  findPuil = (problemId) => {
    const payload = this.state.speGetProblems.payload;
    if (!payload || !payload.ifLearningCourse) {
      return null;
    } else {
      const puil = payload.problemUserIsLearnings.find((one) => one.problemId === problemId);
      return puil ? puil : false;
    }
  }

  removePuil = (problemId) => {
    this.setState({
      speGetProblems:
      _update(this.state.speGetProblems, `payload.problemUserIsLearnings`,
        (puils) => puils.filter((puil) => puil.problemId !== problemId)
      )
    });
  }

  setLastClickedIndex = (index) => {
    this.setState({ lastClickedIndex: index });
  }

  // [claude comment] the same array as long as what it's made of is the same, so OldProblem.shouldComponentUpdate can skip the flashcards that didn't change
  getCreatedCoursesForSelect = () => {
    const inputs = [this.props.My.courses, this.props.My.courseFolders, this.props.My.coursePlacements, this.props.Settings.focusedFolderId, this.props.courseId];
    if (!this.createdCoursesForSelectInputs || inputs.some((input, index) => input !== this.createdCoursesForSelectInputs[index])) {
      this.createdCoursesForSelectInputs = inputs;
      this.createdCoursesForSelect = this.computeCreatedCoursesForSelect();
    }
    return this.createdCoursesForSelect;
  }

  // [claude comment] OldProblem and its Checkbox only read ids and positions from problems, so the array is kept while just the content of a flashcard changes
  getProblemsInOrder = (problems) => {
    const key = problems.map((problem) => (problem._optimistic_id ? `optimistic-${problem._optimistic_id}` : problem.id)).join(',');
    if (key !== this.problemsInOrderKey) {
      this.problemsInOrderKey = key;
      this.problemsInOrder = problems;
    }
    return this.problemsInOrder;
  }

  computeCreatedCoursesForSelect = () => {
    const createdCourseDtos = this.props.My.courses
      .filter((courseDto) => {
        const ifAuthor = courseDto.course.user_id === this.props.currentUser.id;
        const ifCurrentCourse = courseDto.course.id === this.props.courseId;
        return ifAuthor && !ifCurrentCourse;
      });
    const focusedCourseDtos = MyModel.filterCoursesByFolder(createdCourseDtos, this.props.Settings.focusedFolderId, this.props.My);
    const unfocusedCourseDtos = createdCourseDtos.filter((courseDto) => !focusedCourseDtos.includes(courseDto));
    return [...focusedCourseDtos, ...unfocusedCourseDtos]
      .map((courseDto) => ({ value: courseDto.course.id, label: courseDto.course.title }));
  }

  renderOldProblemsToEdit = () => {
    const createdCoursesForSelect = this.getCreatedCoursesForSelect();

    return <Loading spe={this.state.speGetProblems} enabledStatuses={['success', 'failure']}>{({ problems }) => {
      const displayOrderedProblems = !this.props.Settings.flashcardOrder ? problems : problems.slice(0).reverse();
      const problemsInOrder = this.getProblemsInOrder(displayOrderedProblems);

      return <DragDropContext onDragEnd={this.onDragEnd}>
        <Droppable droppableId="problems">{(provided) =>
          <section
            {...provided.droppableProps}
            ref={provided.innerRef}
            className="problems"
          >
            {displayOrderedProblems.map((problem, index) =>
              <OldProblem
                key={problem._optimistic_id ? problem._optimistic_id : problem.id}
                problem={problem}
                index={index}
                updateOldProblem={this.updateOldProblem}
                problems={problemsInOrder}
                idsOfCheckedProblems={this.state.idsOfCheckedProblems}
                updateIdsOfCheckedProblems={(ids) => this.setState({ idsOfCheckedProblems: ids })}
                uiRemoveOldProblems={this.uiRemoveOldProblems}
                createdCoursesForSelect={createdCoursesForSelect}
                flashcardOrder={this.props.Settings.flashcardOrder}
                lastClickedIndex={this.state.lastClickedIndex}
                setLastClickedIndex={this.setLastClickedIndex}
                uiAddOptimisticCopy={this.uiAddOptimisticCopy}
                uiUpdateOptimisticCopyIntoOld={this.uiUpdateOptimisticCopyIntoOld}
                isShiftPressed={this.state.isShiftPressed}
                hoveredIndex={this.state.hoveredIndex}
                setHoveredIndex={this.setHoveredIndex}
                puil={this.findPuil(problem.id)}
                removePuil={this.removePuil}
              />
            )}
            {provided.placeholder}
          </section>
        }</Droppable>
      </DragDropContext>;
    }}</Loading>;
  }

  renderNewProblemToEdit = () => {
    const spe = this.state.speGetProblems;
    const index = spe.status === 'success' ? spe.payload.problems.length + 1 : null;

    return <NewProblem
      index={index}
      courseId={this.props.courseId}
      uiAddOptimisticProblem={this.uiAddOptimisticProblem}
      uiUpdateOptimisticProblemIntoOld={this.uiUpdateOptimisticProblemIntoOld}
    />;
  }

  renderEditProblems = () =>
    <div className={css.edit}>
      <div className={`container problems-container ${this.props.Settings.flashcardOrder ? '-newest-first' : ''} ${this.state.idsOfCheckedProblems.length === 0 ? '-there-are-no-checked-problems' : 'there-are-checked-problems'}`}>
        {
          this.props.Settings.flashcardOrder &&
          this.renderNewProblemToEdit()
        }
        {this.renderOldProblemsToEdit()}
        {
          !this.props.Settings.flashcardOrder &&
          this.renderNewProblemToEdit()
        }
      </div>
    </div>

  renderShowProblems = () =>
    <div className={`container ${css.view}`}>
      <Loading spe={this.state.speGetProblems}>{({ problems }) =>
        <section className="problems">
          {problems.map((problem, index) =>
            <div key={problem.id} className="problem-wrapper">
              <div className="index">{index + 1}</div>
              <Problem
                mode="show"
                problemContent={problem.content}
                problemType={problem.type}
              />
              <FlashcardStatus
                courseId={this.props.courseId}
                problemId={problem.id}
                puil={this.findPuil(problem.id)}
                removePuil={this.removePuil}
              />
            </div>
          )}
        </section>
      }</Loading>
    </div>

  // [claude comment] 'private' or 'missing' when the course can't be shown to the viewer - from the reasons mustBeAbleToReadCourse (backend/services/auth.js) gives
  courseNotice = () => {
    const spe = this.state.speGetProblems;
    if (spe.status !== 'failure') {
      return null;
    } else if (spe.error === 'Course not found') {
      return 'missing';
    } else if (spe.error === 'Authentication required' || spe.error === 'You do not have permission to access this course') {
      return 'private';
    } else {
      return null;
    }
  }

  renderCourseNotice = (notice) =>
    <div className={`container ${css.notice}`}>
      <LockedNotice title={notice === 'private' ? 'This course is private' : 'This course doesn\'t exist anymore'}>
        {notice === 'private' ? 'Its author keeps it to themselves for now.' : 'It may have been deleted.'}
        {notice === 'private' && !this.props.currentUser && ' If it\'s yours, sign in to see it.'}
        {' '}<Link to="/courses">Browse public courses →</Link>
      </LockedNotice>
    </div>

  renderCourse = () =>
    <Main dontLinkToLearnOrReview={this.props.courseId}>
      <CourseActions
        courseId={this.props.courseId}
        currentUser={this.props.currentUser}
        type="editOrShow"
        My={this.props.My}
        Settings={this.props.Settings}
        MyActions={this.props.MyActions}
        SettingsActions={this.props.SettingsActions}
        onProblemsImported={this.apiGetPage}
      />

      <Loading spe={this.props.My.speCourseForActions}>{({ course, coauthors }) =>
        Roles.canIEditCourse({ currentUser: this.props.currentUser, course, coauthors }) ?
          this.renderEditProblems() :
          this.renderShowProblems()
      }</Loading>
    </Main>

  render = () => {
    const notice = this.courseNotice();
    if (notice) {
      return <Main>{this.renderCourseNotice(notice)}</Main>;
    } else {
      return this.renderCourse();
    }
  }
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
)(Page_courses_id));
