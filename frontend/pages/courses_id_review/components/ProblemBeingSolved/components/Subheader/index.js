import MyDuck from '~/ducks/MyDuck';
import SettingsDuck from '~/ducks/SettingsDuck';
import isPatreonUsername from '~/../services/isPatreonUsername';

import ThemeToggleButton from '~/appComponents/ThemeToggleButton';
import StandardTooltip from '~/components/StandardTooltip';
import Icon from '~/components/Icon';
import css from './index.scss';

class Subheader extends React.Component {
  static propTypes = {
    statusOfSolving: PropTypes.object.isRequired,
    amountOfProblems: PropTypes.number.isRequired,
    ifClozeFlashcard: PropTypes.bool.isRequired,
    randomizeProblems: PropTypes.func.isRequired,
    switchQuestionAndAnswer: PropTypes.func.isRequired,

    ifReviewIsSimulated: PropTypes.bool.isRequired,
    ifPresentation: PropTypes.bool,
    ifReviewIsPersistent: PropTypes.bool.isRequired,
    ifReviewIsFailed: PropTypes.bool.isRequired,
    ifReviewingFailedProblems: PropTypes.bool.isRequired,

    MyActions: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired,
    Settings: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired,
    currentUser: PropTypes.object
  }

  state = {
    volume: localStorage.getItem('volume') || 'no',
    ifUploadingBackground: false
  }

  updateVolume = () => {
    if (this.state.volume === 'yes') {
      localStorage.setItem('volume', 'no');
      this.setState({ volume: 'no' });
    } else {
      localStorage.setItem('volume', 'yes');
      this.setState({ volume: 'yes' });
    }
  }

  renderSimulatedReview = () =>
    <section className={`Subheader ${css.section} -simulated-review`}>
      <div className="container">
        <div className="instructions -desktop">
          {
            this.props.ifPresentation ?
              <>Press <em className="review-emphasis">ENTER</em> to reveal answers.</> :
              <><em className="review-emphasis">Test drive</em> - results will not be recorded. Press <em className="review-emphasis">ENTER</em> to reveal answers.</>
          }
          {' '}Use arrows <span className="rate-worse">◄</span> <span className="rate-better">►</span> to rate yourself.
        </div>
        {/* <div className="instructions -mobile"> */}
        {/*   <em className="yellow-emphasis">Test drive</em> - results are not recorded. */}
        {/* </div> */}
        <div className="instructions -mobile"/>

        {this.renderAllButtons()}
      </div>
    </section>

  renderPersistentReview = () =>
    <section className={`Subheader ${css.section} -persistent-review`}>
      <div className="container">
        <div className="instructions -desktop">
          <em className="review-emphasis">Review All</em> - repeat all flashcards, and record which flashcards were most difficult.
        </div>
        {/* <div className="instructions -mobile"> */}
        {/*   <em className="yellow-emphasis">Review All</em> - difficult ones are recorded. */}
        {/* </div> */}
        <div className="instructions -mobile"/>

        {this.renderAllButtons()}
      </div>
    </section>

  renderVolumeButton = () =>
    <button
      type="button"
      className={`volume-button ${this.state.volume === 'yes' ? '-yes' : '-no'}`}
      onClick={this.updateVolume}
    >
      <Icon name="volume_up" className="-yes"/>
      <Icon name="volume_off" className="-no"/>
    </button>

  renderClozeModeSwitch = () =>
    <div className="cloze-mode-switch">
      {[['typing', 'Type'], ['clicking', 'Click']].map(([mode, label]) =>
        <button
          key={mode}
          type="button"
          className={`button -white ${this.props.Settings.clozeDeletionMode === mode ? '-active' : ''}`}
          onClick={() => this.props.SettingsActions.updateSetting('clozeDeletionMode', mode)}
        >{label}</button>
      )}
    </div>

  renderInaccessibleElement = (element) =>
    <StandardTooltip
      tooltipEl={
        <div className="needs-patreon">
          Support Memcode on {' '}
          <a target="_blank" rel="noopener noreferrer" href="https://www.patreon.com/memcode">
            Patreon
          </a> <br/> to enable new elements!
        </div>
      }
      tooltipProps={{
        className: 'standard-tooltip -transparent',
        interactive: true,
        placement: 'bottom-end',
        trigger: 'click',
        distance: 11
        // arrow: false
      }}
      width="none"
    >
      <button type="button" className="button -white">{element}</button>
    </StandardTooltip>

  renderElement = (element, url, needsPatreon) =>
    !needsPatreon ||
    (
      this.props.currentUser &&
      isPatreonUsername(this.props.currentUser.username)
    ) ?
      <button
        type="button"
        className={`button -white ${url === this.props.Settings.backgroundImage ? '-active' : ''}`}
        onClick={() =>
          url === this.props.Settings.backgroundImage ?
            this.props.SettingsActions.updateSetting('backgroundImage', false) :
            this.props.SettingsActions.updateSetting('backgroundImage', url)
        }
      >
        {element}
      </button> :
      this.renderInaccessibleElement(element)

  ifCanSetAnyBackground = () =>
    !!(this.props.currentUser && isPatreonUsername(this.props.currentUser.username))

  uploadBackground = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    this.setState({ ifUploadingBackground: true });
    fetch('/api/files/upload', { method: 'POST', body: formData })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('Upload failed'))))
      .then(({ url }) => this.props.SettingsActions.updateSetting('backgroundImage', url))
      .catch((error) => console.log(error))
      .finally(() => this.setState({ ifUploadingBackground: false }));
  }

  // [claude comment] an image pasted (Cmd+V / Ctrl+V) or dropped into the url field is uploaded and becomes the background; pasted or dropped text is typed in as a url
  onBackgroundPaste = (event) => {
    const image = [...event.clipboardData.files].find((file) => file.type.startsWith('image/'));
    if (image) {
      event.preventDefault();
      this.uploadBackground(image);
    }
  }

  onBackgroundDrop = (event) => {
    const image = [...event.dataTransfer.files].find((file) => file.type.startsWith('image/'));
    if (image) {
      event.preventDefault();
      this.uploadBackground(image);
    }
  }

  renderBgImageButton = () =>
    <div>
      <StandardTooltip
        tooltipEl={
          <div className="elements">
            {this.renderElement('Earth', 'https://images.unsplash.com/photo-1530569673472-307dc017a82d?ixlib=rb-1.2.1&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=988&q=80', true)}
            {this.renderElement('Water', 'https://maritimemag.com/wp-content/uploads/2020/10/5J3A5981.jpg', true)}
            {this.renderElement('Air', 'https://images.unsplash.com/photo-1476970980147-71209edbfa4f?ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&ixlib=rb-1.2.1&auto=format&fit=crop&w=1650&q=80', true)}
            {this.renderElement('Plasma', 'https://images.unsplash.com/photo-1461511669078-d46bf351cd6e?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=crop&w=2850&q=80')}
            {/* {this.renderElement('Halloween', 'https://www.simplebooth.com/blog/wp-content/uploads/2019/10/black-cat-halloween-photo-booth-backdrop.png')} */}
            {
              this.ifCanSetAnyBackground() &&
              <input
                type="text"
                style={{ "width": 20, "paddingLeft": 3 }}
                placeholder="url"
                value={this.props.Settings.backgroundImage || ''}
                onChange={(e) => {
                  const url = e.target.value;
                  this.props.SettingsActions.updateSetting('backgroundImage', url);
                }}
                onPaste={this.onBackgroundPaste}
                onDragOver={(event) => event.preventDefault()}
                onDrop={this.onBackgroundDrop}
              />
            }
            {this.renderElement('╳', false)}
          </div>
        }
        tooltipProps={{
          className: 'standard-tooltip -no-padding -dark bg-button-dropdown',
          interactive: true,
          placement: 'bottom-end',
          trigger: 'click',
          arrow: false
        }}
        width="none"
      >
        <button
          type="button"
          className={`bg-image-button ${this.props.Settings.backgroundImage ? '-on' : '-off'}`}
        >
          <i className={this.state.ifUploadingBackground ? 'fa fa-spinner fa-spin' : 'fa fa-picture-o'}/>
        </button>
      </StandardTooltip>
    </div>

  renderAllButtons = () =>
    <div className="buttons">
      {this.renderBgImageButton()}

      {this.renderVolumeButton()}

      <ThemeToggleButton/>

      {
        false &&
        <button type="button" className="button -white switch-answer-and-definition-button" onClick={this.props.switchQuestionAndAnswer}>
          Term ⟷ definition
        </button>
      }

      {
        // if it's not the last problem we're reviewing - randomize
        !this.props.ifReviewIsSimulated &&
        this.props.amountOfProblems !== this.props.statusOfSolving.index + 1 &&
        <button type="button" className="button -white randomize-button" onClick={this.props.randomizeProblems}>
          Randomize
        </button>
      }

      {this.props.ifClozeFlashcard && this.props.ifReviewIsSimulated && this.renderClozeModeSwitch()}
    </div>

  renderUsualReview = () =>
    <section className={`Subheader ${css.section} -usual-review`}>
      <div className="container">
        <div className="instructions -desktop">
          <em className="review-emphasis">REVIEW</em> - we are repeating due flashcards.
          Press <em className="review-emphasis">ENTER</em> to reveal answers.
          Use arrows <span className="rate-worse">◄</span> <span className="rate-better">►</span> to rate yourself.
        </div>

        {/* for flexbox to float randomize buttons to the right */}
        <div className="instructions -mobile"/>

        {this.renderAllButtons()}
      </div>
    </section>

  renderFailedFlashcardsReview = () =>
    <section className={`Subheader ${css.section} -failed-flashcards-review`}>
      <div className="container">
        <div className="instructions -desktop">
          <em className="red-emphasis">BY HEART</em> - we are repeating failed flashcards <em className="red-emphasis -darker">♥</em>. Results will not be recorded.
        </div>
        {/* <div className="instructions -mobile"> */}
        {/*   <em className="red-emphasis">BY HEART</em> - repeating failed flashcards <em className="red-emphasis -darker">♥</em> */}
        {/* </div> */}
        <div className="instructions -mobile"/>

        {this.renderAllButtons()}
      </div>
    </section>

  render = () => {
    if (this.props.ifReviewingFailedProblems || this.props.ifReviewIsFailed) {
      return this.renderFailedFlashcardsReview();
    } else if (this.props.ifReviewIsPersistent) {
      return this.renderPersistentReview();
    } else if (this.props.ifReviewIsSimulated) {
      return this.renderSimulatedReview();
    } else {
      return this.renderUsualReview();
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
    MyActions: dispatch(MyDuck.getActions),
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(Subheader);
