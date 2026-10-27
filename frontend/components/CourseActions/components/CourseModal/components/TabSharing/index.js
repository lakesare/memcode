import offlineApi from '~/services/offline/offlineApi';
import api from '~/api';
import getUserAvatar from '~/services/getUserAvatar';
import folderTree from '~/components/FolderTabs/folderTree';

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
    // [claude comment] 'link', 'presentation' or 'embed' - what was just copied
    copied: null,
    // [claude comment] the user picked in the search, added only once confirmed
    pendingCoauthor: null
  }

  componentWillUnmount = () => {
    clearTimeout(this.copiedTimeout);
  }

  courseUrl = () => `${window.location.origin}/courses/${this.props.course.id}`

  presentationUrl = () => `${this.courseUrl()}/presentation`

  embedCode = () => `<iframe src="${this.presentationUrl()}?embed=true" scrolling="yes" style="width: 100%; height: 100%;"></iframe>`

  setPublic = (ifPublic) => {
    if (ifPublic === ifPublicOf(this.props.course) || this.state.speVisibility.status === 'request') return;
    const course = this.props.course;
    offlineApi.CourseApi.updateCourse(
      (speVisibility) => this.setState({ speVisibility }),
      { courseId: course.id, course: { title: course.title, description: course.description, courseCategoryId: course.courseCategoryId, ifPublic } },
      { courseId: course.id }
    ).then(this.props.uiUpdateCourse);
  }

  copy = (what, text) => {
    navigator.clipboard.writeText(text).then(() => {
      this.setState({ copied: what });
      clearTimeout(this.copiedTimeout);
      this.copiedTimeout = setTimeout(() => this.setState({ copied: null }), 2000);
    }, () => {});
  }

  saveCoauthors = (coauthors) => {
    const previous = this.props.coauthors;
    this.props.onCoauthorsChange(coauthors);
    api.post.CourseApi.updateCoauthors(
      (speCoauthors) => this.setState({ speCoauthors }),
      { courseId: this.props.course.id, userIds: coauthors.map((user) => user.id) }
    ).catch(() => this.props.onCoauthorsChange(previous));
  }

  ifAuthor = () =>
    !!this.props.author && this.props.author.id === this.props.currentUser.id

  renderOption = (ifPublic, icon, title, text) => {
    const ifSelected = ifPublicOf(this.props.course) === ifPublic;
    return <button
      type="button"
      role="radio"
      aria-checked={ifSelected}
      className={`option ${ifSelected ? '-selected' : ''} ${ifPublic ? '-public' : '-private'}`}
      onClick={() => this.setPublic(ifPublic)}
    >
      <Icon name={icon} className="option-icon"/>
      <span className="option-text">
        <span className="option-title">{title}</span>
        <span className="option-description">{text}</span>
      </span>
    </button>;
  }

  // [claude comment] the user's folder the course is in, when that folder (or one it's nested in) is public
  publicFolderOfCourse = () => {
    const folders = this.props.My.courseFolders;
    const folderId = this.props.My.coursePlacements[this.props.course.id];
    if (!folders || !folderId) return null;
    const path = folderTree.pathOf(folders, folderId);
    return path.some((f) => f.ifPublic) ? path[path.length - 1] : null;
  }

  renderVisibility = () => {
    const coauthors = this.props.coauthors;
    const privateText = coauthors && coauthors.length === 0 ? 'Only you can open this course.' : 'Only you and the course coauthors can open this course.';
    return <section className="visibility">
      <h3>
        Who can see this course
        <span className="status">
          {this.state.speVisibility.status === 'request' && 'Saving...'}
          {this.state.speVisibility.status === 'success' && <span className="saved">✓ Saved</span>}
        </span>
      </h3>
      <div className="options" role="radiogroup" aria-label="Who can see this course">
        {this.renderOption(false, 'lock', 'Private', privateText)}
        {this.renderOption(true, 'public', 'Public', 'Anyone can find this course among Memcode\'s public courses and in Google, and anyone can start learning it.')}
      </div>
      {
        !ifPublicOf(this.props.course) && this.publicFolderOfCourse() &&
        <p className="note -folder-note">
          <Icon name="folder"/>
          <span>It's in your public folder "{this.publicFolderOfCourse().name}" - people who open the folder don't see this course while it's private.</span>
        </p>
      }
      <Loading enabledStatuses={['failure']} spe={this.state.speVisibility}/>
    </section>;
  }

  renderLinkAndEmbed = () =>
    ifPublicOf(this.props.course) ?
      <section className="link-and-embed">
        <h3>Link</h3>
        <div className="copy-row">
          <input readOnly value={this.courseUrl()} onFocus={(event) => event.target.select()} aria-label="Link to the course"/>
          <button type="button" className="copy-button" onClick={() => this.copy('link', this.courseUrl())}>{this.state.copied === 'link' ? 'Copied' : 'Copy'}</button>
        </div>
        {
          this.props.amountOfProblems !== undefined && this.props.amountOfProblems < 2 &&
          <p className="note">It appears among the public courses once it has at least 2 flashcards.</p>
        }

        <h3>Present to a class</h3>
        <p className="note">The flashcards one by one, with nothing recorded and nothing asked of the class.</p>
        <div className="copy-row">
          <input readOnly value={this.presentationUrl()} onFocus={(event) => event.target.select()} aria-label="Link to present the course"/>
          <button type="button" className="copy-button" onClick={() => this.copy('presentation', this.presentationUrl())}>{this.state.copied === 'presentation' ? 'Copied' : 'Copy'}</button>
        </div>

        <h3>Embed in a website</h3>
        <p className="note">The flashcards as a quiz inside a page or a presentation, e.g. in genial.ly.</p>
        <div className="copy-row">
          <input readOnly value={this.embedCode()} onFocus={(event) => event.target.select()} aria-label="Embed code"/>
          <button type="button" className="copy-button" onClick={() => this.copy('embed', this.embedCode())}>{this.state.copied === 'embed' ? 'Copied' : 'Copy'}</button>
        </div>
      </section> :
      null

  renderCoauthors = () =>
    <section className="coauthors">
      <h3>Coauthors</h3>
      <p className="note">Coauthors can add and edit flashcards and change the course details{ifPublicOf(this.props.course) ? '' : ', and they can open the course while it\'s private'}.</p>
      <ul className="people">
        <li>
          <img src={getUserAvatar(this.props.author)} alt=""/>
          <span className="username">{this.props.author.username}</span>
          <span className="role">Author</span>
        </li>
        {this.props.coauthors.map((user) =>
          <li key={user.id}>
            <img src={getUserAvatar(user)} alt=""/>
            <span className="username">{user.username}</span>
            {
              this.ifAuthor() ?
                <button type="button" className="remove-button" onClick={() => this.saveCoauthors(this.props.coauthors.filter((c) => c.id !== user.id))}>Remove</button> :
                <span className="role">Coauthor</span>
            }
          </li>
        )}
      </ul>
      {
        this.ifAuthor() && this.state.pendingCoauthor &&
        <div className="pending-coauthor">
          <img src={getUserAvatar(this.state.pendingCoauthor)} alt=""/>
          <span className="question">Add <b>{this.state.pendingCoauthor.username}</b> as a coauthor? They'll be able to edit this course, and they'll get a notification.</span>
          <span className="buttons">
            <button type="button" className="button -purple -move-up-on-hover add-button" onClick={() => { this.saveCoauthors([...this.props.coauthors, this.state.pendingCoauthor]); this.setState({ pendingCoauthor: null }); }}>Add</button>
            <button type="button" className="cancel-button" onClick={() => this.setState({ pendingCoauthor: null })}>Cancel</button>
          </span>
        </div>
      }
      {
        this.ifAuthor() && !this.state.pendingCoauthor &&
        <div className="add-coauthor">
          <UserSelect
            placeholder="Add a coauthor by username or email..."
            onSelect={(user) => {
              if (user.id !== this.props.author.id && !this.props.coauthors.some((c) => c.id === user.id)) this.setState({ pendingCoauthor: user });
            }}
          />
        </div>
      }
      <Loading enabledStatuses={['failure']} spe={this.state.speCoauthors}/>
    </section>

  render = () =>
    <div className={css.tab}>
      {this.renderVisibility()}
      {this.renderLinkAndEmbed()}
      {this.props.author && this.props.coauthors && this.renderCoauthors()}
    </div>
}

export default connect((state) => ({
  currentUser: state.global.Authentication.currentUser,
  My: state.global.My
}))(TabSharing);
