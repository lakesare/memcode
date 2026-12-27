import offlineApi from '~/services/offline/offlineApi';
import CourseModel from '~/models/CourseModel';
import api from '~/api';
import MyDuck from '~/ducks/MyDuck';
import folderTree from '~/components/FolderTabs/folderTree';

import Loading from '~/components/Loading';
import FolderTabs from '~/components/FolderTabs';
import { TextInput, EditorTextarea } from '~/components/_standardForm';
import CourseCategoryFormLine from '~/appComponents/CourseCategoryFormLine';
import DeleteCourse from '../DeleteCourse';

import css from './index.scss';

class TabEditCourseDetails extends React.Component {
  static propTypes = {
    closeModal: PropTypes.func.isRequired,
    course: PropTypes.object.isRequired,
    uiUpdateCourse: PropTypes.func.isRequired,
    ifCanDelete: PropTypes.bool.isRequired,
    amountOfProblems: PropTypes.number,
    amountOfLearners: PropTypes.number,
    My: PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired
  }

  placedFolderId = () => {
    const folderId = this.props.My.coursePlacements[this.props.course.id];
    return folderId ? folderId : null;
  }

  savedFormState = () => ({
    title: this.props.course.title,
    description: this.props.course.description,
    courseCategoryId: this.props.course.courseCategoryId
  })

  state = {
    speSave: {},
    ifConfirmingDelete: false,
    formState: this.savedFormState(),
    // [claude comment] a new key makes a new description editor on Cancel - the old one would rewrite the restored html its own way, and that would count as a change
    editorKey: 0,
    formValidation: {},
    // [claude comment] null for no folder
    folderId: this.placedFolderId()
  }

  componentDidMount = () => {
    if (!this.props.My.courseFolders) this.props.MyActions.apiGetCourseFolders().then(() => this.setState({ folderId: this.placedFolderId() })).catch(() => {});
  }

  ifFolderChanged = () =>
    !!this.props.My.courseFolders && this.state.folderId !== this.placedFolderId()

  ifChanged = () => {
    const { formState } = this.state;
    const { course } = this.props;
    return formState.title !== course.title ||
      formState.description !== course.description ||
      String(formState.courseCategoryId) !== String(course.courseCategoryId) ||
      this.ifFolderChanged();
  }

  cancel = () => this.setState({
    formState: this.savedFormState(),
    formValidation: {},
    folderId: this.placedFolderId(),
    speSave: {},
    editorKey: this.state.editorKey + 1
  })

  // [claude comment] the folder is the user's own (each user puts courses into their own folders), saved apart from the course
  apiPlaceCourse = () => {
    const folderId = this.state.folderId;
    if (!this.ifFolderChanged()) return Promise.resolve();
    return api.post.CourseFolderApi.placeCourses(false, { placements: [{ courseId: this.props.course.id, folderId }] })
      .then(() => this.props.MyActions.setCourseFolders(this.props.My.courseFolders, { ...this.props.My.coursePlacements, [this.props.course.id]: folderId }));
  }

  // [claude comment] whether the course is public is set in the Sharing tab - saved as it is now
  apiUpdateCourse = (event) => {
    event.preventDefault();
    if (this.state.speSave.status === 'request') return;
    const course = { ...this.state.formState, ifPublic: this.props.course.ifPublic === true || this.props.course.ifPublic === 'true' };
    const formValidation = CourseModel.validateForm(course);
    if (formValidation === true) {
      offlineApi.CourseApi.updateCourse(
        (spe) => this.setState({ speSave: spe }),
        { courseId: this.props.course.id, course },
        { courseId: this.props.course.id }
      )
        .then(this.props.uiUpdateCourse)
        .then(this.apiPlaceCourse)
        .then(() => this.props.closeModal());
    } else {
      this.setState({ formValidation });
    }
  }

  inputProps = () => ({
    formState: this.state.formState,
    updateFormState: (formState) => this.setState({ formState }),
    formValidation: this.state.formValidation
  })

  render = () =>
    <div className={css.tab}>
      <form className="standard-form -no-padding" onSubmit={this.apiUpdateCourse}>
        <div className="form-insides">
          <TextInput      {...this.inputProps()} label="Title" name="title" autoFocus/>
          <EditorTextarea key={this.state.editorKey} {...this.inputProps()} label="Description" name="description"/>
          <div className="two-form-lines-in-row">
            <CourseCategoryFormLine {...this.inputProps()} label="Category" name="courseCategoryId"/>
            {
              this.props.My.courseFolders &&
              <section className="form-line -folder">
                <label>Folder</label>
                <div className="input-and-validation-error">
                  <FolderTabs
                    ifPicker
                    ifReadOnly
                    ifAllAlwaysShown
                    allName={'No folder ("All")'}
                    folders={this.props.My.courseFolders}
                    ifPinned={folderTree.ifTopLevelNamed('Books')}
                    selected={this.state.folderId === null ? 'unsorted' : this.state.folderId}
                    onSelect={(key) => this.setState({ folderId: typeof key === 'number' ? key : null })}
                    countOf={() => null}
                    ownCountOf={() => null}
                    ifDragging={false}
                    onDrop={() => {}}
                    itemName="course"
                    onCreateFolder={() => {}}
                    onRenameFolder={() => {}}
                    onMoveFolder={() => {}}
                    onDeleteFolder={() => {}}
                  />
                </div>
              </section>
            }
          </div>
        </div>

        <div className="save-row">
          <button className="button -purple -move-up-on-hover save-button" type="submit" disabled={!this.ifChanged() || this.state.speSave.status === 'request'}>
            {this.state.speSave.status === 'request' ? 'Saving...' : 'Save'}
          </button>
          {this.ifChanged() && this.state.speSave.status !== 'request' && <button type="button" className="cancel-button" onClick={this.cancel}>Cancel</button>}
          <Loading enabledStatuses={['failure']} spe={this.state.speSave}/>
          {
            this.props.ifCanDelete && !this.state.ifConfirmingDelete &&
            <button type="button" className="delete-link" onClick={() => this.setState({ ifConfirmingDelete: true })}>Delete course…</button>
          }
        </div>
      </form>

      {
        this.state.ifConfirmingDelete &&
        <DeleteCourse
          course={this.props.course}
          amountOfProblems={this.props.amountOfProblems}
          amountOfLearners={this.props.amountOfLearners}
          onCancel={() => this.setState({ ifConfirmingDelete: false })}
        />
      }
    </div>
}

export default connect(
  (state) => ({
    My: state.global.My
  }),
  (dispatch) => ({
    MyActions: MyDuck.getActions(dispatch)
  })
)(TabEditCourseDetails);
