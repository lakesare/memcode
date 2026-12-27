import offlineApi from '~/services/offline/offlineApi';
import api from '~/api';
import getUserAvatar from '~/services/getUserAvatar';

import { Link } from 'react-router';
import Icon from '~/components/Icon';
import Loading from '~/components/Loading';
import UserSelect from '~/appComponents/UserSelect';

import css from './index.scss';

const ifPublicOf = (course) => course.ifPublic === true || course.ifPublic === 'true';

class TabSharing extends React.Component {
  static propTypes = {
    course: PropTypes.object.isRequired,
    uiUpdateCourse: PropTypes.func.isRequired,
    currentUser: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired,
    amountOfProblems: PropTypes.number,
    // [claude comment] given where the coauthors are known (the course page) - the coauthors section shows only then
    author: PropTypes.object,
    coauthors: PropTypes.array,
    onCoauthorsChange: PropTypes.func
  }

  state = {
    speVisibility: {},
    speCoauthors: {},
    // [claude comment] not saved yet, null when unchanged
    ifPublic: null,
    coauthors: null,
    // [claude comment] 'course', 'presentation' or 'embed' - what was just copied
    copied: null
  }

  componentWillUnmount = () => {
    clearTimeout(this.copiedTimeout);
  }

  courseUrl = () => `${window.location.origin}/courses/${this.props.course.id}`

  presentationUrl = () => `${this.courseUrl()}/presentation`

  embedCode = () => `<iframe src="${this.presentationUrl()}?embed=true" scrolling="yes" style="width: 100%; height: 100%;"></iframe>`

  ifPublic = () =>
    this.state.ifPublic === null ? ifPublicOf(this.props.course) : this.state.ifPublic

  coauthors = () =>
    this.state.coauthors ? this.state.coauthors : this.props.coauthors

  addedCoauthors = () =>
    this.state.coauthors ? this.state.coauthors.filter((user) => !this.props.coauthors.some((c) => c.id === user.id)) : []

  removedCoauthors = () =>
    this.state.coauthors ? this.props.coauthors.filter((user) => !this.state.coauthors.some((c) => c.id === user.id)) : []

  ifVisibilityChanged = () => this.ifPublic() !== ifPublicOf(this.props.course)

  ifCoauthorsChanged = () => this.addedCoauthors().length > 0 || this.removedCoauthors().length > 0

  ifChanged = () => this.ifVisibilityChanged() || this.ifCoauthorsChanged()

  ifSaving = () => this.state.speVisibility.status === 'request' || this.state.speCoauthors.status === 'request'

  ifSaved = () => this.state.speVisibility.status === 'success' || this.state.speCoauthors.status === 'success'

  cancel = () => this.setState({ ifPublic: null, coauthors: null, speVisibility: {}, speCoauthors: {} })

  save = () => {
    const ifVisibilityChanged = this.ifVisibilityChanged();
    const ifCoauthorsChanged = this.ifCoauthorsChanged();
    this.setState({ speVisibility: {}, speCoauthors: {} });
    if (ifVisibilityChanged) this.saveVisibility();
    if (ifCoauthorsChanged) this.saveCoauthors();
  }

  saveVisibility = () => {
    const course = this.props.course;
    offlineApi.CourseApi.updateCourse(
      (speVisibility) => this.setState({ speVisibility }),
      { courseId: course.id, course: { title: course.title, description: course.description, courseCategoryId: course.courseCategoryId, ifPublic: this.ifPublic() } },
      { courseId: course.id }
    ).then((response) => {
      this.props.uiUpdateCourse(response);
      this.setState({ ifPublic: null });
    }, () => {});
  }

  saveCoauthors = () => {
    const coauthors = this.coauthors();
    api.post.CourseApi.updateCoauthors(
      (speCoauthors) => this.setState({ speCoauthors }),
      { courseId: this.props.course.id, userIds: coauthors.map((user) => user.id) }
    ).then(() => {
      this.props.onCoauthorsChange(coauthors);
      this.setState({ coauthors: null });
    }, () => {});
  }

  copy = (what, text) => {
    navigator.clipboard.writeText(text).then(() => {
      this.setState({ copied: what });
      clearTimeout(this.copiedTimeout);
      this.copiedTimeout = setTimeout(() => this.setState({ copied: null }), 2000);
    }, () => {});
  }

  ifAuthor = () =>
    !!this.props.author && this.props.author.id === this.props.currentUser.id

  renderOption = (ifPublic, icon, title) => {
    const ifSelected = this.ifPublic() === ifPublic;
    return <button
      type="button"
      role="radio"
      aria-checked={ifSelected}
      className={ifSelected ? '-active' : ''}
      disabled={this.ifSaving()}
      onClick={() => this.setState({ ifPublic })}
    >
      <Icon name={icon}/>
      {title}
    </button>;
  }

  // [claude comment] the user's folder the course is in, when that folder is public
  publicFolderOfCourse = () => {
    const folders = this.props.My.courseFolders;
    const folderId = this.props.My.coursePlacements[this.props.course.id];
    const folder = folders && folderId ? folders.find((f) => f.id === folderId) : null;
    return folder && folder.ifPublic ? folder : null;
  }

  renderSetting = (className, title, note, controls) =>
    <section className={`setting ${className}`}>
      <div className="about">
        <h3>{title}</h3>
        {note && <p className="note">{note}</p>}
      </div>
      <div className="controls">{controls}</div>
    </section>

  renderVisibility = () => {
    const coauthors = this.coauthors();
    const privateText = coauthors && coauthors.length === 0 ? 'Only you can open it.' : 'Only you and the coauthors can open it.';
    return this.renderSetting('visibility', 'Who can see it', null, <>
      <div className="options" role="radiogroup" aria-label="Who can see this course">
        {this.renderOption(false, 'lock', 'Private')}
        {this.renderOption(true, 'public', 'Public')}
      </div>
      <p className="note">{this.ifPublic() ? 'Anyone can find it on Memcode and in Google, and start learning it.' : privateText}</p>
      {
        !this.ifPublic() && this.publicFolderOfCourse() &&
        <p className="note -folder-note">
          <Icon name="folder"/>
          <span>It's in your public folder "{this.publicFolderOfCourse().name}" - people who open the folder don't see this course while it's private.</span>
        </p>
      }
    </>);
  }

  renderCoauthors = () =>
    this.renderSetting('coauthors', 'Coauthors', 'They can edit the course and its flashcards.', <>
      <ul className="people">
        <li>
          <img src={getUserAvatar(this.props.author)} alt=""/>
          <span className="username">{this.props.author.username}</span>
          <span className="role">Author</span>
        </li>
        {this.coauthors().map((user) =>
          <li key={user.id}>
            <img src={getUserAvatar(user)} alt=""/>
            <span className="username">{user.username}</span>
            {
              this.ifAuthor() ?
                <button type="button" className="remove-button" disabled={this.ifSaving()} onClick={() => this.setState({ coauthors: this.coauthors().filter((c) => c.id !== user.id) })}>Remove</button> :
                <span className="role">Coauthor</span>
            }
          </li>
        )}
      </ul>
      {
        this.ifAuthor() && !this.ifSaving() &&
        <div className="add-coauthor">
          <UserSelect
            placeholder="Add a coauthor by username or email..."
            onSelect={(user) => {
              if (user.id !== this.props.author.id && !this.coauthors().some((c) => c.id === user.id)) this.setState({ coauthors: [...this.coauthors(), user] });
            }}
          />
        </div>
      }
    </>)

  renderEffects = () =>
    <div className="effects">
      <p>When you save:</p>
      <ul>
        {this.ifVisibilityChanged() && <li>{this.ifPublic() ? 'The course becomes public.' : 'The course becomes private. Other people can\'t open it anymore, even with a link.'}</li>}
        {this.addedCoauthors().map((user) => <li key={user.id}><b>{user.username}</b> becomes a coauthor and gets a notification about it.</li>)}
        {this.removedCoauthors().map((user) => <li key={user.id}><b>{user.username}</b> can't edit the course anymore. They don't get a notification.</li>)}
      </ul>
    </div>

  renderSave = () =>
    <div className="save-row">
      {this.ifChanged() && this.renderEffects()}
      <div className="buttons">
        <button type="button" className="button -purple -move-up-on-hover save-button" disabled={!this.ifChanged() || this.ifSaving()} onClick={this.save}>{this.ifSaving() ? 'Saving...' : 'Save'}</button>
        {this.ifChanged() && !this.ifSaving() && <button type="button" className="cancel-button" onClick={this.cancel}>Cancel</button>}
        {!this.ifChanged() && this.ifSaved() && <span className="saved">✓ Saved</span>}
      </div>
      <Loading enabledStatuses={['failure']} spe={this.state.speVisibility}/>
      <Loading enabledStatuses={['failure']} spe={this.state.speCoauthors}/>
    </div>

  renderCopyRow = (what, shown, text) =>
    <div className="copy-row">
      <div className="shown">{shown}</div>
      <button type="button" className="copy-button" onClick={() => this.copy(what, text)}>{this.state.copied === what ? 'Copied' : 'Copy'}</button>
    </div>

  renderUrl = (path) =>
    <Link to={path} target="_blank">{window.location.host.replace(/^www\./, '')}{path}</Link>

  // [claude comment] the links follow the saved course, not the switch - while the course is private others can't open them
  renderCourseLink = () =>
    this.renderSetting('', 'Link to the course', 'Share it, and anyone can open the course and start learning it.',
      ifPublicOf(this.props.course) ?
        <>
          {this.renderCopyRow('course', this.renderUrl(`/courses/${this.props.course.id}`), this.courseUrl())}
          {
            this.props.amountOfProblems !== undefined && this.props.amountOfProblems < 2 &&
            <p className="note">It appears among the public courses once it has at least 2 flashcards.</p>
          }
        </> :
        <p className="note">Once the course is public, you get the link, and code to embed the course in a website.</p>
    )

  renderPresent = () =>
    this.props.amountOfProblems !== 0 &&
    this.renderSetting('', 'Present to a class', 'Shows the flashcards one by one on your screen. Nothing is recorded.', <>
      {this.renderCopyRow('presentation', this.renderUrl(`/courses/${this.props.course.id}/presentation`), this.presentationUrl())}
      {!ifPublicOf(this.props.course) && <p className="note">While the course is private, only you{this.props.coauthors && this.props.coauthors.length === 0 ? '' : ' and the coauthors'} can open this link.</p>}
    </>)

  renderEmbed = () =>
    ifPublicOf(this.props.course) &&
    this.renderSetting('', 'Embed in a website', 'The flashcards as a quiz inside a page, e.g. in genial.ly.', this.renderCopyRow('embed', <code>{this.embedCode()}</code>, this.embedCode()))

  render = () =>
    <div className={css.tab}>
      {this.renderVisibility()}
      {this.props.author && this.props.coauthors && this.renderCoauthors()}
      {this.renderSave()}
      <div className="uses">
        {this.renderCourseLink()}
        {this.renderPresent()}
        {this.renderEmbed()}
      </div>
    </div>
}

export default connect((state) => ({
  currentUser: state.global.Authentication.currentUser,
  My: state.global.My
}))(TabSharing);
