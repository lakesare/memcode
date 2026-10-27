import OpenModal from '~/components/OpenModal';
import Icon from '~/components/Icon';

import css from './PublicFolderModal.scss';

// [claude comment] asked when a folder with private courses is made public - people opening the folder see only its public courses, so the private ones can be shared with it or stay drafts
const PublicFolderModal = ({ folder, nOfCourses, nOfPrivate, nOfOwnPrivate, onShareAll, onShareOnlyPublic, onClose }) => {
  const nOfPublic = nOfCourses - nOfPrivate;
  const coursesText = (n) => `${n} ${n === 1 ? 'course' : 'courses'}`;
  return <OpenModal onClose={onClose} className={css.modal}>
    <section className="standard-modal public-folder-modal">
      <div className="standard-modal__header">
        <h2 className="standard-modal__title">Make "{folder.name}" public</h2>
      </div>
      <div className="standard-modal__main">
        <p className="explanation">
          People who open the folder see only its public courses. {nOfPrivate} of its {coursesText(nOfCourses)} {nOfPrivate === 1 ? 'is' : 'are'} private.
        </p>
        <div className="choices">
          {
            nOfOwnPrivate > 0 &&
            <button type="button" className="choice" onClick={onShareAll}>
              <Icon name="public" className="choice-icon"/>
              <span className="choice-text">
                <span className="choice-title">{nOfOwnPrivate === nOfPrivate ? `Make all ${coursesText(nOfCourses)} public` : `Make your ${coursesText(nOfOwnPrivate)} public too`}</span>
                <span className="choice-description">
                  {nOfOwnPrivate === nOfPrivate ? 'Everything in the folder is shared.' : `The other ${nOfPrivate - nOfOwnPrivate} were made by someone else, so only the author can make them public.`}
                </span>
              </span>
            </button>
          }
          <button type="button" className="choice" onClick={onShareOnlyPublic}>
            <Icon name="lock" className="choice-icon"/>
            <span className="choice-text">
              <span className="choice-title">{nOfPublic === 0 ? 'Share the folder without courses for now' : `Share only the ${nOfPublic === 1 ? 'public course' : `${nOfPublic} public courses`}`}</span>
              <span className="choice-description">The private ones stay drafts that only you see. You can make them public later.</span>
            </span>
          </button>
        </div>
        <button type="button" className="cancel-button" onClick={onClose}>Cancel</button>
      </div>
    </section>
  </OpenModal>;
};

PublicFolderModal.propTypes = {
  folder: PropTypes.object.isRequired,
  nOfCourses: PropTypes.number.isRequired,
  nOfPrivate: PropTypes.number.isRequired,
  nOfOwnPrivate: PropTypes.number.isRequired,
  onShareAll: PropTypes.func.isRequired,
  onShareOnlyPublic: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
};

export default PublicFolderModal;
