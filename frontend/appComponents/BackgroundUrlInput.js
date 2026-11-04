import SettingsDuck from '~/ducks/SettingsDuck';

// [claude comment] the url of the background (Settings.backgroundImage) - an image pasted (Cmd+V / Ctrl+V) or dropped into it is uploaded and becomes the background; pasted or dropped text is typed in as a url
class BackgroundUrlInput extends React.Component {
  static propTypes = {
    className:         PropTypes.string,
    style:             PropTypes.object,
    placeholder:       PropTypes.string,
    onUploadingChange: PropTypes.func,
    // [claude comment] backgrounds chosen with their own buttons next to the field - the field stays empty for them
    presetUrls:        PropTypes.array,
    Settings:          PropTypes.object.isRequired,
    SettingsActions:   PropTypes.object.isRequired
  }

  static defaultProps = {
    placeholder:       'url',
    onUploadingChange: () => {},
    presetUrls:        []
  }

  state = {
    ifUploading: false
  }

  setIfUploading = (ifUploading) => {
    this.setState({ ifUploading });
    this.props.onUploadingChange(ifUploading);
  }

  upload = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    this.setIfUploading(true);
    fetch('/api/files/upload', { method: 'POST', body: formData })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('Upload failed'))))
      .then(({ url }) => this.props.SettingsActions.updateSetting('backgroundImage', url))
      .catch((error) => console.log(error))
      .finally(() => this.setIfUploading(false));
  }

  uploadImageOf = (event, files) => {
    const image = [...files].find((file) => file.type.startsWith('image/'));
    if (image) {
      event.preventDefault();
      this.upload(image);
    }
  }

  value = () => {
    const url = this.props.Settings.backgroundImage;
    if (this.state.ifUploading || !url || this.props.presetUrls.includes(url)) {
      return '';
    } else {
      return url;
    }
  }

  render = () =>
    <input
      type="text"
      className={this.props.className}
      style={this.props.style}
      placeholder={this.state.ifUploading ? 'Uploading...' : this.props.placeholder}
      disabled={this.state.ifUploading}
      value={this.value()}
      onChange={(event) => this.props.SettingsActions.updateSetting('backgroundImage', event.target.value)}
      onPaste={(event) => this.uploadImageOf(event, event.clipboardData.files)}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => this.uploadImageOf(event, event.dataTransfer.files)}
    />
}

export default connect(
  (state) => ({
    Settings: state.global.Settings
  }),
  (dispatch) => ({
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(BackgroundUrlInput);
