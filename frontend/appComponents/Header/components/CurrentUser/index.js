import { Link } from 'react-router';
import NotificationsTogglerAndDropdown from './components/NotificationsTogglerAndDropdown';
import getUserAvatar from '~/services/getUserAvatar';
import clickShine, { resumeClickShine } from '~/services/clickShine';

import css from './index.scss';

// [claude comment] the avatar only goes to the user's page - Settings, Offline and the theme are on that page (ProfileSettings)
class CurrentUser extends React.Component {
  static propTypes = {
    currentUser: PropTypes.object.isRequired
  }

  state = {
    ifShining: false
  }

  componentDidMount = () => {
    resumeClickShine(this, 'ifShining', 'avatar');
  }

  componentWillUnmount = () => {
    clearTimeout(this.ifShiningTimeout);
  }

  // [claude comment] also when the click lands on the page that's already open
  shine = () => clickShine(this, 'ifShining', 'avatar')

  render = () =>
    <section className={`current-user ${css.currentUser}`}>
      <NotificationsTogglerAndDropdown currentUser={this.props.currentUser}/>
      <Link className={`avatar ${this.state.ifShining ? '-shining' : ''}`} to={`/users/${this.props.currentUser.id}`} onClick={this.shine}>
        <img src={getUserAvatar(this.props.currentUser)}/>
      </Link>
    </section>
}

export default CurrentUser;
