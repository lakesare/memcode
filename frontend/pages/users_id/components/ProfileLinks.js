import ProfileModal from '~/appComponents/ProfileModal';
import NotificationsDropdown from '~/appComponents/NotificationsDropdown';
import NotificationsDuck from '~/ducks/NotificationsDuck';
import { Link } from 'react-router';

import css from './ProfileLinks.scss';

// [claude comment] under the avatar on the user's own page: Edit opens the profile and account modal; Notifications opens the list of notifications, with a count while some are new; Books opens the library
class ProfileLinks extends React.Component {
  static propTypes = {
    amountOfNewNotifications: PropTypes.number.isRequired
  }

  render = () =>
    <nav className={css.profileLinks} aria-label="Your account">
      <ProfileModal toggler={<button type="button">Edit</button>}/>
      <span className="separator" aria-hidden="true">·</span>
      <NotificationsDropdown toggler={
        <button type="button">
          Notifications
          {this.props.amountOfNewNotifications > 0 && <span className="count">{this.props.amountOfNewNotifications}</span>}
        </button>
      }/>
      <span className="separator" aria-hidden="true">·</span>
      <Link to="/books">Books</Link>
    </nav>
}

export default connect(
  (state) => ({
    amountOfNewNotifications: NotificationsDuck.selectors.deriveAmountOfNewNotifications(state.global.Notifications)
  })
)(ProfileLinks);
