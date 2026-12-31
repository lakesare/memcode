import { Link } from 'react-router';
import NotificationsDuck from '~/ducks/NotificationsDuck';
import getUserAvatar from '~/services/getUserAvatar';
import clickShine, { resumeClickShine } from '~/services/clickShine';

import css from './index.scss';

// [claude comment] the avatar only goes to the user's page, where Notifications are (ProfileLinks) - the count on it is how many notifications are new
class CurrentUser extends React.Component {
  static propTypes = {
    currentUser: PropTypes.object.isRequired,
    amountOfNewNotifications: PropTypes.number.isRequired,
    NotificationsActions: PropTypes.object.isRequired
  }

  state = {
    ifShining: false
  }

  componentDidMount = () => {
    resumeClickShine(this, 'ifShining', 'avatar');
    this.props.NotificationsActions.apiGetNotificationsAndStatsSilent(this.props.currentUser.id);
  }

  componentWillUnmount = () => {
    clearTimeout(this.ifShiningTimeout);
  }

  // [claude comment] also when the click lands on the page that's already open
  shine = () => clickShine(this, 'ifShining', 'avatar')

  render = () =>
    <section className={`current-user ${css.currentUser}`}>
      <div className="avatar-and-count">
        <Link className={`avatar ${this.state.ifShining ? '-shining' : ''}`} to={`/users/${this.props.currentUser.id}`} onClick={this.shine}>
          <img src={getUserAvatar(this.props.currentUser)}/>
        </Link>
        {
          this.props.amountOfNewNotifications > 0 &&
          <span className="amount-of-new-notifications">{this.props.amountOfNewNotifications}</span>
        }
      </div>
    </section>
}

export default connect(
  (state) => ({
    amountOfNewNotifications: NotificationsDuck.selectors.deriveAmountOfNewNotifications(state.global.Notifications)
  }),
  (dispatch) => ({
    NotificationsActions: dispatch(NotificationsDuck.getActions)
  })
)(CurrentUser);
