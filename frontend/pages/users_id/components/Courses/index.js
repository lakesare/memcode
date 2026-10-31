import api from '~/api';
import MyModel from '~/models/MyModel';
import MyDuck from '~/ducks/MyDuck';
import SettingsDuck from '~/ducks/SettingsDuck';

import { Link } from 'react-router';
import ListOfCourseCards from '~/appComponents/ListOfCourseCards';
import Loading from '~/components/Loading';
import StandardTooltip from '~/components/StandardTooltip';
import CreateCourseButton from '~/components/CreateCourseButton';
import AnkiImportModal from '~/appComponents/AnkiImportModal';
import FolderTabs from '~/components/FolderTabs';
import folderTabsCss from '~/components/FolderTabs/index.scss';
import folderTree from '~/components/FolderTabs/folderTree';
import ImportCoursesModal from './components/ImportCoursesModal';
import PublicFolderModal from './components/PublicFolderModal';
import phoneMedia from '~/services/phoneMedia';
import Icon from '~/components/Icon';
import SignInButtons from '~/appComponents/SignInButtons';

import css from './index.scss';

// [claude comment] given to every new user at signup (backend/api/AuthApi/services/setupNewUser.js)
const welcomeCourseId = 6868;

// [claude comment] the folder "Add as flashcard" in the reader puts book courses into (placeInBooksFolder in CourseFolderApi) - shown on the right, next to "All"
const ifBooksFolder = folderTree.ifTopLevelNamed('Books');

// [claude comment] the folder open when the page was left, so coming back to the page shows the same folder
let lastSelectedFolder = null;

// [claude comment] the folder tab counts of the user's own page from its last complete load - shown until the courses they made but don't learn arrive, so the tabs don't grow (and wrap onto another line) once they do
const savedCountsKey = (userId) => `courses.folderCounts.${userId}`;

const readSavedCounts = (userId) => {
  try {
    const counts = JSON.parse(localStorage.getItem(savedCountsKey(userId)));
    return counts && typeof counts === 'object' ? counts : null;
  } catch {
    return null;
  }
};

const readIfShowingNotLearned = () => {
  try {
    return localStorage.getItem('courses.ifShowingNotLearned') !== 'false';
  } catch {
    return true;
  }
};

// [claude comment] the leftmost folder of the top row, "All" when there's none
const firstFolderIdOf = (folders) => {
  const first = folders.find((f) => !f.parentId && !ifBooksFolder(f));
  return first ? first.id : 'unsorted';
};

const publicFoldersOf = (props) =>
  !props.isCurrentUser && props.publicFolders && props.publicFolders.length > 0 ? props.publicFolders : null;

const publicPlacementsOf = (props) =>
  !props.isCurrentUser && props.publicPlacements ? Object.fromEntries(props.publicPlacements.map((p) => [p.courseId, p.folderId])) : {};

const initialSelectedFolderOf = (props) => {
  const folders = publicFoldersOf(props);
  if (props.initialFolderId) {
    return props.initialFolderId;
  } else if (props.isCurrentUser) {
    // [claude comment] with a focus, the page opens on it (defaultFolderIdOf once the folders are there) rather than on the folder open when the page was left
    return props.Settings.focusedFolderId || props.Settings.focusedCourseId ? null : lastSelectedFolder;
  } else {
    return folders ? firstFolderIdOf(folders) : null;
  }
};

// [claude comment] "Ch. 2" before "Ch. 10"
const byTitle = (courseDtos) =>
  [...courseDtos].sort((a, b) => a.course.title.localeCompare(b.course.title, undefined, { numeric: true, sensitivity: 'base' }));

class Courses extends React.Component {
  static propTypes = {
    My: PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired,
    currentUser: PropTypes.oneOfType([PropTypes.object, PropTypes.bool]),
    Settings: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired,
    userId: PropTypes.number.isRequired,
    isCurrentUser: PropTypes.bool.isRequired,
    folderToOpen: PropTypes.object,
    // [claude comment] /folders/:id - the folder the page opens on
    initialFolderId: PropTypes.number,
    ifFolderLink: PropTypes.bool,
    // [claude comment] () => the page leaves the shared link's view for the folder tabs
    onLeaveFolderLink: PropTypes.func,
    // [claude comment] on someone else's page: their public folders ({ id, name, parentId, ifPublic }) and which of their public courses are in which ([{ courseId, folderId }]) - null on the user's own page
    publicFolders: PropTypes.array,
    publicPlacements: PropTypes.array,
    // [claude comment] someone else's page opened by the link of a folder that is private ('private') or gone ('missing')
    folderNotice: PropTypes.oneOf(['private', 'missing']),
    username: PropTypes.string,
    // [claude comment] (selectedFolder) => the folder shown changed - 'everything', 'unsorted' or a folder id, null while the folders aren't loaded
    onSelectedFolderChange: PropTypes.func,
    // [claude comment] false until the page's server copy brings createdCourses (on the user's own page they show before it)
    ifCreatedCoursesLoaded: PropTypes.bool,
    createdCourses: PropTypes.array.isRequired
  }

  state = {
    // [claude comment] null until loaded (or when they can't be loaded, e.g. offline) - courses then show without folders
    folders: publicFoldersOf(this.props),
    // [claude comment] { [courseId]: folderId } - a course with none (or null) is in "All"
    placements: publicPlacementsOf(this.props),
    // [claude comment] 'everything' (every course, by clicking the "Courses" heading), 'unsorted' (courses in no folder) or a folder id - starts on the leftmost folder
    selectedFolder: initialSelectedFolderOf(this.props),
    draggedCourseId: null,
    // [claude comment] while "Bulk import courses" is open
    ifImporting: false,
    // [claude comment] the folder "New course inside" makes the course in
    createInFolderId: null,
    // [claude comment] whether the courses the user made but isn't learning are shown - switched in the folders "⋯" menu
    ifShowingNotLearned: readIfShowingNotLearned(),
    // [claude comment] a folder change just failed because the server can't be reached - folders are read-only offline
    ifChangeFailedOffline: false,
    // [claude comment] on a phone the folder picker is the heading, and the folders nested in the open one show as sections under its courses
    ifPhone: phoneMedia.ifPhone(),
    speLearnFolder: {},
    speMakePublic: {},
    // [claude comment] courses made public from a folder's bar - public before the courses are loaded again
    madePublicCourseIds: [],
    // [claude comment] the folder being made public while it has private courses - see PublicFolderModal
    publicFolderPrompt: null,
    // [claude comment] the folder whose link was just copied, for "Link copied"
    linkCopiedFolderId: null
  }

  componentDidMount = () => {
    // [claude comment] a card dropped into another folder leaves the page before its own dragend - this one still comes
    document.addEventListener('dragend', this.onCardDragEnd);
    this.unsubscribePhoneMedia = phoneMedia.subscribe(() => this.setState({ ifPhone: phoneMedia.ifPhone() }));
    // [claude comment] someone else's folders come with the page, so the folder of a shared link is open from the start
    if (this.state.folders && this.props.onSelectedFolderChange) this.props.onSelectedFolderChange(this.state.selectedFolder);
    if (this.props.isCurrentUser) {
      // [claude comment] the folders loaded with the courses (MyDuck) show at once; load() brings a fresh copy
      if (this.props.My.courseFolders) this.showFolders(this.props.My.courseFolders, this.props.My.coursePlacements);
      this.load();
    }
  }

  componentDidUpdate = (prevProps, prevState) => {
    if (this.props.isCurrentUser && this.props.ifCreatedCoursesLoaded !== false && this.state.folders) this.saveCounts();
    if (this.props.isCurrentUser) lastSelectedFolder = this.state.selectedFolder;
    if (!this.props.isCurrentUser && (this.props.publicFolders !== prevProps.publicFolders || this.props.publicPlacements !== prevProps.publicPlacements)) {
      const folders = publicFoldersOf(this.props);
      this.setState((state) => ({
        folders,
        placements: publicPlacementsOf(this.props),
        selectedFolder: folders && (state.selectedFolder === 'unsorted' || state.selectedFolder === 'everything' || folders.some((f) => f.id === state.selectedFolder)) ? state.selectedFolder : initialSelectedFolderOf(this.props)
      }));
    }
    if (this.props.initialFolderId && this.props.initialFolderId !== prevProps.initialFolderId && this.state.folders && this.state.folders.some((f) => f.id === this.props.initialFolderId)) {
      this.setState({ selectedFolder: this.props.initialFolderId });
    }
    // [claude comment] a link to the plain /users/:id (the avatar) from a folder's address - picking "All" or "Other courses" also leaves the folder's address, but with no folder selected
    if (!this.props.initialFolderId && prevProps.initialFolderId && this.state.folders && typeof this.state.selectedFolder === 'number') {
      this.setState({ selectedFolder: this.defaultFolderIdOf(this.state.folders) });
    }
    // [claude comment] on the user's own page only while the address is already a folder's, so /users/:id stays as it is
    if (this.state.folders && this.state.selectedFolder !== prevState.selectedFolder && (!this.props.isCurrentUser || window.location.pathname.includes('/folders/'))) this.showFolderInUrl();
    if ((this.state.selectedFolder !== prevState.selectedFolder || !prevState.folders !== !this.state.folders) && this.props.onSelectedFolderChange) {
      this.props.onSelectedFolderChange(this.state.folders ? this.state.selectedFolder : null);
    }
    if (this.props.isCurrentUser && !prevProps.isCurrentUser) this.load();
    if (!this.props.isCurrentUser && (prevProps.isCurrentUser || prevProps.userId !== this.props.userId)) this.loadPublicFolders();
    const folderToOpen = this.props.folderToOpen;
    if (folderToOpen && folderToOpen !== prevProps.folderToOpen && this.state.folders && this.state.folders.some((f) => f.id === folderToOpen.folderId)) {
      // [claude comment] clicking the bar of the folder already open goes back to the folder the page opens on
      this.setState((state) => ({
        selectedFolder: this.pathOf(state.selectedFolder).some((f) => f.id === folderToOpen.folderId) ? this.defaultFolderIdOf(state.folders) : folderToOpen.folderId
      }));
    }
    // [claude comment] the header's course list and the reviews narrow to the focused folder with this copy
    if (this.props.isCurrentUser && this.state.folders && (this.state.folders !== prevState.folders || this.state.placements !== prevState.placements)) {
      this.props.MyActions.setCourseFolders(this.state.folders, this.state.placements);
    }
  }

  componentWillUnmount = () => {
    this.unmounted = true;
    clearTimeout(this.offlineMessageTimeout);
    clearTimeout(this.linkCopiedTimeout);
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
        selectedFolder: ifSelectedExists ? state.selectedFolder : this.defaultFolderIdOf(folders, placements)
      };
    })

  load = () =>
    this.props.MyActions.apiGetCourseFolders()
      .then(({ folders, placements }) => !this.unmounted && this.showFolders(folders, placements))
      .catch(() => {})

  // [claude comment] on someone else's page a public folder has its own link, so the address follows the open folder - without the router, which would load the page again
  showFolderInUrl = () => {
    const path = typeof this.state.selectedFolder === 'number' ? this.urlOfFolder(this.state.selectedFolder) : `/users/${this.props.userId}`;
    if (window.location.pathname !== path) window.history.replaceState(window.history.state, '', path);
  }

  urlOfFolder = (folderId) => `/users/${this.props.userId}/folders/${folderId}`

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

  // [claude comment] on the user's own page: the focused folder, or the folder the focused course is in - null for neither, or a course in no folder
  focusedFolderIdOf = (placements) => {
    if (!this.props.isCurrentUser) return null;
    const { focusedFolderId, focusedCourseId } = this.props.Settings;
    if (focusedFolderId) return focusedFolderId;
    const placedIn = focusedCourseId && placements ? placements[focusedCourseId] : null;
    return placedIn ? placedIn : null;
  }

  // [claude comment] the page opens on the focused folder (or that of the focused course), so the folders leading to it are open; otherwise on the leftmost one
  defaultFolderIdOf = (folders, placements = this.state.placements) => {
    const focusedId = this.focusedFolderIdOf(placements);
    const focusedFolder = focusedId ? folders.find((f) => f.id === focusedId) : null;
    return focusedFolder ? focusedFolder.id : firstFolderIdOf(folders);
  }

  // [claude comment] on the user's own page their public courses show a globe, as their public folders do
  getCourseDtos = () => {
    const ifShowingPublicMark = this.props.isCurrentUser;
    const createdCourses = this.props.createdCourses
      .map((dto) => ({ ...dto, type: 'simple', ifShowingPublicMark: ifShowingPublicMark && dto.course.user_id === this.props.userId }));
    if (this.props.isCurrentUser) {
      const myCourses = this.props.My.courses.map(MyModel.dtoToCourseCardProps)
        .map((dto) => ({ ...dto, type: 'learnReview', ifShowingPublicMark: dto.course.user_id === this.props.userId }));
      MyModel.sortByHowMuchToDo(myCourses);
      // [claude comment] the focused course first, however much it has to review
      const focusedIndex = myCourses.findIndex((dto) => dto.course.id === this.props.Settings.focusedCourseId);
      if (focusedIndex > 0) myCourses.unshift(...myCourses.splice(focusedIndex, 1));
      const withMadePublic = (dto) => (this.state.madePublicCourseIds.includes(dto.course.id) ? { ...dto, course: { ...dto.course, if_public: true } } : dto);

      const additionalCourses = this.state.ifShowingNotLearned ?
        byTitle(createdCourses.filter((dto) => !myCourses.some((dto2) => dto2.course.id === dto.course.id))) :
        [];

      return [...myCourses, ...additionalCourses].map(withMadePublic);
    } else {
      return byTitle(createdCourses);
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

  // [claude comment] the courses of a folder and then those of the folders nested in it, in the order of their tabs
  coursesInTree = (courseDtos, folderId) =>
    folderTree.treeOf(this.state.folders, folderId, ifBooksFolder).flatMap((id) => this.coursesIn(courseDtos, id))

  // [claude comment] every course, folder by folder in the order of the tabs, "All" last
  // [claude comment] in the "most to review" order of getCourseDtos, not grouped by folder
  everyCourse = (courseDtos) => {
    const shownCourses = this.childrenOf(null).flatMap((f) => this.coursesInTree(courseDtos, f.id)).concat(this.coursesIn(courseDtos, null));
    return courseDtos.filter((dto) => shownCourses.includes(dto));
  }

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
    this.setState((state) => ({ folders: folderTree.swapWithNeighbour(state.folders, folderId, direction, ifBooksFolder) }));
    api.post.CourseFolderApi.moveFolder(false, { folderId, direction }).then(this.saveFoldersOffline, this.onChangeFailed);
  }

  nestFolder = (folderId, parentId, beforeFolderId) => {
    this.setState((state) => ({ folders: folderTree.nestedInto(state.folders, folderId, parentId, beforeFolderId) }));
    api.post.CourseFolderApi.nestFolder(false, { folderId, parentId, beforeFolderId }).then(this.saveFoldersOffline, this.onChangeFailed);
  }

  // [claude comment] the courses and folders inside move up into the folder it was in (as deleteFolder on the server does)
  deleteFolder = (folderId) => {
    this.setState((state) => {
      const { folders, parentId } = folderTree.withoutFolder(state.folders, folderId);
      return {
        folders,
        placements: Object.fromEntries(Object.entries(state.placements).map(([courseId, placedIn]) => [courseId, placedIn === folderId ? parentId : placedIn])),
        selectedFolder: parentId ? parentId : 'unsorted'
      };
    });
    api.post.CourseFolderApi.deleteFolder(false, { folderId }).then(this.saveFoldersOffline, this.onChangeFailed);
  }

  // [claude comment] the folder and every folder nested in it
  setFolderPublic = (folderId, ifPublic) => {
    this.setState((state) => {
      const ids = [folderId];
      for (let i = 0; i < ids.length; i++) state.folders.filter((f) => f.parentId === ids[i]).forEach((f) => ids.push(f.id));
      return { folders: state.folders.map((f) => (ids.includes(f.id) ? { ...f, ifPublic } : f)) };
    });
    api.post.CourseFolderApi.setFolderPublic(false, { folderId, ifPublic }).then(this.saveFoldersOffline, this.onChangeFailed);
  }

  // [claude comment] a folder with private courses asks first whether to make them public too
  switchFolderPublic = (folder) => {
    const privateCourses = this.coursesInTree(this.getCourseDtos(), folder.id).filter((dto) => !dto.course.if_public);
    if (!folder.ifPublic && privateCourses.length > 0) {
      this.setState({ publicFolderPrompt: { folderId: folder.id } });
    } else {
      this.setFolderPublic(folder.id, !folder.ifPublic);
    }
  }

  renderPublicFolderModal = (courseDtos) => {
    const folder = this.state.folders.find((f) => f.id === this.state.publicFolderPrompt.folderId);
    const courses = this.coursesInTree(courseDtos, folder.id);
    const privateCourses = courses.filter((dto) => !dto.course.if_public);
    const close = () => this.setState({ publicFolderPrompt: null });
    return <PublicFolderModal
      folder={folder}
      nOfCourses={courses.length}
      nOfPrivate={privateCourses.length}
      nOfOwnPrivate={privateCourses.filter((dto) => dto.course.user_id === this.props.userId).length}
      onShareAll={() => { close(); this.setFolderPublic(folder.id, true); this.makeCoursesPublic(folder.id); }}
      onShareOnlyPublic={() => { close(); this.setFolderPublic(folder.id, true); }}
      onClose={close}
    />;
  }

  toggleFocus = (folderId) => {
    this.props.SettingsActions.updateSetting('focusedCourseId', null);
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

  globeRef = React.createRef()

  createCourseTogglerRef = React.createRef()

  // ___public folders
  // [claude comment] whether the folder's link shows something: a public course in a public folder, in this folder or in one nested in it
  ifHasSharedCourses = (folderId) =>
    this.coursesInTree(this.getCourseDtos(), folderId).some((dto) => dto.course.if_public && this.publicFolderOf(this.folderIdOf(dto.course.id)))

  publicFolderOf = (folderId) => this.state.folders.find((f) => f.id === folderId && f.ifPublic)

  copyLink = (folderId) => {
    navigator.clipboard.writeText(`${window.location.origin}${this.urlOfFolder(folderId)}`).then(() => {
      this.setState({ linkCopiedFolderId: folderId });
      clearTimeout(this.linkCopiedTimeout);
      this.linkCopiedTimeout = setTimeout(() => this.setState({ linkCopiedFolderId: null }), 2000);
    }, () => {});
  }

  makeCoursesPublic = (folderId) => {
    if (this.state.speMakePublic.status === 'request') return;
    api.post.CourseFolderApi.makeCoursesPublic((speMakePublic) => this.setState({ speMakePublic }), { folderId })
      .then(({ courseIds }) => {
        this.setState((state) => ({ madePublicCourseIds: [...state.madePublicCourseIds, ...courseIds] }));
        this.props.MyActions.apiGetCourses();
      });
  }

  learnFolder = (folderId) => {
    if (this.state.speLearnFolder.status === 'request') return;
    api.post.CourseFolderApi.learnFolder(
      (speLearnFolder) => {
        this.setState({ speLearnFolder: { ...speLearnFolder, folderId } });
        if (speLearnFolder.status === 'success') {
          this.props.MyActions.apiGetCourses();
          this.props.MyActions.apiGetCourseFolders().catch(() => {});
        }
      },
      { folderId }
    );
  }

  // ___rendering
  renderCopyLink = (folderId) =>
    <button type="button" className="copy-link" onClick={() => this.copyLink(folderId)} aria-label="Copy link" title="Copy link">
      <Icon name="link"/><span className="text">{this.state.linkCopiedFolderId === folderId ? 'Link copied' : 'Copy link'}</span>
    </button>

  // [claude comment] for the folders others see: what "Learn all" starts learning, the folder's courses and those of the folders nested in it
  renderLearnAll = (folderId, courses) => {
    const notLearned = courses.filter((dto) => !this.props.My.courses.some((myDto) => myDto.course.id === dto.course.id));
    const spe = this.state.speLearnFolder.folderId === folderId ? this.state.speLearnFolder : {};
    const coursesText = (n) => (n === 1 ? 'this course' : `all ${n} courses`);
    if (!this.props.currentUser) {
      return <StandardTooltip
        width={270}
        tooltipEl={
          <div className="save-progress-tooltip">
            <p>Sign up, and Memcode adds {coursesText(courses.length)} to your courses and shows you each flashcard again right before you'd forget it.</p>
            <SignInButtons text="Sign up with"/>
          </div>
        }
        // [claude comment] the lighter tooltip, as it opens over the course cards, which have the colour of the usual one
        tooltipProps={{ interactive: true, trigger: 'mouseenter click', placement: 'bottom', appendTo: () => document.body, className: 'standard-tooltip -dark' }}
      >
        <button type="button" className="button learn-all">Learn {coursesText(courses.length)}</button>
      </StandardTooltip>;
    } else if (notLearned.length === 0) {
      return <>
        <span className="learning-all"><span className="check">✓</span>Learning {coursesText(courses.length)}</span>
        <Link className="my-courses-link" to={`/users/${this.props.currentUser.id}`}>My courses →</Link>
      </>;
    } else {
      return <button type="button" className="button learn-all" disabled={spe.status === 'request'} onClick={() => this.learnFolder(folderId)}>
        {
          spe.status === 'request' ? 'Starting...' :
          notLearned.length === courses.length ? `Learn ${coursesText(courses.length)}` :
          `Learn the other ${notLearned.length} ${notLearned.length === 1 ? 'course' : 'courses'}`
        }
      </button>;
    }
  }

  // [claude comment] only the courses the user made can be made public from here - private courses of others are ones the user is a coauthor of
  renderPrivateCoursesTooltip = (folderId, privateCourses, nOfCourses) => {
    const ownCourses = privateCourses.filter((dto) => dto.course.user_id === this.props.userId);
    const n = privateCourses.length;
    return <div className="private-courses-tooltip">
      <p>
        {n} {n === 1 ? 'course in this folder is' : 'courses in this folder are'} private, so only you see {n === 1 ? 'it' : 'them'}.
        {ownCourses.length > 0 && <><br/>If you want to make {ownCourses.length === 1 ? 'it' : 'them'} public, press the button below.</>}
      </p>
      {ownCourses.length < n && <p>{n - ownCourses.length} of them {n - ownCourses.length === 1 ? 'was' : 'were'} made by someone else - only the author can make {n - ownCourses.length === 1 ? 'it' : 'them'} public.</p>}
      {
        ownCourses.length > 0 &&
        <button type="button" className="button -purple -move-up-on-hover make-public-button" disabled={this.state.speMakePublic.status === 'request'} onClick={() => this.makeCoursesPublic(folderId)}>
          {this.state.speMakePublic.status === 'request' ? 'Making public...' : ownCourses.length === n ? (nOfCourses === 1 ? 'Make this course public' : `Make all ${nOfCourses} courses public`) : `Make your ${ownCourses.length} ${ownCourses.length === 1 ? 'course' : 'courses'} public`}
        </button>
      }
      <Loading enabledStatuses={['failure']} spe={this.state.speMakePublic}/>
    </div>;
  }

  // [claude comment] under the tabs, for a public folder: on someone else's page what's in it and "Learn all"; on the user's own page how much of it others see
  renderFolderBar = (courseDtos) => {
    const folderId = this.state.selectedFolder;
    if (typeof folderId !== 'number' || !this.state.folders.some((f) => f.id === folderId)) return null;
    const courses = this.coursesInTree(courseDtos, folderId);
    const nOfProblemsOf = (dto) => (dto.amountOfProblems !== undefined ? dto.amountOfProblems : dto.problems.length);
    if (this.props.isCurrentUser) {
      const publicFolder = this.publicFolderOf(folderId);
      if (!publicFolder) return null;
      const privateCourses = courses.filter((dto) => !dto.course.if_public);
      const note = <span className="public-note">
        <span className="globe" ref={this.globeRef}><Icon name="public"/></span>
        <span>
          Public folder
          {privateCourses.length > 0 && ` · others see ${courses.length - privateCourses.length} of ${courses.length} courses`}
        </span>
      </span>;
      return <div className="folder-bar -own">
        {
          privateCourses.length > 0 ?
            <StandardTooltip
              width={340}
              tooltipProps={{
                interactive: true,
                placement: 'bottom-start',
                appendTo: () => document.body,
                className: 'standard-tooltip -bright private-courses-tippy',
                // [claude comment] the arrow points at the globe, while the whole note opens the tooltip
                getReferenceClientRect: () => this.globeRef.current.getBoundingClientRect()
              }}
              tooltipEl={this.renderPrivateCoursesTooltip(folderId, privateCourses, courses.length)}
            >{note}</StandardTooltip> :
            note
        }
        {this.renderCopyLink(folderId)}
      </div>;
    } else {
      const nOfProblems = courses.reduce((sum, dto) => sum + nOfProblemsOf(dto), 0);
      return <div className="folder-bar">
        <span className="folder-stats">{courses.length} {courses.length === 1 ? 'course' : 'courses'} · {nOfProblems} flashcards</span>
        {courses.length > 0 && !this.state.folders.find((f) => f.id === folderId).ifContainer && this.renderLearnAll(folderId, courses)}
        {this.renderCopyLink(folderId)}
        <Loading enabledStatuses={['failure']} spe={this.state.speLearnFolder.folderId === folderId ? this.state.speLearnFolder : {}}/>
      </div>;
    }
  }

  // [claude comment] the switch shows only when there are such courses to show or hide
  renderGeneralMenuItems = (close) =>
    <>
      {
        this.state.folders.length > 0 &&
        <button type="button" role="menuitem" onClick={() => { close(); this.setState({ ifImporting: true }); }}>Bulk import courses</button>
      }
      {
        this.props.createdCourses.some((dto) => !this.props.My.courses.some((myDto) => myDto.course.id === dto.course.id)) &&
        <button type="button" role="menuitemcheckbox" aria-checked={this.state.ifShowingNotLearned} className="toggle" onClick={this.toggleNotLearned}>
          Courses I'm not learning
          <span className={`switch ${this.state.ifShowingNotLearned ? '-on' : ''}`}>{this.state.ifShowingNotLearned ? 'On' : 'Off'}</span>
        </button>
      }
    </>

  renderFolderMenuItems = (folder, close) => {
    const ifFocused = this.props.Settings.focusedFolderId === folder.id;
    return <>
      <button type="button" role="menuitemcheckbox" aria-checked={ifFocused} className="toggle" onClick={() => this.toggleFocus(folder.id)}>
        Focus
        <span className={`focus-switch-dot ${ifFocused ? '-on' : ''}`} aria-hidden="true"/>
      </button>
      {this.renderPublicMenuItems(folder, close)}
    </>;
  }

  // [claude comment] the menu closes on the click, which would take a modal opened from inside it along - so the course creation modal is opened through a toggler that stays on the page (renderCourseCreation)
  renderNewItemsInside = (folder, close) =>
    <button type="button" role="menuitem" onClick={() => { close(); this.setState({ createInFolderId: folder.id }, () => this.createCourseTogglerRef.current.click()); }}>New course inside</button>

  renderCourseCreation = () =>
    this.props.isCurrentUser &&
    <CreateCourseButton folderId={this.state.createInFolderId === null ? undefined : this.state.createInFolderId}>
      <button type="button" ref={this.createCourseTogglerRef} style={{ display: 'none' }} aria-hidden="true" tabIndex={-1}/>
    </CreateCourseButton>

  renderPublicMenuItems = (folder, close) =>
    <>
      <span className="separator"/>
      <button type="button" role="menuitemcheckbox" aria-checked={!!folder.ifPublic} className="toggle" onClick={() => { if (!folder.ifPublic) close(); this.switchFolderPublic(folder); }}>
        Public
        <span className={`switch ${folder.ifPublic ? '-on' : ''}`}>{folder.ifPublic ? 'On' : 'Off'}</span>
      </button>
      {
        this.ifHasSharedCourses(folder.id) &&
        <button type="button" role="menuitem" onClick={() => this.copyLink(folder.id)}>
          {this.state.linkCopiedFolderId === folder.id ? 'Link copied' : 'Copy link'}
        </button>
      }
    </>

  renderMark = (folder) =>
    this.props.isCurrentUser && folder.ifPublic && <span className="public-mark" title="Public"><Icon name="public"/></span>

  // [claude comment] the tab of the focused folder (or of the folder the focused course is in), or while it isn't shown (a folder it is in isn't open) the shown tab of the folder it is in - in the picker on a phone, which lists every folder, that folder itself
  focusDotFolderId = () => {
    const focusedId = this.focusedFolderIdOf(this.state.placements);
    if (!focusedId || this.state.ifPhone) return focusedId;
    const path = this.pathOf(focusedId);
    const openIds = typeof this.state.selectedFolder === 'number' ? this.pathOf(this.state.selectedFolder).map((f) => f.id) : [];
    const shownCount = path.findIndex((f, i) => i > 0 && !openIds.includes(path[i - 1].id));
    const shown = path[shownCount === -1 ? path.length - 1 : shownCount - 1];
    return shown ? shown.id : null;
  }

  renderMarkAfter = (folder) =>
    this.props.isCurrentUser && this.focusDotFolderId() === folder.id && <span className="focus-dot" aria-label="Focused"/>

  // [claude comment] "All", then the folders down to the open one, as tabs - "All" or a folder above shows the folder tabs (the open folder of "All" being the first one)
  renderFolderPath = (courseDtos, folderId) => {
    const path = this.pathOf(folderId);
    const leaveTo = (selectedFolder) => {
      this.props.onLeaveFolderLink();
      this.setState({ selectedFolder });
    };
    return <div className={folderTabsCss.folderTabs}>
      <nav className="folder-tabs folder-path" aria-label="Folder path">
        <button type="button" className="folder-tab" onClick={() => leaveTo(this.defaultFolderIdOf(this.state.folders))}>All</button>
        {path.map((f) =>
          <React.Fragment key={f.id}>
            <span className="separator">·</span>
            <button
              type="button"
              className={`folder-tab ${f.id === folderId ? '-active' : ''}`}
              aria-current={f.id === folderId ? 'page' : undefined}
              onClick={() => { if (f.id !== folderId) leaveTo(f.id); }}
            >
              {f.name}<span className="count">{this.coursesInTree(courseDtos, f.id).length}</span>
            </button>
          </React.Fragment>
        )}
      </nav>
    </div>;
  }

  renderFolders = (courseDtos) =>
    <FolderTabs
      folders={this.state.folders}
      ifPinned={ifBooksFolder}
      selected={this.state.selectedFolder}
      onSelect={(selectedFolder) => this.setState({ selectedFolder })}
      countOf={(folderId) => (this.props.isCurrentUser ? this.dueOf(this.coursesInTree(courseDtos, folderId)) : this.countOf(folderId, this.coursesInTree(courseDtos, folderId).length))}
      allCount={this.props.isCurrentUser ? this.dueOf(this.coursesIn(courseDtos, null)) : undefined}
      ifCountsAreDue={this.props.isCurrentUser}
      ownCountOf={(folderId) => this.countOf(`own:${folderId}`, this.coursesIn(courseDtos, folderId).length)}
      ifDragging={!!this.state.draggedCourseId}
      draggedFromFolderId={this.state.draggedCourseId ? this.folderIdOf(this.state.draggedCourseId) : undefined}
      onDrop={(folderId) => { if (this.state.draggedCourseId) { this.placeCourses([this.state.draggedCourseId], folderId); this.setState({ draggedCourseId: null }); } }}
      itemName="course"
      onCreateFolder={this.createFolder}
      onRenameFolder={this.renameFolder}
      onMoveFolder={this.moveFolder}
      onNestFolder={this.nestFolder}
      onDeleteFolder={this.deleteFolder}
      everythingCount={this.countOf('everything', this.everyCourse(courseDtos).length)}
      renderGeneralMenuItems={this.renderGeneralMenuItems}
      renderFolderMenuItems={this.renderFolderMenuItems}
      renderNewItemsInside={this.renderNewItemsInside}
      renderMark={this.renderMark}
      renderMarkAfter={this.renderMarkAfter}
      ifReadOnly={!this.props.isCurrentUser}
      allName={this.props.isCurrentUser ? 'All' : 'Other courses'}
    />

  // [claude comment] on the user's own page the tabs show how many flashcards are due for review in the folder - null (no number) when none are
  dueOf = (courseDtos) => {
    const due = courseDtos.reduce((sum, dto) => sum + (dto.amountOfProblemsToReview ? dto.amountOfProblemsToReview : 0), 0);
    return due > 0 ? due : null;
  }

  countsOf = (courseDtos) => {
    const counts = { everything: this.everyCourse(courseDtos).length, 'own:null': this.coursesIn(courseDtos, null).length };
    this.state.folders.forEach((f) => {
      counts[f.id] = this.coursesInTree(courseDtos, f.id).length;
      counts[`own:${f.id}`] = this.coursesIn(courseDtos, f.id).length;
    });
    return counts;
  }

  // [claude comment] the count so far, or the saved one while the courses the user made aren't here yet
  countOf = (key, count) => {
    if (!this.props.isCurrentUser || this.props.ifCreatedCoursesLoaded !== false) return count;
    if (this.savedCounts === undefined) this.savedCounts = readSavedCounts(this.props.userId);
    return this.savedCounts && this.savedCounts[key] !== undefined ? Math.max(count, this.savedCounts[key]) : count;
  }

  saveCounts = () => {
    const json = JSON.stringify(this.countsOf(this.getCourseDtos()));
    if (json === this.savedCountsJson) return;
    this.savedCountsJson = json;
    try { localStorage.setItem(savedCountsKey(this.props.userId), json); } catch { /* [claude comment] the tabs then grow once the courses arrive */ }
  }

  // [claude comment] courses are dragged between folders only on the user's own page
  cardWrapper = () => (this.props.isCurrentUser ? this.wrapCard : undefined)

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

  // [claude comment] the folder's own courses, then a section for each folder nested in it that has courses
  renderSections = (courseDtos, folderId) =>
    <>
      {this.coursesIn(courseDtos, folderId).length > 0 && <ListOfCourseCards className="list-of-courses" courseDtos={this.coursesIn(courseDtos, folderId)} wrapCard={this.cardWrapper()}/>}
      {this.childrenOf(folderId).filter((f) => this.coursesInTree(courseDtos, f.id).length > 0).map((f) =>
        <section key={f.id} className="nested-folder">
          <h2>
            <button type="button" onClick={() => this.setState({ selectedFolder: f.id })}>
              {f.name}<span className="count">{this.coursesInTree(courseDtos, f.id).length}</span>
            </button>
          </h2>
          <ListOfCourseCards className="list-of-courses" courseDtos={this.coursesInTree(courseDtos, f.id)} wrapCard={this.cardWrapper()}/>
        </section>
      )}
    </>

  renderFolderNotice = () =>
    this.props.folderNotice &&
    <div className="folder-notice" role="status">
      <span className="notice-icon"><Icon name="lock"/></span>
      <span className="notice-text">
        <span className="notice-title">{this.props.folderNotice === 'private' ? 'This folder is private' : 'This folder doesn\'t exist anymore'}</span>
        <span className="notice-description">
          {this.props.folderNotice === 'private' ? `${this.props.username} keeps it to themselves for now.` : 'It may have been deleted or moved.'} Here are their public courses.
        </span>
      </span>
    </div>

  ifOnlyWelcomeCourse = (courseDtos) =>
    this.props.isCurrentUser && courseDtos.length === 1 && courseDtos[0].course.id === welcomeCourseId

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
      const ifShowingFolders = (this.state.folders.length > 0 || courseDtos.length > 0) && !this.ifOnlyWelcomeCourse(courseDtos);
      // [claude comment] a folder opened by its address (a shared link): its name as the title and the path to it in place of the folder tabs, on every screen
      const ifSharedFolder = !this.props.folderNotice && ifShowingFolders && this.props.ifFolderLink && typeof selected === 'number';
      return <section className={`${css.main} ${this.state.ifPhone && ifShowingFolders && !ifSharedFolder ? '-with-picker' : ''}`}>
        {
          ifSharedFolder ?
            <h1>{this.state.folders.find((f) => f.id === selected).name}</h1> :
            <h1>
              <button
                type="button"
                className={`every-course ${selected === 'everything' ? '-active' : ''}`}
                onClick={() => this.setState({ selectedFolder: 'everything' })}
                title="Show every course"
              >Courses</button>
              {this.state.ifChangeFailedOffline && <span className="offline-message">Folders can't be changed offline.</span>}
            </h1>
        }
        {this.renderFolderNotice()}
        {ifShowingFolders && (ifSharedFolder ? this.renderFolderPath(courseDtos, selected) : this.renderFolders(courseDtos))}
        {ifShowingFolders && this.renderFolderBar(courseDtos)}
        {
          courseDtos.length === 0 ?
            (this.props.isCurrentUser ? this.renderGetStarted('No courses yet. Make your own, or start learning one of the courses other people made.') : <p className="empty">No public courses yet.</p>) :
          typeof selected === 'number' && this.childrenOf(selected).length > 0 && this.coursesInTree(courseDtos, selected).length > 0 ?
            this.renderSections(courseDtos, selected) :
          visible.length === 0 ?
            (
              selected === 'unsorted' ? <p className="empty">Every course is in a folder.</p> :
              this.coursesInTree(courseDtos, selected).length > 0 ? null :
              !this.props.isCurrentUser ? <p className="empty">No public courses in this folder.</p> :
              <div className="no-courses">
                <p className="empty">No courses in this folder yet.<br/>To move a course here, drag it to the tab "{this.state.folders.find((f) => f.id === selected).name}" above.</p>
                <div className="buttons">
                  <CreateCourseButton folderId={selected}><button type="button" className="button create-course">Create a course</button></CreateCourseButton>
                </div>
              </div>
            ) :
            <>
              {
                this.ifOnlyWelcomeCourse(courseDtos) &&
                this.renderGetStarted('The welcome course below is a quick tour of Memcode - or skip it and make your first course.')
              }
              <ListOfCourseCards className="list-of-courses" courseDtos={visible} wrapCard={this.cardWrapper()}/>
            </>
        }
        {this.state.publicFolderPrompt && this.renderPublicFolderModal(courseDtos)}
        {this.renderCourseCreation()}
        {
          this.state.ifImporting &&
          <ImportCoursesModal
            folders={this.state.folders}
            ifPinned={ifBooksFolder}
            countOf={(folderId) => this.coursesInTree(courseDtos, folderId).length}
            initialFolderId={typeof selected === 'number' ? selected : null}
            courseDtos={courseDtos}
            folderIdOf={this.folderIdOf}
            onImport={(courseIds, folderId) => { this.setState({ ifImporting: false }); this.placeCourses(courseIds, folderId); }}
            onClose={() => this.setState({ ifImporting: false })}
          />
        }
      </section>;
    } else {
      return <section className={css.main}>
        <h1>Courses</h1>
        {this.renderFolderNotice()}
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
    Settings: state.global.Settings,
    currentUser: state.global.Authentication.currentUser
  }),
  (dispatch) => ({
    MyActions: MyDuck.getActions(dispatch),
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(Courses);
