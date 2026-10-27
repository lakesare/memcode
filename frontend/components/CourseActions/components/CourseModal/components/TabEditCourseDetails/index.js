import offlineApi from '~/services/offline/offlineApi';
import CourseModel from '~/models/CourseModel';
import api from '~/api';
import MyDuck from '~/ducks/MyDuck';
import folderTree from '~/components/FolderTabs/folderTree';

import Loading from '~/components/Loading';
import { TextInput, EditorTextarea, Select } from '~/components/_standardForm';
import CourseCategoryFormLine from '~/appComponents/CourseCategoryFormLine';

import css from './index.scss';

class TabEditCourseDetails extends React.Component {
  static propTypes = {
    closeModal: PropTypes.func.isRequired,
    course: PropTypes.object.isRequired,
    uiUpdateCourse: PropTypes.func.isRequired,
    My: PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired
  }

  placedFolderId = () => {
    const folderId = this.props.My.coursePlacements[this.props.course.id];
    return folderId ? folderId : null;
  }

  folderKeyOf = (folderId) => (folderId ? `folder-${folderId}` : 'none')

  state = {
    speSave: {},
    formState: {
      title: this.props.course.title,
      description: this.props.course.description,
      courseCategoryId: this.props.course.courseCategoryId
    },
    formValidation: {},
    // [claude comment] 'none' or 'folder-<id>' - string keys keep the folders in the order of their tabs (Select's possibleValues is an object)
    folderKey: this.folderKeyOf(this.placedFolderId())
  }

  componentDidMount = () => {
    if (!this.props.My.courseFolders) this.props.MyActions.apiGetCourseFolders().then(() => this.setState({ folderKey: this.folderKeyOf(this.placedFolderId()) })).catch(() => {});
  }

  // [claude comment] every folder of the user page, the nested ones under the folder they're in - folderTree's order, the pinned "Books" last
  folderOptions = () => {
    const folders = this.props.My.courseFolders;
    const ifPinned = folderTree.ifTopLevelNamed('Books');
    const rowsOf = (parentId, path) => folderTree.childrenOf(folders, parentId, ifPinned).flatMap((f) => [
      [this.folderKeyOf(f.id), [...path, f.name].join(' › ')],
      ...rowsOf(f.id, [...path, f.name])
    ]);
    return Object.fromEntries([['none', 'No folder ("All")'], ...rowsOf(null, [])]);
  }

  // [claude comment] the folder is the user's own (each user puts courses into their own folders), saved apart from the course
  apiPlaceCourse = () => {
    const folderKey = this.state.folderKey;
    const folderId = folderKey === 'none' ? null : parseInt(folderKey.replace('folder-', ''));
    if (!this.props.My.courseFolders || folderId === this.placedFolderId()) return Promise.resolve();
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
          <EditorTextarea {...this.inputProps()} label="Description" name="description"/>
          <div className="two-form-lines-in-row">
            <CourseCategoryFormLine {...this.inputProps()} label="Category" name="courseCategoryId"/>
            {
              this.props.My.courseFolders &&
              <Select
                formState={{ folderKey: this.state.folderKey }}
                updateFormState={({ folderKey }) => this.setState({ folderKey })}
                formValidation={{}}
                label="Folder"
                name="folderKey"
                possibleValues={this.folderOptions()}
              />
            }
          </div>
        </div>

        <div className="save-row">
          <button className="button -purple -move-up-on-hover save-button" type="submit" disabled={this.state.speSave.status === 'request'}>
            {this.state.speSave.status === 'request' ? 'Saving...' : 'Save'}
          </button>
          <Loading enabledStatuses={['failure']} spe={this.state.speSave}/>
        </div>
      </form>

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
