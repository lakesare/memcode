import { Link } from 'react-router';
import Icon from '~/components/Icon';

import css from './index.scss';

// [claude comment] a public folder in a list: a card from CourseFolderApi.getPublicFolders - { folder, author, nOfCourses, nOfProblems, path? }
const FolderCard = ({ card, ifShowingAuthor = true }) =>
  <Link to={`/users/${card.author.id}/folders/${card.folder.id}`} className={`folder-card ${css.card}`}>
    <Icon name="folder" className="folder-icon"/>
    <span className="text">
      {card.path && card.path.length > 0 && <span className="path">{card.path.map((f) => f.name).join(' › ')} ›</span>}
      <span className="name">{card.folder.name}</span>
      <span className="stats">
        {card.nOfCourses} {card.nOfCourses === 1 ? 'course' : 'courses'} · {card.nOfProblems} flashcards{ifShowingAuthor && card.author ? ` · by ${card.author.username}` : ''}
      </span>
    </span>
  </Link>;

FolderCard.propTypes = {
  card: PropTypes.object.isRequired,
  ifShowingAuthor: PropTypes.bool
};

export default FolderCard;
