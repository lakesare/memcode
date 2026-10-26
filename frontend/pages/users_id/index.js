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
    location: PropTypes.object.isRequired,
    currentUser: orFalse(PropTypes.object).isRequired,
  }

  state = {
    speGetPage: {},
    // [claude comment] { folderId, key } - the folder a Skills bar asked the courses to open
    folderToOpen: null,
    // [claude comment] the folder the courses show, which Progress counts - see Courses' onSelectedFolderChange
    selectedFolder: null
  }

  componentDidMount = () => {
    this.apiGetPage();
  }

  componentDidUpdate = (prevProps) => {
    if (prevProps.match.params.id !== this.props.match.params.id) {
      this.apiGetPage();
    }
  }

  apiGetPage = () => {
    const userId = this.props.match.params.id;
    withOfflineFallback(
      (spe) => this.setState({ speGetPage: spe }),
      (dispatchSpe) => api.get.PageApi.getUserPage(dispatchSpe, { userId }),
      () => offlineFallbacks.getUserPage(userId)
    );
  }

  ifCurrentUser = () =>
    !!(this.props.currentUser && this.props.currentUser.id.toString() === this.props.match.params.id)

  // [claude comment] on the viewer's own page the username and avatar come from the login, which saving the profile settings updates - the page's server copy can be older (the service worker serves it from its cache first)
  renderPage = ({ user: pageUser, createdCourses, skills, stats, nOfBooks, bookStats }, ifCreatedCoursesLoaded = true) => {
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
          selectedFolder={this.state.selectedFolder}
        />
      </aside>

      <section className="created-courses">
        <Courses
          folderToOpen={this.state.folderToOpen}
          onSelectedFolderChange={(selectedFolder) => this.setState({ selectedFolder })}
          isCurrentUser={this.ifCurrentUser()}
          createdCourses={createdCourses}
          ifCreatedCoursesLoaded={ifCreatedCoursesLoaded}
        />
      </section>

      <Helmet>
        <title>{capitalize(user.username)}</title>
      </Helmet>
    </div>;
  }

  // [claude comment] the viewer's own page shows at once - the user from the login, the courses, folders, Skills and Progress from the app's state; what only the server knows (the courses they made but aren't learning) joins when the page arrives
  render = () => {
    const payload = this.state.speGetPage.status === 'success' ? this.state.speGetPage.payload : null;
    return <Main className={css.main}>
      {
        payload ? this.renderPage(payload) :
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
