import api from '~/api';
import { Link } from 'react-router';

import Loading from '~/components/Loading';
import PageAdmin from '~/appComponents/PageAdmin';
import getUserAvatar from '~/services/getUserAvatar';

import css from './index.scss';

const kindNames = {
  book:      'Added a book',
  article:   'Added an article',
  bookmark:  'Bookmark',
  highlight: 'Highlight',
  flashcard: 'Flashcard'
};

const formatDate = (date) =>
  new Date(date).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

// [claude comment] who but user 1 uses the reader (/books): their books, articles, bookmarks, highlights and flashcards made from books, and the latest of these one by one
class Page_admin_reader extends React.Component {
  state = {
    speGetActivity: {}
  }

  componentDidMount = () => {
    api.get.AdminApi.getReaderActivity((spe) => this.setState({ speGetActivity: spe }), {});
  }

  renderUsers = (users) =>
    users.length === 0 ?
      <p className="empty">Nobody but you has added a book yet.</p> :
      <table className="users">
        <thead>
          <tr><th>User</th><th>Books</th><th>Articles</th><th>Bookmarks</th><th>Highlights</th><th>Flashcards</th><th>Last opened a book</th></tr>
        </thead>
        <tbody>
          {users.map((user) =>
            <tr key={user.id}>
              <td>
                <Link to={`/users/${user.id}`} className="user">
                  <img src={getUserAvatar(user)} alt=""/>
                  {user.username}
                </Link>
              </td>
              <td>{user.nOfBooks}</td>
              <td>{user.nOfArticles}</td>
              <td>{user.nOfBookmarks}</td>
              <td>{user.nOfHighlights}</td>
              <td>{user.nOfFlashcards}</td>
              <td>{formatDate(user.lastOpenedAt)}</td>
            </tr>
          )}
        </tbody>
      </table>

  renderEvents = (events, users) =>
    events.length > 0 &&
    <>
      <h2>Latest {events.length}</h2>
      <table className="events">
        <thead>
          <tr><th>When</th><th>User</th><th>What</th><th>Book or article</th><th>Source</th></tr>
        </thead>
        <tbody>
          {events.map((event, i) => {
            const user = users.find((u) => u.id === event.userId);
            return <tr key={i}>
              <td className="date">{formatDate(event.createdAt)}</td>
              <td><Link to={`/users/${event.userId}`}>{user ? user.username : event.userId}</Link></td>
              <td className={`kind -${event.kind}`}>{kindNames[event.kind]}</td>
              <td className="title">{event.ifArticle && <span className="article-mark">article · </span>}{event.title}</td>
              <td className="source">{event.sourceUrl && <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer">{event.sourceUrl.replace(/^https?:\/\/(www\.)?/, '')}</a>}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </>

  // [claude comment] the folders people made on their user page (for courses) and on /books, and what they put in them
  renderFolders = (folders, owners) =>
    folders.length > 0 &&
    <>
      <h2>Folders {folders.length}</h2>
      <table className="events folders">
        <thead>
          <tr><th>Made</th><th>User</th><th>For</th><th>Folder</th><th>What's in it</th></tr>
        </thead>
        <tbody>
          {folders.map((folder) => {
            const owner = owners.find((u) => u.id === folder.userId);
            const parent = folder.parentId ? folders.find((f) => f.kind === folder.kind && f.id === folder.parentId) : null;
            return <tr key={`${folder.kind}-${folder.id}`}>
              <td className="date">{formatDate(folder.createdAt)}</td>
              <td><Link to={`/users/${folder.userId}`}>{owner ? owner.username : folder.userId}</Link></td>
              <td className={`kind -${folder.kind}`}>{folder.kind === 'courses' ? 'Courses' : 'Books'}</td>
              <td className="title">
                {parent && <span className="parent">{parent.name} / </span>}
                {folder.name}
                {folder.ifMadeByMemcode && <span className="made-by-memcode"> · made by memcode</span>}
              </td>
              <td className="items">
                {folder.nOfItems === 0 ? <span className="none">empty</span> : <>{folder.nOfItems}: {folder.itemTitles.join(', ')}</>}
              </td>
            </tr>;
          })}
        </tbody>
      </table>
    </>

  render = () =>
    <PageAdmin title="Reader">
      <div className={css.adminReaderPage}>
        <Loading spe={this.state.speGetActivity}>{({ users, events, folders, folderOwners }) =>
          <>
            {this.renderUsers(users)}
            {this.renderFolders(folders, folderOwners)}
            {this.renderEvents(events, users)}
          </>
        }</Loading>
      </div>
    </PageAdmin>
}

export default Page_admin_reader;
