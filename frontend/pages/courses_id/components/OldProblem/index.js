import _ from 'lodash';
import offlineApi from '~/services/offline/offlineApi';
import hashProblem from '~/../services/hashProblem';
import orFalse from '~/services/orFalse';
import isProblemContentTheSame from '~/services/isProblemContentTheSame';

import { Draggable } from '@hello-pangea/dnd';

import Problem from '~/components/Problem';
import Checkbox from './components/Checkbox';
import FlashcardStatus from '../FlashcardStatus';
import DeleteFlashcardModal from '~/appComponents/DeleteFlashcardModal';
import ExportFlashcardsModal from './components/ExportFlashcardsModal';
import switchType from '../services/switchType';

import css from './index.scss';

class OldProblem extends React.Component {
  static propTypes = {
    problem: PropTypes.object.isRequired,
    index: PropTypes.number.isRequired,
    updateOldProblem: PropTypes.func.isRequired,
    problems: PropTypes.array.isRequired,
    idsOfCheckedProblems: PropTypes.array.isRequired,
    updateIdsOfCheckedProblems: PropTypes.func.isRequired,
    uiRemoveOldProblems: PropTypes.func.isRequired,
    createdCoursesForSelect: PropTypes.array.isRequired,
    flashcardOrder: PropTypes.bool.isRequired,
    lastClickedIndex: PropTypes.number,
    setLastClickedIndex: PropTypes.func.isRequired,
    uiAddOptimisticProblem: PropTypes.func.isRequired,
    uiUpdateOptimisticProblemIntoOld: PropTypes.func.isRequired,
    isShiftPressed: PropTypes.bool,
    hoveredIndex: PropTypes.number,
    setHoveredIndex: PropTypes.func,
    puil: orFalse(PropTypes.object),
    removePuil: PropTypes.func.isRequired
  }

  constructor(props) {
    super(props);
    this.uniqueId = _.uniqueId('OldProblem_');
    // [claude comment] the version the next save is an edit of - the server compares it with what it has, to warn when someone else's edit gets overwritten
    this.baseProblem = props.problem;
  }

  state = {
    speSave: {},
    mode: 'show',
    problemInApi: this.props.problem,
    firstFocus: false,
    secondFocus: false,
    uploadsPending: false,
    saveQueuedAfterUploads: false
  }

  // [claude comment] typing into one flashcard replaces the page's list of flashcards, so without this every flashcard re-renders on every keystroke - only the edited one has new props; the page keeps problems and createdCoursesForSelect the same arrays while typing
  // [claude comment] isShiftPressed and hoveredIndex only show (as the range preview of Checkbox) while some flashcards are checked - otherwise typing a capital letter would re-render all of them too
  shouldComponentUpdate = (nextProps, nextState) => {
    if (nextState !== this.state) return true;
    const ifRangePreviewShown = (props) => props.isShiftPressed && props.idsOfCheckedProblems.length > 0;
    const ignoredProps = ifRangePreviewShown(this.props) || ifRangePreviewShown(nextProps) ? [] : ['isShiftPressed', 'hoveredIndex'];
    return Object.keys(nextProps).some((key) =>
      typeof nextProps[key] !== 'function' && !ignoredProps.includes(key) && nextProps[key] !== this.props[key]
    );
  }

  // Change the mode to 'edit'
  componentDidMount = () => {
    this.editWhenNearlyVisible();
    document.addEventListener('keydown', this.saveOnCmdS, false);
    window.addEventListener('pagehide', this.saveOnLeavingThePage);
  }

  // [claude comment] clicking a <Link/> unmounts this flashcard without ever blurring its editor, so an unsaved edit is saved on the way out
  componentWillUnmount = () => {
    if (this.visibilityObserver) this.visibilityObserver.disconnect();
    document.removeEventListener('keydown', this.saveOnCmdS, false);
    window.removeEventListener('pagehide', this.saveOnLeavingThePage);
    if (this.didProblemContentChange()) {
      this.apiSave();
    }
  }

  // [claude comment] a flashcard gets its two editors only once it comes within a screen of the visible part of the page ('show' renders the same html without them) - hundreds of editors created at once make big courses unusable
  editWhenNearlyVisible = () => {
    const element = document.getElementById(this.uniqueId);
    if (!element) {
      this.setState({ mode: 'edit' });
      return;
    }
    this.visibilityObserver = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        this.visibilityObserver.disconnect();
        this.setState({ mode: 'edit' });
      }
    }, { rootMargin: '100% 0px' });
    this.visibilityObserver.observe(element);
  }

  // [claude comment] closing the tab kills an ordinary fetch mid-flight - keepalive is what lets this one outlive the page
  saveOnLeavingThePage = () => {
    if (this.didProblemContentChange() && !this.state.uploadsPending) {
      offlineApi.runOnPageHide(
        'ProblemApi', 'update',
        { id: this.props.problem.id, problem: this.props.problem, baseHash: hashProblem(this.baseProblem) },
        { courseId: this.props.problem.courseId }
      );
    }
  }

  saveOnCmdS = (event) => {
    // CTRL+S
    // metaKey catches cmd in mac, ctrlKey catches ctrl in ubuntas
    const cmdS = (event.ctrlKey || event.metaKey) && event.keyCode === 83;
    const esc = event.key === 'Escape';

    if (cmdS || esc) {
      event.preventDefault();
      if (this.ifFocusedInEditor()) {
        document.activeElement.blur();
        if (this.didProblemContentChange()) {
          event.preventDefault();
          this.apiSave();
        }
      }
    }
  }

  didProblemContentChange = () => {
    return !isProblemContentTheSame(this.state.problemInApi, this.props.problem);
  }

  apiSave = () => {
    // Prevent saving while uploads are ongoing to avoid data URLs in DB
    if (this.state.uploadsPending) {
      this.setState({ saveQueuedAfterUploads: true });
      return;
    }
    const savedProblem = this.props.problem;
    const baseHash = hashProblem(this.baseProblem);
    this.baseProblem = savedProblem;

    offlineApi.ProblemApi.update(
      (spe) => this.setState({ speSave: spe }),
      { id: savedProblem.id, problem: savedProblem, baseHash },
      { courseId: savedProblem.courseId }
    )
      .then(() => {
        setTimeout(() => {
          this.setState({ problemInApi: savedProblem, speSave: {} });
        }, 200);
      });
  }

  apiSwitchType = () => {
    const newType = this.props.problem.type == 'separateAnswer' ? 'inlinedAnswers' : 'separateAnswer';
    this.props.updateOldProblem({
      ...this.props.problem,
      content: switchType(this.props.problem.content, newType),
      type: newType
    });
    this.apiSave();
  }

  apiDuplicateFlashcard = () => {
    const optimisticId = _.uniqueId();

    const problemHash = {
      type:     this.props.problem.type,
      content:  this.props.problem.content,
      courseId: this.props.problem.courseId
    };
    this.props.uiAddOptimisticProblem({
      ...problemHash,
      _optimistic_id: optimisticId
    });

    offlineApi.ProblemApi.create(
      (spe) => this.setState({ speSave: spe }),
      { problem: problemHash }
    )
      .then((createdProblem) => {
        this.props.uiUpdateOptimisticProblemIntoOld(optimisticId, createdProblem);
      });
  }

  updateProblemContent = (problemContent) => {
    this.props.updateOldProblem({
      ...this.props.problem, content: problemContent
    });
  }

  ifNotOptimistic = () =>
    !this.props.problem._optimistic_id

  ifChecked = () =>
    this.props.idsOfCheckedProblems.includes(this.props.problem.id)

  ifLastChecked = () =>
    this.props.idsOfCheckedProblems[this.props.idsOfCheckedProblems.length - 1] === this.props.problem.id

  uiCheck = () => {
    if (!this.ifChecked()) {
      this.props.updateIdsOfCheckedProblems([...this.props.idsOfCheckedProblems, this.props.problem.id]);
    }
  }

  onFocusChange = () => {
    if (!this.ifFocusedInEditor()) {
      // If uploads are pending, do not save on blur yet; queue save instead
      if (this.state.uploadsPending) {
        this.setState({ saveQueuedAfterUploads: true });
      } else {
        this.apiSave();
      }
    }
  }

  ifFocusedInEditor = () => {
    if (!document.activeElement) return false;
    const wrapperEl = document.querySelector('#' + this.uniqueId);
    const focusingInThisEditor = wrapperEl && wrapperEl.contains(document.activeElement);
    return focusingInThisEditor;
  }

  getCheckboxIndex = () => {
    // The problems array is now correctly ordered for display, so index is already correct
    return this.props.index;
  }

  isContentEmpty = () => {
    const content = this.props.problem.content;
    return !content.explanation && !content.answer && !content.content;
  }

  renderButtons = () =>
    <section className={`flashcard-buttons ${this.isContentEmpty() ? '-empty' : ''}`}>
      <div className="first">
        {/* <button className="button" style={{ background: 'rgb(58, 116, 205)' }}>Draft</button> */}

        <ExportFlashcardsModal
          courseId={this.props.problem.courseId}
          toggler={<button type="button" tabIndex={-1} onClick={this.uiCheck} className="button export-button">Export</button>}
          uiRemoveOldProblems={this.props.uiRemoveOldProblems}
          idsOfCheckedProblems={this.props.idsOfCheckedProblems}
          createdCoursesForSelect={this.props.createdCoursesForSelect}
        />

        <DeleteFlashcardModal
          courseId={this.props.problem.courseId}
          problemIds={this.props.idsOfCheckedProblems}
          onDelete={() => {
            const ids = this.props.idsOfCheckedProblems;
            this.props.uiRemoveOldProblems(ids);
          }}
          toggler={<button type="button" tabIndex={-1} onClick={this.uiCheck} className="button delete-button">Delete</button>}
        />

        {
          this.props.idsOfCheckedProblems.length === 0 &&
          <button
            type="button"
            tabIndex={-1}
            className="button duplicate-button"
            onClick={this.apiDuplicateFlashcard}
          >Copy</button>
        }

        {
          this.props.idsOfCheckedProblems.length === 0 &&
          <button
            type="button"
            tabIndex={-1}
            className="button switch-type-button"
            onClick={this.apiSwitchType}
          >Type</button>
        }
      </div>

      {/* <div className="second"> */}
      {/*   <button className="button" style={{ background: 'rgb(29, 65, 104)' }}>Switch Type</button> */}
      {/*   <button className="button" style={{ background: 'rgb(143, 83, 138)' }}>Duplicate</button> */}
      {/*   <button className="button" style={{ background: 'rgb(42, 100, 76)' }}>Add New</button> */}
      {/* </div> */}
    </section>

  renderStatus = () =>
    <FlashcardStatus
      courseId={this.props.problem.courseId}
      problemId={this.props.problem.id}
      puil={this.props.puil}
      removePuil={this.props.removePuil}
    />

  onUploadStateChange = (pending) => {
    this.setState({ uploadsPending: pending }, () => {
      if (!pending && this.state.saveQueuedAfterUploads && this.didProblemContentChange()) {
        this.setState({ saveQueuedAfterUploads: false });
        this.apiSave();
      }
    });
  }

  render = () => (
    this.ifNotOptimistic() ?
      <Draggable draggableId={String(this.props.problem.id)} index={this.props.index}>{(provided) =>
        <div
          className={`old-problem-wrapper ${css['old-problem']} ${this.ifChecked() ? '-checked' : '-not-checked'} ${this.ifLastChecked() ? '-last-checked' : ''}`}
          id={this.uniqueId}
          ref={provided.innerRef}
          {...provided.draggableProps}
          style={provided.draggableProps.style}
        >
          <Problem
            mode={this.state.mode}
            problemContent={this.props.problem.content}
            updateProblemContent={this.updateProblemContent}
            problemType={this.props.problem.type}
            onFocusChange={this.onFocusChange}
            onUploadStateChange={this.onUploadStateChange}
          />

          <Checkbox
            id={this.props.problem.id}
            index={this.getCheckboxIndex()}
            problems={this.props.problems}
            idsOfCheckedProblems={this.props.idsOfCheckedProblems}
            updateIdsOfCheckedProblems={this.props.updateIdsOfCheckedProblems}
            apiSave={this.apiSave}
            ifChecked={this.ifChecked()}
            flashcardOrder={this.props.flashcardOrder}
            lastClickedIndex={this.props.lastClickedIndex}
            setLastClickedIndex={this.props.setLastClickedIndex}
            dragHandleProps={provided.dragHandleProps}
            isShiftPressed={this.props.isShiftPressed}
            hoveredIndex={this.props.hoveredIndex}
            setHoveredIndex={this.props.setHoveredIndex}
          />

          {this.renderStatus()}

          {this.renderButtons()}

          <section className="save-changes">
            {
              this.didProblemContentChange() &&
              <>
                <button
                  className={`button save-changes-button ${this.state.speSave.status === 'request' ? '-saving' : ''} ${this.state.speSave.status === 'success' ? '-just-saved' : ''} ${this.state.uploadsPending ? '-upload-pending' : ''}`}
                  type="button"
                  onClick={this.apiSave}
                  tabIndex={-1}
                  disabled={this.state.uploadsPending}
                >
                  {this.state.uploadsPending ? 'UPLOADING' : (this.state.speSave.status === 'success' ? 'SAVED' : 'SAVE')}
                </button>

                <div className="shortcut">
                  ⌘ + S
                </div>
              </>
            }
          </section>
        </div>
      }</Draggable> :
      <div className={`old-problem-wrapper ${css['old-problem']}`}>
        <Problem
          mode="show"
          problemContent={this.props.problem.content}
          problemType={this.props.problem.type}
        />

        <section className="checkbox">
          {this.getCheckboxIndex() + 1}
        </section>
      </div>
  )
}

export default OldProblem;
