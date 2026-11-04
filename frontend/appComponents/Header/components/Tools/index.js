import SettingsModal from '~/appComponents/SettingsModal';
import SettingsDuck from '~/ducks/SettingsDuck';
import clickShine from '~/services/clickShine';

import css from './index.scss';

const icons = {
  moon:     <path d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z"/>,
  sun:      <><circle cx="12" cy="12" r="4"/><path d="M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7"/></>,
  settings: <><path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/></>
};

// [claude comment] the theme button, and for signed-in users the button of the Settings modal - with a dot while Offline (a tab of Settings) has a notice
class Tools extends React.Component {
  static propTypes = {
    ifSignedIn: PropTypes.bool.isRequired,
    theme: PropTypes.string.isRequired,
    ifOfflineHasNotices: PropTypes.bool.isRequired,
    SettingsActions: PropTypes.object.isRequired
  }

  state = {
    ifThemeShining: false,
    ifSettingsShining: false
  }

  componentWillUnmount = () => {
    clearTimeout(this.ifThemeShiningTimeout);
    clearTimeout(this.ifSettingsShiningTimeout);
  }

  toggleTheme = () => {
    clickShine(this, 'ifThemeShining');
    this.props.SettingsActions.updateSetting('theme', this.props.theme === 'dark' ? 'bright' : 'dark');
  }

  renderIcon = (name) =>
    <svg viewBox="0 0 24 24" aria-hidden="true">{icons[name]}</svg>

  render = () =>
    <div className={`header-tools ${css.tools}`}>
      <button
        type="button"
        className={`tool ${this.state.ifThemeShining ? '-shining' : ''}`}
        onClick={this.toggleTheme}
        title={this.props.theme === 'dark' ? 'Switch to the bright theme' : 'Switch to the dark theme'}
      >
        {this.renderIcon(this.props.theme === 'dark' ? 'moon' : 'sun')}
      </button>
      {
        this.props.ifSignedIn &&
        <SettingsModal toggler={
          <button
            type="button"
            className={`tool ${this.state.ifSettingsShining ? '-shining' : ''}`}
            onClick={() => clickShine(this, 'ifSettingsShining')}
            title="Settings"
          >
            {this.renderIcon('settings')}
            {this.props.ifOfflineHasNotices && <span className="notice-dot" aria-label="New notice in Offline"/>}
          </button>
        }/>
      }
    </div>
}

export default connect(
  (state) => ({
    theme: state.global.Settings.theme,
    ifOfflineHasNotices: state.global.Offline.notices.length > 0
  }),
  (dispatch) => ({
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(Tools);
