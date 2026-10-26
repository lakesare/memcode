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
    folderToOpen: null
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

  render = () =>
    <Main className={css.main}>
      <div className="space"/>

      <Loading spe={this.state.speGetPage}>{({ user, createdCourses }) =>
        <div className="container">
          <UserInfo
            speGetPage={this.state.speGetPage}
            onSelectFolder={this.ifCurrentUser() ? (folderId) => this.setState({ folderToOpen: { folderId, key: Date.now() } }) : undefined}
          />

          <section className="created-courses">
            <Courses
              folderToOpen={this.state.folderToOpen}
              isCurrentUser={this.ifCurrentUser()}
              createdCourses={createdCourses}
            />
          </section>

          <Helmet>
            <title>{capitalize(user.username)}</title>
          </Helmet>
        </div>
      }</Loading>
    </Main>
}

export default withRouter(connect(
  (state) => ({
    currentUser: state.global.Authentication.currentUser
  }),
)(Page_users_id));
