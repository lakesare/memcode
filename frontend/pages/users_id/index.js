import { Helmet } from 'react-helmet';
import withRouter from '~/services/withRouter';

import api from '~/api';
import withOfflineFallback from '~/services/offline/withOfflineFallback';
import offlineFallbacks from '~/services/offline/fallbacks';
import capitalize from '~/services/capitalize';
import orFalse from '~/services/orFalse';

import Loading from '~/components/Loading';
import Main from '~/appComponents/Main';
import UserInfo from './components/UserInfo';
import Courses from './components/Courses';

import css from './index.scss';

class Page_users_id extends React.Component {
  static propTypes = {
    match: PropTypes.object.isRequired,
    history: PropTypes.object.isRequired,
    currentUser: orFalse(PropTypes.object).isRequired
  }

  state = {
    speGetPage: {},
    // [claude comment] { folderId, key } - the folder a Skills bar asked the courses to open
    folderToOpen: null,
    // [claude comment] the folder the courses show, which Progress counts - see Courses' onSelectedFolderChange
    selectedFolder: null,
    // [claude comment] opened by a folder's address (a shared link): someone else's courses then show that folder with a folder picker as its title, rather than the folder tabs
    ifFolderLink: !!this.props.match.params.folderId
  }

  componentDidMount = () => {
    this.apiGetPage();
  }

  componentDidUpdate = (prevProps) => {
    // [claude comment] another folder of the same user needs no new page - the page has all their public folders, and fetching again would show the spinner in place of the whole page
    if (prevProps.match.params.id !== this.props.match.params.id || (!this.props.match.params.id && prevProps.match.params.folderId !== this.props.match.params.folderId)) {
      this.apiGetPage();
    }
    if (prevProps.match.params.id !== this.props.match.params.id) this.setState({ ifFolderLink: !!this.props.match.params.folderId });
    // [claude comment] e.g. the avatar in the header, a link to the plain /users/:id
    if (prevProps.match.params.folderId && !this.props.match.params.folderId) this.setState({ ifFolderLink: false });
  }

  // [claude comment] /users/:id, /users/:id/folders/:folderId, or an old /folders/:folderId link - which gets the address of the folder once its user is known
  apiGetPage = () => {
    const { id, folderId } = this.props.match.params;
    withOfflineFallback(
      (spe) => this.setState({ speGetPage: spe }),
      (dispatchSpe) => api.get.PageApi.getUserPage(dispatchSpe, { ...(id ? { userId: id } : {}), ...(folderId ? { folderId } : {}) }),
      () => (id ? offlineFallbacks.getUserPage(id) : Promise.resolve(undefined))
    ).then((payload) => {
      if (!id && payload && payload.folder) this.props.history.replace(`/users/${payload.user.id}/folders/${payload.folder.id}`);
    }, () => {});
  }

  payload = () =>
    this.state.speGetPage.status === 'success' ? this.state.speGetPage.payload : null

  pageUserId = () => {
    if (this.props.match.params.id) {
      return parseInt(this.props.match.params.id);
    } else {
      const payload = this.payload();
      return payload && payload.folder && payload.folder.id === parseInt(this.props.match.params.folderId) ? payload.user.id : null;
    }
  }

  ifCurrentUser = () =>
    !!(this.props.currentUser && this.props.currentUser.id === this.pageUserId())

  folderIdToOpen = () =>
    this.props.match.params.folderId ? parseInt(this.props.match.params.folderId) : null

  titleOf = (user, publicFolders) => {
    const folder = typeof this.state.selectedFolder === 'number' && publicFolders ? publicFolders.find((f) => f.id === this.state.selectedFolder) : null;
    return folder ? `${folder.name} · ${capitalize(user.username)}` : capitalize(user.username);
  }

  // [claude comment] on the viewer's own page the username and avatar come from the login, which saving the profile settings updates - the page's server copy can be older (the service worker serves it from its cache first)
  renderPage = ({ user: pageUser, createdCourses, skills, stats, nOfBooks, bookStats, publicFolders, publicPlacements, folderNotice }, ifCreatedCoursesLoaded = true) => {
    const user = this.ifCurrentUser() ? { ...pageUser, ...this.props.currentUser } : pageUser;
    return <div className="container page-layout">
      <aside className="aside">
        <UserInfo
          user={user}
          skills={skills}
          stats={stats}
          nOfBooks={nOfBooks}
          bookStats={bookStats}
          isCurrentUser={this.ifCurrentUser()}
          onSelectFolder={this.ifCurrentUser() ? (folderId) => this.setState({ folderToOpen: { folderId, key: Date.now() } }) : undefined}
          selectedFolder={this.ifCurrentUser() ? this.state.selectedFolder : null}
          onAvatarClick={() => this.setState({ ifFolderLink: false })}
        />
      </aside>

      <section className="created-courses">
        <Courses
          key={user.id}
          userId={user.id}
          initialFolderId={folderNotice ? null : this.folderIdToOpen()}
          folderNotice={this.ifCurrentUser() || !this.props.match.params.folderId ? null : folderNotice}
          username={user.username}
          publicFolders={publicFolders}
          publicPlacements={publicPlacements}
          folderToOpen={this.state.folderToOpen}
          onSelectedFolderChange={(selectedFolder) => this.setState({ selectedFolder })}
          isCurrentUser={this.ifCurrentUser()}
          createdCourses={createdCourses}
          ifCreatedCoursesLoaded={ifCreatedCoursesLoaded}
          ifFolderLink={this.state.ifFolderLink}
          onLeaveFolderLink={() => this.setState({ ifFolderLink: false })}
        />
      </section>

      <Helmet>
        <title>{this.titleOf(user, publicFolders)}</title>
      </Helmet>
    </div>;
  }

  // [claude comment] the viewer's own page shows at once - the user from the login, the courses, folders, Skills and Progress from the app's state; what only the server knows (the courses they made but aren't learning) joins when the page arrives
  render = () => {
    const payload = this.payload();
    return <Main className={css.main}>
      {
        payload && this.pageUserId() !== null ? this.renderPage(payload) :
        this.ifCurrentUser() ? this.renderPage({ user: this.props.currentUser, createdCourses: [], skills: null, stats: null, nOfBooks: null, bookStats: null }, false) :
        <Loading spe={this.state.speGetPage}/>
      }
    </Main>;
  }
}

export default withRouter(connect(
  (state) => ({
    currentUser: state.global.Authentication.currentUser
  }),
)(Page_users_id));
