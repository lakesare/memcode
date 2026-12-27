import TogglerAndModal from '~/components/TogglerAndModal';
import TabNavigation from '~/components/TabNavigation';
import SettingsDuck from '~/ducks/SettingsDuck';
import isPatreonUsername from '~/../services/isPatreonUsername';
import BackgroundUrlInput from '~/appComponents/BackgroundUrlInput';
import { presetUrls, presetOf, shownBackground } from '~/services/backgrounds';
import OfflineSettings from './components/OfflineSettings';

class SettingsModal extends React.Component {
  static propTypes = {
    toggler:         PropTypes.element.isRequired,
    Settings:        PropTypes.object.isRequired,
    Offline:         PropTypes.object.isRequired,
    currentUser:     PropTypes.object,
    SettingsActions: PropTypes.object.isRequired,
  }

  state = {
    selectedTab: 'General'
  }

  // [claude comment] straight to Offline while it has a notice - the dot on the header's settings button is for that notice
  selectFirstTab = () =>
    this.setState({ selectedTab: this.props.Offline.notices.length > 0 ? 'Offline' : 'General' })

  renderNameAndHint = (name, hint) =>
    <span className="name_and_hint">
      <span className="name">{name}</span>
      {hint && <span className="hint">{hint}</span>}
    </span>

  renderSetting = ({ name, hint, settingKey, options, current = this.props.Settings[settingKey] }) =>
    <div className="setting" key={settingKey}>
      {this.renderNameAndHint(name, hint)}
      <span className="choice" role="radiogroup" aria-label={name}>
        {options.map(({ value, label }) =>
          <button
            type="button"
            role="radio"
            key={label}
            className={current === value ? '-active' : ''}
            aria-checked={current === value}
            onClick={() => this.props.SettingsActions.updateSetting(settingKey, value)}
          >{label}</button>
        )}
      </span>
    </div>

  // [claude comment] typing in a url of your own, or pasting or dropping an image, is for Patreon supporters - as in the background menu of the review page
  renderOwnBackground = () =>
    <label className="setting" key="ownBackground">
      {this.renderNameAndHint('Your own background', 'Paste or drop an image, or type a link')}
      <BackgroundUrlInput className="text-input" placeholder="https://..." presetUrls={presetUrls}/>
    </label>

  renderGroup = (title, rows) =>
    <section className="group">
      <h3 className="group-title">{title}</h3>
      <div className="settings">{rows}</div>
    </section>

  render = () =>
    <TogglerAndModal toggler={this.props.toggler} afterOpen={this.selectFirstTab} ifPinnedToTop>{(closeModal) =>
      <section className="standard-modal standard-settings-modal settings-modal">
        <div className="standard-modal__header">
          <h2 className="standard-modal__title">Settings</h2>
          <TabNavigation
            selectTab={(selectedTab) => this.setState({ selectedTab })}
            selectedTab={this.state.selectedTab}
            tabs={['General', 'Offline']}
            tabsWithNotice={this.props.Offline.notices.length > 0 ? ['Offline'] : []}
          />
        </div>

        <div className="standard-modal__main">
          <div hidden={this.state.selectedTab !== 'General'}>
            {this.renderGroup('Appearance', [
              this.renderSetting({
                name: 'Theme', settingKey: 'theme',
                options: [{ value: 'bright', label: 'Bright' }, { value: 'dark', label: 'Dark' }]
              }),
              this.props.Settings.theme === 'dark' && this.renderSetting({
                name: 'Flashcard theme', settingKey: 'editorTheme',
                options: [{ value: 'bright', label: 'Bright' }, { value: 'followTheme', label: 'Dark' }]
              }),
              this.renderSetting({
                name: 'Background', settingKey: 'backgroundImage', current: shownBackground(this.props.Settings),
                options: [{ value: false, label: 'None' }, { value: presetOf(this.props.Settings.theme).url, label: presetOf(this.props.Settings.theme).label }]
              }),
              this.props.currentUser && isPatreonUsername(this.props.currentUser.username) && this.renderOwnBackground()
            ])}

            {this.renderGroup('Review', [
              this.renderSetting({
                name: 'Fill-in answers', hint: 'Type the missing words, or click to see them', settingKey: 'clozeDeletionMode',
                options: [{ value: 'typing', label: 'Type' }, { value: 'clicking', label: 'Click' }]
              }),
              this.renderSetting({
                name: 'Github and Patreon links', hint: 'On the screen after a review', settingKey: 'hideSocialButtons',
                options: [{ value: false, label: 'Show' }, { value: true, label: 'Hide' }]
              })
            ])}

            {this.renderGroup('Flashcards', [
              this.renderSetting({
                name: 'Order on the course page', settingKey: 'flashcardOrder',
                options: [{ value: true, label: 'Oldest first' }, { value: false, label: 'Newest first' }]
              }),
              this.renderSetting({
                name: 'Font in code blocks', settingKey: 'ifMonospace',
                options: [{ value: false, label: 'Normal' }, { value: true, label: 'Monospace' }]
              })
            ])}
          </div>
          <div hidden={this.state.selectedTab !== 'Offline'}>
            <OfflineSettings closeModal={closeModal}/>
          </div>
        </div>
      </section>
    }</TogglerAndModal>
}

export default connect(
  state => ({
    Settings:    state.global.Settings,
    Offline:     state.global.Offline,
    currentUser: state.global.Authentication.currentUser
  }),
  dispatch => ({
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(SettingsModal);
