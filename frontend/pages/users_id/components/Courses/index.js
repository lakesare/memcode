import api from '~/api';
import MyModel from '~/models/MyModel';
import MyDuck from '~/ducks/MyDuck';
import SettingsDuck from '~/ducks/SettingsDuck';

import ListOfCourseCards from '~/appComponents/ListOfCourseCards';
import ImportCoursesModal from './components/ImportCoursesModal';

import css from './index.scss';

// [claude comment] the folder "Add as flashcard" in the reader puts book courses into (placeInBooksFolder in CourseFolderApi) - shown on the right, next to "All"
const ifBooksFolder = (folder) => !folder.parentId && folder.name.trim().toLowerCase() === 'books';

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
    createdCourses: PropTypes.array.isRequired
  }

  state = {
    // [claude comment] null until loaded (or when they can't be loaded, e.g. offline) - courses then show without folders
    folders: null,
    // [claude comment] { [courseId]: folderId } - a course with none (or null) is in "All"
    placements: {},
    // [claude comment] 'everything' (every course, by clicking the "Courses" heading), 'unsorted' (courses in no folder) or a folder id - starts on the leftmost folder
    selectedFolder: null,
    draggedCourseId: null,
    dropFolderId: null,
    // [claude comment] while dragging a course: the folder whose nested folders are shown after holding the course over its tab, so the course can be dropped into one of them
    peekFolderId: null,
    // [claude comment] the folder "Import courses" moves courses into
    importIntoFolderId: null,
    // [claude comment] the folder being made: { parentId, name } - parentId null for a top-level one
    newFolder: null,
    folderRename: null,
    // [claude comment] which menu is open: null | 'main' (the "⋯" on the right) | 'folder' or 'confirmDelete' (the menu of the folder menuFolderId, under its tab)
    folderMenu: null,
    menuFolderId: null,
    // [claude comment] whether the courses the user made but isn't learning are shown - switched in the folders "⋯" menu
    ifShowingNotLearned: readIfShowingNotLearned()
  }

  componentDidMount = () => {
    document.addEventListener('pointerdown', this.onDocumentPointerDown);
    if (this.props.isCurrentUser) {
      // [claude comment] the folders loaded with the courses (MyDuck) show at once; load() brings a fresh copy
      if (this.props.My.courseFolders) this.showFolders(this.props.My.courseFolders, this.props.My.coursePlacements);
      this.load();
    }
  }

  componentDidUpdate = (prevProps, prevState) => {
    if (this.props.isCurrentUser && !prevProps.isCurrentUser) this.load();
    const folderToOpen = this.props.folderToOpen;
    if (folderToOpen && folderToOpen !== prevProps.folderToOpen && this.state.folders && this.state.folders.some((f) => f.id === folderToOpen.folderId)) {
      // [claude comment] clicking the bar of the folder already open goes back to the folder the page opens on
      this.setState((state) => ({
        selectedFolder: this.pathOf(state.selectedFolder).some((f) => f.id === folderToOpen.folderId) ? this.defaultFolderIdOf(state.folders) : this.folderToShow(folderToOpen.folderId),
        folderMenu: null
      }));
    }
    // [claude comment] the header's course list and the reviews narrow to the focused folder with this copy
    if (this.state.folders && (this.state.folders !== prevState.folders || this.state.placements !== prevState.placements)) {
      this.props.MyActions.setCourseFolders(this.state.folders, this.state.placements);
    }
  }

  componentWillUnmount = () => {
    this.unmounted = true;
    document.removeEventListener('pointerdown', this.onDocumentPointerDown);
    clearTimeout(this.peekTimeout);
  }

  onDocumentPointerDown = (event) => {
    if (this.state.folderMenu && !event.target.closest('.folder-menu, .folder-menu-button, .folder-tab.-active')) this.setState({ folderMenu: null });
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
    api.get.CourseFolderApi.getMyCourseFolders(false, {})
      .then(({ folders, placements }) => !this.unmounted && this.showFolders(folders, Object.fromEntries(placements.map((p) => [p.courseId, p.folderId]))))
      .catch(() => {})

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

  // [claude comment] the folders in one row of tabs - nested in parentId (null for the top row, where "Books" goes last)
  childrenOf = (parentId) => {
    const children = this.state.folders.filter((f) => (f.parentId ? f.parentId : null) === parentId);
    return [...children.filter((f) => !ifBooksFolder(f)), ...children.filter(ifBooksFolder)];
  }

  // [claude comment] the folders from the top row down to this one
  pathOf = (folderId) => {
    const path = [];
    let folder = this.state.folders.find((f) => f.id === folderId);
    while (folder && !path.includes(folder)) {
      path.unshift(folder);
      folder = folder.parentId ? this.state.folders.find((f) => f.id === folder.parentId) : null;
    }
    return path;
  }

  // [claude comment] the courses of a folder and then those of the folders nested in it, in the order of their tabs
  coursesInTree = (courseDtos, folderId) =>
    this.coursesIn(courseDtos, folderId).concat(this.childrenOf(folderId).flatMap((f) => this.coursesInTree(courseDtos, f.id)))

  // [claude comment] every course, folder by folder in the order of the tabs, "All" last
  everyCourse = (courseDtos) =>
    this.childrenOf(null).flatMap((f) => this.coursesInTree(courseDtos, f.id)).concat(this.coursesIn(courseDtos, null))

  placeCourses = (courseIds, folderId) => {
    this.setState((state) => ({ placements: { ...state.placements, ...Object.fromEntries(courseIds.map((courseId) => [courseId, folderId])) } }));
    api.post.CourseFolderApi.placeCourses(false, { placements: courseIds.map((courseId) => ({ courseId, folderId })) }).catch(this.load);
  }

  // ___folders
  createFolder = () => {
    if (!this.state.newFolder) return;
    const { parentId } = this.state.newFolder;
    const name = this.state.newFolder.name.trim();
    this.setState({ newFolder: null });
    if (!name) return;
    api.post.CourseFolderApi.createFolder(false, { name, parentId })
      .then((folder) => this.setState((state) => ({ folders: [...state.folders, folder], selectedFolder: folder.id })))
      .catch(this.load);
  }

  saveFolderRename = () => {
    if (!this.state.folderRename) return;
    const { folderId, name } = this.state.folderRename;
    this.setState({ folderRename: null });
    const trimmed = name.trim();
    if (!trimmed) return;
    this.setState((state) => ({ folders: state.folders.map((f) => (f.id === folderId ? { ...f, name: trimmed } : f)) }));
    api.post.CourseFolderApi.renameFolder(false, { folderId, name: trimmed }).catch(this.load);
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
    api.post.CourseFolderApi.moveFolder(false, { folderId, direction }).catch(this.load);
  }

  // [claude comment] the courses and folders inside move up into the folder it was in (as deleteFolder on the server does)
  deleteFolder = (folderId) => {
    this.setState((state) => {
      const folder = state.folders.find((f) => f.id === folderId);
      const parentId = folder && folder.parentId ? folder.parentId : null;
      return {
        folders: state.folders.filter((f) => f.id !== folderId).map((f) => (f.parentId === folderId ? { ...f, parentId } : f)),
        placements: Object.fromEntries(Object.entries(state.placements).map(([courseId, placedIn]) => [courseId, placedIn === folderId ? parentId : placedIn])),
        selectedFolder: parentId ? parentId : 'unsorted',
        folderMenu: null
      };
    });
    api.post.CourseFolderApi.deleteFolder(false, { folderId }).catch(this.load);
  }

  toggleFocus = (folderId) => {
    this.props.SettingsActions.updateSetting('focusedFolderId', this.props.Settings.focusedFolderId === folderId ? null : folderId);
  }

  toggleNotLearned = () => {
    const ifShowingNotLearned = !this.state.ifShowingNotLearned;
    this.setState({ ifShowingNotLearned });
    try { localStorage.setItem('courses.ifShowingNotLearned', String(ifShowingNotLearned)); } catch { /* [claude comment] the switch then lasts until the page is left */ }
  }

  onEnterEscape = (onEnter, onEscape) => (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onEnter();
    } else if (event.key === 'Escape') {
      onEscape();
    }
  }

  // ___dragging courses
  // [claude comment] the whole card is the drag image, also when the drag started on one of its links
  onCardDragStart = (event, courseId) => {
    event.dataTransfer.clearData();
    event.dataTransfer.setData('text/plain', String(courseId));
    event.dataTransfer.effectAllowed = 'move';
    const rect = event.currentTarget.getBoundingClientRect();
    event.dataTransfer.setDragImage(event.currentTarget, event.clientX - rect.left, event.clientY - rect.top);
    this.setState({ draggedCourseId: courseId, folderMenu: null });
  }

  onCardDragEnd = () => {
    clearTimeout(this.peekTimeout);
    this.setState({ draggedCourseId: null, dropFolderId: null, peekFolderId: null });
  }

  // [claude comment] folderId is 'unsorted' for "All"
  folderDropProps = (folderId) => ({
    onDragOver: (event) => {
      if (!this.state.draggedCourseId) return;
      // [claude comment] the folder the dragged course is already in takes no drop - its tab says so instead
      if (!this.ifDraggedFrom(folderId)) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }
      if (this.state.dropFolderId !== folderId) {
        this.setState({ dropFolderId: folderId });
        clearTimeout(this.peekTimeout);
        if (folderId !== 'unsorted' && this.childrenOf(folderId).length > 0) this.peekTimeout = setTimeout(() => this.setState({ peekFolderId: folderId }), 500);
      }
    },
    onDragLeave: () => {
      if (this.state.dropFolderId === folderId) this.setState({ dropFolderId: null });
    },
    onDrop: (event) => {
      event.preventDefault();
      const courseId = this.state.draggedCourseId;
      const targetFolderId = folderId === 'unsorted' ? null : folderId;
      clearTimeout(this.peekTimeout);
      this.setState({ draggedCourseId: null, dropFolderId: null, peekFolderId: null });
      if (courseId && this.folderIdOf(courseId) !== targetFolderId) this.placeCourses([courseId], targetFolderId);
    }
  })

  // ___rendering
  // [claude comment] folderId is 'unsorted' for "All"
  ifDraggedFrom = (folderId) =>
    !!this.state.draggedCourseId && this.folderIdOf(this.state.draggedCourseId) === (folderId === 'unsorted' ? null : folderId)

  dropClassOf = (folderId) =>
    this.state.dropFolderId !== folderId ? '' : (this.ifDraggedFrom(folderId) ? '-same-folder' : '-drop-target')

  renderSameFolderHint = (folderId) =>
    this.state.dropFolderId === folderId && this.ifDraggedFrom(folderId) &&
    <span className="same-folder-hint" role="status">Same folder course is already in</span>

  // [claude comment] the "⋯" on the right - what isn't about one folder
  renderGeneralMenu = () =>
    <div className="folder-menu" role="menu">
      <button type="button" role="menuitem" onClick={() => this.setState({ folderMenu: null, newFolder: { parentId: null, name: '' } })}>New folder</button>
      <button type="button" role="menuitemcheckbox" aria-checked={this.state.ifShowingNotLearned} className="toggle" onClick={this.toggleNotLearned}>
        Courses I'm not learning
        <span className={`switch ${this.state.ifShowingNotLearned ? '-on' : ''}`}>{this.state.ifShowingNotLearned ? 'On' : 'Off'}</span>
      </button>
    </div>

  // [claude comment] opened by clicking the tab of the folder that is already open, under that tab
  renderFolderMenu = (folder) => {
    const parent = folder.parentId ? this.state.folders.find((f) => f.id === folder.parentId) : null;
    const movableFolders = this.childrenOf(parent ? parent.id : null).filter((f) => !ifBooksFolder(f));
    const ifFocused = this.props.Settings.focusedFolderId === folder.id;
    return <div className="folder-menu" role="menu">
      {
        this.state.folderMenu === 'confirmDelete' ?
          <>
            <span className="question">Delete "{folder.name}"? {parent ? `What's inside moves to "${parent.name}".` : 'Its courses go to All, its folders to the top row.'}</span>
            <button type="button" role="menuitem" className="danger-text" onClick={() => this.deleteFolder(folder.id)}>Delete folder</button>
            <button type="button" role="menuitem" onClick={() => this.setState({ folderMenu: null })}>Cancel</button>
          </> :
          <>
            <button type="button" role="menuitemcheckbox" aria-checked={ifFocused} className="toggle" onClick={() => this.toggleFocus(folder.id)}>
              Focus
              <span className={`focus-switch-dot ${ifFocused ? '-on' : ''}`} aria-hidden="true"/>
            </button>
            <button type="button" role="menuitem" onClick={() => this.setState({ folderMenu: null, importIntoFolderId: folder.id })}>Import courses</button>
            {
              !ifBooksFolder(folder) &&
              <button type="button" role="menuitem" onClick={() => this.setState({ folderMenu: null, newFolder: { parentId: folder.id, name: '' } })}>New folder inside</button>
            }
            <button type="button" role="menuitem" onClick={() => this.setState({ folderMenu: null, folderRename: { folderId: folder.id, name: folder.name } })}>Rename</button>
            {
              !ifBooksFolder(folder) && movableFolders.length > 1 &&
              <span className="move-row">
                <button type="button" role="menuitem" disabled={movableFolders[0].id === folder.id} onClick={() => this.moveFolder(folder.id, -1)}>← Move left</button>
                <button type="button" role="menuitem" disabled={movableFolders[movableFolders.length - 1].id === folder.id} onClick={() => this.moveFolder(folder.id, 1)}>Move right →</button>
              </span>
            }
            <button type="button" role="menuitem" className="danger-text" onClick={() => this.setState({ folderMenu: 'confirmDelete' })}>Delete</button>
          </>
      }
    </div>;
  }

  // [claude comment] the folder itself, or - when it has no courses of its own - its first nested folder, down to one that has courses
  folderToShow = (folderId) => {
    let target = folderId;
    while (this.ifEmptyWithFolders(target)) target = this.childrenOf(target)[0].id;
    return target;
  }

  ifEmptyWithFolders = (folderId) =>
    this.childrenOf(folderId).length > 0 && this.coursesIn(this.getCourseDtos(), folderId).length === 0

  // [claude comment] a click on a menu tab toggles the folder's menu; otherwise the folder opens - and a folder with no courses of its own opens its first nested folder instead, down to one that has courses
  onFolderTabClick = (folder, ifMenuTab, ifMenuOpen) => {
    if (ifMenuTab) {
      this.setState({ menuFolderId: folder.id, folderMenu: ifMenuOpen ? null : 'folder' });
    } else {
      this.setState({ selectedFolder: this.folderToShow(folder.id), folderMenu: null });
    }
  }

  renderFolderTab = (courseDtos, f) => {
    const selected = this.state.selectedFolder;
    if (this.state.folderRename && this.state.folderRename.folderId === f.id) {
      return <input
        autoComplete="off"
        key={f.id}
        id={`folder-rename-${f.id}`}
        className="folder-input"
        value={this.state.folderRename.name}
        onChange={(event) => this.setState({ folderRename: { folderId: f.id, name: event.target.value } })}
        onKeyDown={this.onEnterEscape(this.saveFolderRename, () => this.setState({ folderRename: null }))}
        onBlur={this.saveFolderRename}
        aria-label="Folder name"
        autoFocus
      />;
    } else {
      // [claude comment] the tab that opens this folder's menu: the open folder's, or that of an empty folder above it (which can't be opened, see onFolderTabClick)
      const ifMenuTab = selected === f.id || (this.pathOf(selected).includes(f) && this.ifEmptyWithFolders(f.id));
      const ifMenuOpen = ifMenuTab && this.state.menuFolderId === f.id && (this.state.folderMenu === 'folder' || this.state.folderMenu === 'confirmDelete');
      return <span key={f.id} className={`folder-tab-holder ${ifBooksFolder(f) ? '-books' : ''}`}>
        <button
          type="button"
          role="tab"
          aria-selected={selected === f.id}
          aria-haspopup={ifMenuTab ? 'menu' : undefined}
          aria-expanded={ifMenuTab ? ifMenuOpen : undefined}
          className={`folder-tab ${ifBooksFolder(f) ? '-books' : ''} ${selected === f.id ? '-active' : ''} ${selected !== f.id && this.pathOf(selected).includes(f) ? '-open' : ''} ${ifMenuTab ? '-menu-tab' : ''} ${this.dropClassOf(f.id)}`}
          onClick={() => this.onFolderTabClick(f, ifMenuTab, ifMenuOpen)}
          {...this.folderDropProps(f.id)}
        >
          {this.props.Settings.focusedFolderId === f.id && <span className="focus-dot" aria-label="Focused"/>}
          {f.name}
          <span className="count">
            {this.coursesInTree(courseDtos, f.id).length}
            {ifMenuTab && <span className="menu-arrow" aria-hidden="true">▾</span>}
          </span>
          {this.renderSameFolderHint(f.id)}
        </button>
        {ifMenuOpen && this.renderFolderMenu(f)}
      </span>;
    }
  }

  renderNewFolderInput = (parentId) =>
    this.state.newFolder && this.state.newFolder.parentId === parentId &&
    <input
      autoComplete="off"
      id="new-course-folder-name"
      className="folder-input"
      placeholder="Folder name"
      value={this.state.newFolder.name}
      onChange={(event) => this.setState({ newFolder: { parentId, name: event.target.value } })}
      onKeyDown={this.onEnterEscape(this.createFolder, () => this.setState({ newFolder: null }))}
      onBlur={this.createFolder}
      aria-label="New folder name"
      autoFocus
    />

  // [claude comment] a row of tabs under the top one for every open folder that has folders nested in it
  renderNestedRows = (courseDtos) =>
    this.pathOf(this.state.peekFolderId ? this.state.peekFolderId : this.state.selectedFolder)
      .filter((f) => this.childrenOf(f.id).length > 0 || (this.state.newFolder && this.state.newFolder.parentId === f.id))
      .map((f) =>
        <div key={f.id} className="folder-tabs -nested" role="tablist" aria-label={`Folders in ${f.name}`}>
          {this.childrenOf(f.id).map((child) => this.renderFolderTab(courseDtos, child))}
          {this.renderNewFolderInput(f.id)}
        </div>
      )

  renderFolders = (courseDtos) => {
    const selected = this.state.selectedFolder;
    const topRow = this.childrenOf(null);
    return <div className="folders">
      <div className="folder-tabs" role="tablist">
        {topRow.filter((f) => !ifBooksFolder(f)).map((f) => this.renderFolderTab(courseDtos, f))}
        {this.renderNewFolderInput(null)}
        {topRow.filter(ifBooksFolder).map((f) => this.renderFolderTab(courseDtos, f))}
        <button
          type="button"
          role="tab"
          aria-selected={selected === 'unsorted'}
          className={`folder-tab -all ${selected === 'unsorted' ? '-active' : ''} ${this.dropClassOf('unsorted')}`}
          onClick={() => this.setState({ selectedFolder: 'unsorted', folderMenu: null })}
          {...this.folderDropProps('unsorted')}
        >
          All<span className="count">{this.coursesIn(courseDtos, null).length}</span>
          {this.renderSameFolderHint('unsorted')}
        </button>
        <span className="folder-menu-holder">
          <button
            type="button"
            className="folder-menu-button"
            onClick={() => this.setState((state) => ({ folderMenu: state.folderMenu === 'main' ? null : 'main' }))}
            aria-label="Folder options"
            aria-expanded={this.state.folderMenu === 'main'}
          >⋯</button>
          {this.state.folderMenu === 'main' && this.renderGeneralMenu()}
        </span>
      </div>
      {this.renderNestedRows(courseDtos)}
    </div>;
  }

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

  render = () => {
    if (this.props.isCurrentUser && !this.props.My.coursesAlreadyFetched) return <section className={css.main}><h1>Courses</h1></section>;
    const courseDtos = this.getCourseDtos();
    if (this.state.folders) {
      const selected = this.state.selectedFolder;
      const visible =
        selected === 'everything' ? this.everyCourse(courseDtos) :
        this.coursesIn(courseDtos, selected === 'unsorted' ? null : selected);
      const importFolder = this.state.folders.find((f) => f.id === this.state.importIntoFolderId);
      return <section className={css.main}>
        <h1>
          <button
            type="button"
            className={`every-course ${selected === 'everything' ? '-active' : ''}`}
            onClick={() => this.setState({ selectedFolder: 'everything', folderMenu: null })}
            title="Show every course"
          >Courses</button>
        </h1>
        {this.renderFolders(courseDtos)}
        {
          visible.length === 0 ?
            (
              selected === 'unsorted' ? <p className="empty">Every course is in a folder.</p> :
              this.coursesInTree(courseDtos, selected).length > 0 ? null :
              <p className="empty">No courses in this folder yet - drag a course onto its tab.</p>
            ) :
            <ListOfCourseCards className="list-of-courses" courseDtos={visible} wrapCard={this.wrapCard}/>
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
        <ListOfCourseCards className="list-of-courses" courseDtos={courseDtos}/>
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
