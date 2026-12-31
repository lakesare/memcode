import orFalse from '~/services/orFalse';
import pluralize from '~/services/pluralize';
import folderTree from '~/components/FolderTabs/folderTree';

import { Link } from 'react-router';
import StatsModal from './StatsModal';
import FolderCoursesDropdown from './FolderCoursesDropdown';

class CourseMeta extends React.Component {
  static propTypes = {
    currentUser: orFalse(PropTypes.object).isRequired,
    courseDto: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired,
    // [claude comment] given to the course's authors and coauthors - who can see the course is then shown, and opens the Sharing tab
    onOpenSharing: PropTypes.func,
    // [claude comment] the public folder the course is in (CourseFolderApi.getPublicFolders), shown when the viewer hasn't put the course into a folder of their own
    publicFolderCard: PropTypes.object
  }

  folderLinks = () => {
    const { courseFolders, coursePlacements } = this.props.My;
    const folderId = coursePlacements[this.props.courseDto.course.id];
    const ownPath = this.props.currentUser && courseFolders && folderId ? folderTree.pathOf(courseFolders, folderId) : [];
    if (ownPath.length > 0) {
      return ownPath.map((folder) => ({ id: folder.id, name: folder.name, url: `/users/${this.props.currentUser.id}/folders/${folder.id}` }));
    } else if (this.props.publicFolderCard) {
      const card = this.props.publicFolderCard;
      return [...card.path, card.folder].map((folder) => ({ id: folder.id, name: folder.name, url: `/users/${card.author.id}/folders/${folder.id}` }));
    } else {
      return [];
    }
  }

  renderFolderPath = (folderLinks) =>
    <>
      {folderLinks.map((folder, index) =>
        <React.Fragment key={folder.id}>
          {index > 0 && <span className="separator">›</span>}
          {index === folderLinks.length - 1 ?
            <FolderCoursesDropdown folder={folder} courseId={this.props.courseDto.course.id}/> :
            <span>{folder.name}</span>}
        </React.Fragment>
      )}
      <span className="separator -wide">/</span>
    </>

  render = () => {
    const { course, author, amountOfLearners, amountOfProblems } = this.props.courseDto;
    const folderLinks = this.folderLinks();
    return <section className="course-meta">
      <div className="row">
        <i className={folderLinks.length > 0 ? 'fa fa-folder' : 'fa fa-user'}/>
        <span className="content">
          {folderLinks.length > 0 && this.renderFolderPath(folderLinks)}
          by <Link className="author" to={`/users/${author.id}`}>{author.username}</Link>
        </span>
      </div>
      <div className="row">
        <i className="fa fa-graduation-cap"/>
        <span className="content">
          {
            amountOfLearners > 0 &&
            <>
              <StatsModal
                toggler={<a className="students">{amountOfLearners} {pluralize(amountOfLearners, 'student', 'students')}</a>}
                course={course}
                currentUser={this.props.currentUser}
                author={author}
              />
              <span className="separator -wide">/</span>
            </>
          }
          {amountOfProblems} {pluralize(amountOfProblems, 'flashcard', 'flashcards')}
          {
            this.props.onOpenSharing &&
            <>
              <span className="separator -wide">/</span>
              <button type="button" className="visibility" onClick={this.props.onOpenSharing}>
                {course.ifPublic === true || course.ifPublic === 'true' ? 'public' : 'private'}
              </button>
            </>
          }
        </span>
      </div>
    </section>;
  }
}

export default CourseMeta;
