import SettingsModal from '~/appComponents/SettingsModal';
import OfflineModal from '~/appComponents/OfflineModal';
import SettingsDuck from '~/ducks/SettingsDuck';

import css from './ProfileSettings.scss';

// [claude comment] under the avatar on the user's own page: Settings and Offline open their modals, Theme switches between the dark and the bright theme; a dot after Offline while it has a notice
class ProfileSettings extends React.Component {
  static propTypes = {
    Offline: PropTypes.object.isRequired,
    theme: PropTypes.string.isRequired,
    SettingsActions: PropTypes.object.isRequired
  }

  toggleTheme = () =>
    this.props.SettingsActions.updateSetting('theme', this.props.theme === 'dark' ? 'bright' : 'dark')

  render = () =>
    <nav className={css.profileSettings} aria-label="Settings">
      <SettingsModal toggler={<button type="button">Settings</button>}/>
      <span className="separator" aria-hidden="true">·</span>
      <OfflineModal toggler={
        <button type="button">
          Offline
          {this.props.Offline.notices.length > 0 && <span className="notice-dot" aria-label="New notice"/>}
        </button>
      }/>
      <span className="separator" aria-hidden="true">·</span>
      <button type="button" onClick={this.toggleTheme} title={this.props.theme === 'dark' ? 'Switch to the bright theme' : 'Switch to the dark theme'}>Theme</button>
    </nav>
}

export default connect(
  (state) => ({
    Offline: state.global.Offline,
    theme: state.global.Settings.theme
  }),
  (dispatch) => ({
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(ProfileSettings);
