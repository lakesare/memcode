import css from './index.scss';

const pasteShortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? 'cmd+v' : 'ctrl+v';

// [claude comment] clicking the area selects it, so Cmd+V / Ctrl+V pastes a file into it; a file can also be dropped on it, and chooseLabel opens the file picker
class FileDropArea extends React.Component {
  static propTypes = {
    onFile:             PropTypes.func.isRequired,
    accept:             PropTypes.string,
    className:          PropTypes.string,
    label:              PropTypes.string,
    chooseLabel:        PropTypes.string,
    // [claude comment] shown for a few seconds when a file that doesn't fit accept, or text, was dropped or pasted
    notAcceptedMessage: PropTypes.string,
    textPastedMessage:  PropTypes.string
  }

  static defaultProps = {
    accept:             'image/*',
    className:          '',
    label:              `Drop an image, ${pasteShortcut}, or`,
    chooseLabel:        'click to upload',
    notAcceptedMessage: "That's not an image",
    textPastedMessage:  "That's text, not an image"
  }

  state = {
    ifDraggingOver: false,
    // [claude comment] shown instead of the label for a few seconds, e.g. when text was pasted
    message: null
  }

  componentWillUnmount = () => {
    clearTimeout(this.messageTimeout);
  }

  showMessage = (message) => {
    this.setState({ message });
    clearTimeout(this.messageTimeout);
    this.messageTimeout = setTimeout(() => this.setState({ message: null }), 3000);
  }

  // [claude comment] accept as in <input type="file"/>: "image/*", "image/png", ".gif", comma-separated
  ifAccepted = (file) =>
    this.props.accept.split(',').map((type) => type.trim()).some((type) =>
      type.endsWith('/*') ? file.type.startsWith(type.slice(0, -1)) :
      type.startsWith('.') ? file.name.toLowerCase().endsWith(type.toLowerCase()) :
      file.type === type
    )

  takeFirstAccepted = (files) => {
    const file = [...files].find(this.ifAccepted);
    if (file) {
      this.setState({ message: null });
      this.props.onFile(file);
    } else {
      this.showMessage(this.props.notAcceptedMessage);
    }
    return !!file;
  }

  openPicker = () => this.input.click()

  onPaste = (event) => {
    event.preventDefault();
    if (event.clipboardData.files.length === 0 && event.clipboardData.getData('text')) {
      this.showMessage(this.props.textPastedMessage);
    } else {
      this.takeFirstAccepted(event.clipboardData.files);
    }
  }

  // [claude comment] preventDefault() here is what lets the area take a drop
  onDragOver = (event) => {
    event.preventDefault();
    if (!this.state.ifDraggingOver) this.setState({ ifDraggingOver: true });
  }

  onDragLeave = () =>
    this.setState({ ifDraggingOver: false })

  onDrop = (event) => {
    event.preventDefault();
    this.setState({ ifDraggingOver: false });
    this.takeFirstAccepted(event.dataTransfer.files);
  }

  // [claude comment] emptied, so choosing the same file again still counts as a change
  onChange = (event) => {
    if (event.target.files.length > 0) this.takeFirstAccepted(event.target.files);
    event.target.value = '';
  }

  render = () =>
    <>
      <div
        className={`${css.area} ${this.state.ifDraggingOver ? '-dragging-over' : ''} ${this.props.className}`}
        tabIndex={0}
        onPaste={this.onPaste}
        onDragOver={this.onDragOver}
        onDragLeave={this.onDragLeave}
        onDrop={this.onDrop}
      >
        {
          this.state.message ?
            <span className="message">{this.state.message}</span> :
            <span>{this.props.label} <button type="button" className="choose" onClick={this.openPicker}>{this.props.chooseLabel}</button></span>
        }
      </div>
      <input
        ref={(input) => { this.input = input; }}
        type="file"
        accept={this.props.accept}
        onChange={this.onChange}
        style={{ display: 'none' }}
      />
    </>
}

export { pasteShortcut };
export default FileDropArea;
