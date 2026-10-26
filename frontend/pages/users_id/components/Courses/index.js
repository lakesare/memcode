import api from '~/api';
import MyModel from '~/models/MyModel';
import MyDuck from '~/ducks/MyDuck';
import SettingsDuck from '~/ducks/SettingsDuck';

import { Link } from 'react-router';
import ListOfCourseCards from '~/appComponents/ListOfCourseCards';
import CreateCourseButton from '~/components/CreateCourseButton';
import AnkiImportModal from '~/appComponents/AnkiImportModal';
import FolderTabs from '~/components/FolderTabs';
import folderTree from '~/components/FolderTabs/folderTree';
import ImportCoursesModal from './components/ImportCoursesModal';
import phoneMedia from '~/services/phoneMedia';

import css from './index.scss';

// [claude comment] given to every new user at signup (backend/api/AuthApi/services/setupNewUser.js)
const welcomeCourseId = 6868;

// [claude comment] the folder "Add as flashcard" in the reader puts book courses into (placeInBooksFolder in CourseFolderApi) - shown on the right, next to "All"
const ifBooksFolder = (folder) => !folder.parentId && folder.name.trim().toLowerCase() === 'books';

// [claude comment] the folder open when the page was left, so coming back to the page shows the same folder
let lastSelectedFolder = null;

const readIfShowingNotLearned = () => {
  try {
    return localStorage.getItem('courses.ifShowingNotLearned') !== 'false';
  } catch {
    return true;
  }
};

class Courses extends React.Component {
  static propTypes = {
    My: PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired,
    Settings: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired,
    isCurrentUser: PropTypes.bool.isRequired,
    folderToOpen: PropTypes.object,
    // [claude comment] (selectedFolder) => the folder shown changed - 'everything', 'unsorted' or a folder id, null while the folders aren't loaded
    onSelectedFolderChange: PropTypes.func,
    // [claude comment] false until the page's server copy brings createdCourses (on the user's own page they show before it)
    ifCreatedCoursesLoaded: PropTypes.bool,
    createdCourses: PropTypes.array.isRequired
  }

  state = {
    // [claude comment] null until loaded (or when they can't be loaded, e.g. offline) - courses then show without folders
    folders: null,
    // [claude comment] { [courseId]: folderId } - a course with none (or null) is in "All"
    placements: {},
    // [claude comment] 'everything' (every course, by clicking the "Courses" heading), 'unsorted' (courses in no folder) or a folder id - starts on the leftmost folder
    selectedFolder: lastSelectedFolder,
    draggedCourseId: null,
    // [claude comment] the folder "Import courses" moves courses into
    importIntoFolderId: null,
    // [claude comment] whether the courses the user made but isn't learning are shown - switched in the folders "⋯" menu
    ifShowingNotLearned: readIfShowingNotLearned(),
    // [claude comment] a folder change just failed because the server can't be reached - folders are read-only offline
    ifChangeFailedOffline: false,
    // [claude comment] on a phone the folder picker is the heading, and the folders nested in the open one show as sections under its courses
    ifPhone: phoneMedia.ifPhone()
  }

  componentDidMount = () => {
    // [claude comment] a card dropped into another folder leaves the page before its own dragend - this one still comes
    document.addEventListener('dragend', this.onCardDragEnd);
    this.unsubscribePhoneMedia = phoneMedia.subscribe(() => this.setState({ ifPhone: phoneMedia.ifPhone() }));
    if (this.props.isCurrentUser) {
      // [claude comment] the folders loaded with the courses (MyDuck) show at once; load() brings a fresh copy
      if (this.props.My.courseFolders) this.showFolders(this.props.My.courseFolders, this.props.My.coursePlacements);
      this.load();
    }
  }

  componentDidUpdate = (prevProps, prevState) => {
    lastSelectedFolder = this.state.selectedFolder;
    if ((this.state.selectedFolder !== prevState.selectedFolder || !prevState.folders !== !this.state.folders) && this.props.onSelectedFolderChange) {
      this.props.onSelectedFolderChange(this.state.folders ? this.state.selectedFolder : null);
    }
    if (this.props.isCurrentUser && !prevProps.isCurrentUser) this.load();
    const folderToOpen = this.props.folderToOpen;
    if (folderToOpen && folderToOpen !== prevProps.folderToOpen && this.state.folders && this.state.folders.some((f) => f.id === folderToOpen.folderId)) {
      // [claude comment] clicking the bar of the folder already open goes back to the folder the page opens on
      this.setState((state) => ({
        selectedFolder: this.pathOf(state.selectedFolder).some((f) => f.id === folderToOpen.folderId) ? this.defaultFolderIdOf(state.folders) : this.folderToShow(folderToOpen.folderId)
      }));
    }
    // [claude comment] the header's course list and the reviews narrow to the focused folder with this copy
    if (this.state.folders && (this.state.folders !== prevState.folders || this.state.placements !== prevState.placements)) {
      this.props.MyActions.setCourseFolders(this.state.folders, this.state.placements);
    }
  }

  componentWillUnmount = () => {
    this.unmounted = true;
    clearTimeout(this.offlineMessageTimeout);
    document.removeEventListener('dragend', this.onCardDragEnd);
    this.unsubscribePhoneMedia();
  }

  // [claude comment] placements is { [courseId]: folderId }; the open folder stays open if it still exists
  showFolders = (folders, placements) =>
    this.setState((state) => {
      const ifSelectedExists = state.selectedFolder === 'unsorted' || state.selectedFolder === 'everything' || folders.some((f) => f.id === state.selectedFolder);
      return {
        folders,
        placements,
        selectedFolder: ifSelectedExists ? state.selectedFolder : this.defaultFolderIdOf(folders)
      };
    })

  load = () =>
    this.props.MyActions.apiGetCourseFolders()
      .then(({ folders, placements }) => !this.unmounted && this.showFolders(folders, placements))
      .catch(() => {})

  saveFoldersOffline = () =>
    this.props.MyActions.saveCourseFoldersOffline(this.state.folders, this.state.placements)

  // [claude comment] load() puts back the folders as the server (or, offline, the offline download) has them
  onChangeFailed = (error) => {
    if (error instanceof TypeError && !this.unmounted) {
      this.setState({ ifChangeFailedOffline: true });
      clearTimeout(this.offlineMessageTimeout);
      this.offlineMessageTimeout = setTimeout(() => this.setState({ ifChangeFailedOffline: false }), 5000);
    }
    this.load();
  }

  // [claude comment] the page opens on the focused folder, otherwise on the leftmost one
  defaultFolderIdOf = (folders) => {
    const focusedFolder = folders.find((f) => f.id === this.props.Settings.focusedFolderId);
    const defaultFolder = focusedFolder ? focusedFolder : folders.find((f) => !f.parentId && !ifBooksFolder(f));
    return defaultFolder ? defaultFolder.id : 'unsorted';
  }

  getCourseDtos = () => {
    const createdCourses = this.props.createdCourses
      .map((dto) => ({ ...dto, type: 'simple' }));
    if (this.props.isCurrentUser) {
      const myCourses = this.props.My.courses.map(MyModel.dtoToCourseCardProps)
        .map((dto) => ({ ...dto, type: 'learnReview' }));
      MyModel.sortByHowMuchToDo(myCourses);

      const additionalCourses = this.state.ifShowingNotLearned ?
        createdCourses.filter((dto) => !myCourses.some((dto2) => dto2.course.id === dto.course.id)) :
        [];

      return [...myCourses, ...additionalCourses];
    } else {
      return createdCourses;
    }
  }

  folderIdOf = (courseId) => {
    const folderId = this.state.placements[courseId];
    return folderId ? folderId : null;
  }

  // [claude comment] the courses of a folder (null for "All"), in the "most to review" order of getCourseDtos
  coursesIn = (courseDtos, folderId) =>
    courseDtos.filter((dto) => this.folderIdOf(dto.course.id) === folderId)

  childrenOf = (parentId) => folderTree.childrenOf(this.state.folders, parentId, ifBooksFolder)

  pathOf = (folderId) => folderTree.pathOf(this.state.folders, folderId)

  folderToShow = (folderId) => folderTree.folderToShow(this.state.folders, folderId, (id) => this.coursesIn(this.getCourseDtos(), id).length, ifBooksFolder)

  // [claude comment] the courses of a folder and then those of the folders nested in it, in the order of their tabs
  coursesInTree = (courseDtos, folderId) =>
    this.coursesIn(courseDtos, folderId).concat(this.childrenOf(folderId).flatMap((f) => this.coursesInTree(courseDtos, f.id)))

  // [claude comment] every course, folder by folder in the order of the tabs, "All" last
  everyCourse = (courseDtos) =>
    this.childrenOf(null).flatMap((f) => this.coursesInTree(courseDtos, f.id)).concat(this.coursesIn(courseDtos, null))

  placeCourses = (courseIds, folderId) => {
    this.setState((state) => ({ placements: { ...state.placements, ...Object.fromEntries(courseIds.map((courseId) => [courseId, folderId])) } }));
    api.post.CourseFolderApi.placeCourses(false, { placements: courseIds.map((courseId) => ({ courseId, folderId })) }).then(this.saveFoldersOffline, this.onChangeFailed);
  }

  // ___folders
  createFolder = (name, parentId) => {
    api.post.CourseFolderApi.createFolder(false, { name, parentId })
      .then((folder) => this.setState((state) => ({ folders: [...state.folders, folder] }), this.saveFoldersOffline))
      .catch(this.onChangeFailed);
  }

  renameFolder = (folderId, name) => {
    this.setState((state) => ({ folders: state.folders.map((f) => (f.id === folderId ? { ...f, name } : f)) }));
    api.post.CourseFolderApi.renameFolder(false, { folderId, name }).then(this.saveFoldersOffline, this.onChangeFailed);
  }

  // [claude comment] swaps the folder with its neighbour in its row of tabs
  moveFolder = (folderId, direction) => {
    this.setState((state) => {
      const folder = state.folders.find((f) => f.id === folderId);
      const siblings = this.childrenOf(folder.parentId ? folder.parentId : null).filter((f) => !ifBooksFolder(f));
      const other = siblings[siblings.indexOf(folder) + direction];
      if (!other) return {};
      const folders = [...state.folders];
      const index = folders.indexOf(folder);
      const otherIndex = folders.indexOf(other);
      [folders[index], folders[otherIndex]] = [folders[otherIndex], folders[index]];
      return { folders };
    });
    api.post.CourseFolderApi.moveFolder(false, { folderId, direction }).then(this.saveFoldersOffline, this.onChangeFailed);
  }

  // [claude comment] the courses and folders inside move up into the folder it was in (as deleteFolder on the server does)
  deleteFolder = (folderId) => {
    this.setState((state) => {
      const folder = state.folders.find((f) => f.id === folderId);
      const parentId = folder && folder.parentId ? folder.parentId : null;
      return {
        folders: state.folders.filter((f) => f.id !== folderId).map((f) => (f.parentId === folderId ? { ...f, parentId } : f)),
        placements: Object.fromEntries(Object.entries(state.placements).map(([courseId, placedIn]) => [courseId, placedIn === folderId ? parentId : placedIn])),
        selectedFolder: parentId ? parentId : 'unsorted'
      };
    });
    api.post.CourseFolderApi.deleteFolder(false, { folderId }).then(this.saveFoldersOffline, this.onChangeFailed);
  }

  toggleFocus = (folderId) => {
    this.props.SettingsActions.updateSetting('focusedFolderId', this.props.Settings.focusedFolderId === folderId ? null : folderId);
  }

  toggleNotLearned = () => {
    const ifShowingNotLearned = !this.state.ifShowingNotLearned;
    this.setState({ ifShowingNotLearned });
    try { localStorage.setItem('courses.ifShowingNotLearned', String(ifShowingNotLearned)); } catch { /* [claude comment] the switch then lasts until the page is left */ }
  }

  // ___dragging courses
  // [claude comment] the whole card is the drag image, also when the drag started on one of its links
  onCardDragStart = (event, courseId) => {
    event.dataTransfer.clearData();
    event.dataTransfer.setData('text/plain', String(courseId));
    event.dataTransfer.effectAllowed = 'move';
    const rect = event.currentTarget.getBoundingClientRect();
    event.dataTransfer.setDragImage(event.currentTarget, event.clientX - rect.left, event.clientY - rect.top);
    this.setState({ draggedCourseId: courseId });
  }

  onCardDragEnd = () => {
    this.setState({ draggedCourseId: null });
  }

  // ___rendering
  // [claude comment] the switch shows only when there are such courses to show or hide
  renderGeneralMenuItems = () =>
    this.props.createdCourses.some((dto) => !this.props.My.courses.some((myDto) => myDto.course.id === dto.course.id)) &&
    <button type="button" role="menuitemcheckbox" aria-checked={this.state.ifShowingNotLearned} className="toggle" onClick={this.toggleNotLearned}>
      Courses I'm not learning
      <span className={`switch ${this.state.ifShowingNotLearned ? '-on' : ''}`}>{this.state.ifShowingNotLearned ? 'On' : 'Off'}</span>
    </button>

  renderFolderMenuItems = (folder, close) => {
    const ifFocused = this.props.Settings.focusedFolderId === folder.id;
    return <>
      <button type="button" role="menuitemcheckbox" aria-checked={ifFocused} className="toggle" onClick={() => this.toggleFocus(folder.id)}>
        Focus
        <span className={`focus-switch-dot ${ifFocused ? '-on' : ''}`} aria-hidden="true"/>
      </button>
      <button type="button" role="menuitem" onClick={() => { close(); this.setState({ importIntoFolderId: folder.id }); }}>Bulk import courses</button>
    </>;
  }

  renderFolders = (courseDtos) =>
    <FolderTabs
      folders={this.state.folders}
      ifPinned={ifBooksFolder}
      selected={this.state.selectedFolder}
      onSelect={(selectedFolder) => this.setState({ selectedFolder })}
      countOf={(folderId) => this.coursesInTree(courseDtos, folderId).length}
      ownCountOf={(folderId) => this.coursesIn(courseDtos, folderId).length}
      ifDragging={!!this.state.draggedCourseId}
      draggedFromFolderId={this.state.draggedCourseId ? this.folderIdOf(this.state.draggedCourseId) : undefined}
      onDrop={(folderId) => { if (this.state.draggedCourseId) { this.placeCourses([this.state.draggedCourseId], folderId); this.setState({ draggedCourseId: null }); } }}
      itemName="course"
      onCreateFolder={this.createFolder}
      onRenameFolder={this.renameFolder}
      onMoveFolder={this.moveFolder}
      onDeleteFolder={this.deleteFolder}
      everythingCount={this.everyCourse(courseDtos).length}
      ifCountsComplete={this.props.ifCreatedCoursesLoaded !== false}
      renderGeneralMenuItems={this.renderGeneralMenuItems}
      renderFolderMenuItems={this.renderFolderMenuItems}
      renderMark={(folder) => this.props.Settings.focusedFolderId === folder.id && <span className="focus-dot" aria-label="Focused"/>}
    />

  wrapCard = (courseDto, card) => {
    const courseId = courseDto.course.id;
    return <div
      key={courseId}
      className={`course-slot ${this.state.draggedCourseId === courseId ? '-dragged' : ''}`}
      draggable
      onDragStart={(event) => this.onCardDragStart(event, courseId)}
      onDragEnd={this.onCardDragEnd}
    >{card}</div>;
  }

  // [claude comment] on a phone: the folder's own courses, then a section for each folder nested in it that has courses
  renderSections = (courseDtos, folderId) =>
    <>
      {this.coursesIn(courseDtos, folderId).length > 0 && <ListOfCourseCards className="list-of-courses" courseDtos={this.coursesIn(courseDtos, folderId)} wrapCard={this.wrapCard}/>}
      {this.childrenOf(folderId).filter((f) => this.coursesInTree(courseDtos, f.id).length > 0).map((f) =>
        <section key={f.id} className="nested-folder">
          <h2>
            <button type="button" onClick={() => this.setState({ selectedFolder: f.id })}>
              {f.name}<span className="count">{this.coursesInTree(courseDtos, f.id).length}</span>
            </button>
          </h2>
          <ListOfCourseCards className="list-of-courses" courseDtos={this.coursesInTree(courseDtos, f.id)} wrapCard={this.wrapCard}/>
        </section>
      )}
    </>

  ifOnlyWelcomeCourse = (courseDtos) =>
    courseDtos.length === 1 && courseDtos[0].course.id === welcomeCourseId

  renderGetStarted = (text) =>
    <div className="no-courses">
      <p className="empty">{text}</p>
      <div className="buttons">
        <CreateCourseButton><button type="button" className="button create-course">Create a course</button></CreateCourseButton>
        <Link to="/courses" className="button -white">Browse courses</Link>
        <AnkiImportModal toggler={<button type="button" className="button -white">Import from Anki</button>}/>
      </div>
    </div>

  render = () => {
    if (this.props.isCurrentUser && !this.props.My.coursesAlreadyFetched) return <section className={css.main}><h1>Courses</h1></section>;
    const courseDtos = this.getCourseDtos();
    if (this.state.folders) {
      const selected = this.state.selectedFolder;
      const visible =
        selected === 'everything' ? this.everyCourse(courseDtos) :
        this.coursesIn(courseDtos, selected === 'unsorted' ? null : selected);
      const importFolder = this.state.folders.find((f) => f.id === this.state.importIntoFolderId);
      const ifShowingFolders = (this.state.folders.length > 0 || courseDtos.length > 0) && !this.ifOnlyWelcomeCourse(courseDtos);
      return <section className={`${css.main} ${this.state.ifPhone && ifShowingFolders ? '-with-picker' : ''}`}>
        <h1>
          <button
            type="button"
            className={`every-course ${selected === 'everything' ? '-active' : ''}`}
            onClick={() => this.setState({ selectedFolder: 'everything' })}
            title="Show every course"
          >Courses</button>
          {this.state.ifChangeFailedOffline && <span className="offline-message">Folders can't be changed offline.</span>}
        </h1>
        {ifShowingFolders && this.renderFolders(courseDtos)}
        {
          courseDtos.length === 0 ?
            this.renderGetStarted('No courses yet. Make your own, or start learning one of the courses other people made.') :
          this.state.ifPhone && typeof selected === 'number' && this.childrenOf(selected).length > 0 && this.coursesInTree(courseDtos, selected).length > 0 ?
            this.renderSections(courseDtos, selected) :
          visible.length === 0 ?
            (
              selected === 'unsorted' ? <p className="empty">Every course is in a folder.</p> :
              this.coursesInTree(courseDtos, selected).length > 0 ? null :
              <p className="empty">No courses in this folder yet.<br/>To move a course here, drag it to the tab "{this.state.folders.find((f) => f.id === selected).name}" above.</p>
            ) :
            <>
              {
                this.ifOnlyWelcomeCourse(courseDtos) &&
                this.renderGetStarted('The welcome course below is a quick tour of Memcode - or skip it and make your first course.')
              }
              <ListOfCourseCards className="list-of-courses" courseDtos={visible} wrapCard={this.wrapCard}/>
            </>
        }
        {
          importFolder &&
          <ImportCoursesModal
            folder={importFolder}
            courseDtos={courseDtos.filter((dto) => this.folderIdOf(dto.course.id) !== importFolder.id)}
            onImport={(courseIds) => { this.setState({ importIntoFolderId: null }); this.placeCourses(courseIds, importFolder.id); }}
            onClose={() => this.setState({ importIntoFolderId: null })}
          />
        }
      </section>;
    } else {
      return <section className={css.main}>
        <h1>Courses</h1>
        {
          courseDtos.length === 0 ?
            <p className="empty">No public courses yet.</p> :
            <ListOfCourseCards className="list-of-courses" courseDtos={courseDtos}/>
        }
      </section>;
    }
  }
}

export default connect(
  (state) => ({
    My: state.global.My,
    Settings: state.global.Settings
  }),
  (dispatch) => ({
    MyActions: MyDuck.getActions(dispatch),
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(Courses);
