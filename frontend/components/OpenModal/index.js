import ReactModal from 'react-modal';
import ErrorBoundary from '~/components/ErrorBoundary';

import css from '~/components/TogglerAndModal/index.scss';

// [claude comment] memcode's modal, as TogglerAndModal shows it, but opened by its parent rendering it rather than by a toggler button - for modals opened from menus that close on click
const OpenModal = ({ onClose, className, ifPinnedToTop, children }) =>
  <ReactModal
    isOpen
    onRequestClose={onClose}
    overlayClassName={`${css.modalOverlay} ${ifPinnedToTop ? '-pinned-to-top' : ''}`}
    className={`${css.modalWrapper} ${className || ''}`}
  >
    <button className="close-button" type="button" aria-label="Close" onClick={onClose}>
      <span aria-hidden="true">×</span>
    </button>
    <ErrorBoundary renderError={() => <div className="standard-modal standard-modal--md"><div className="standard-modal__main">Sorry, something is wrong :-(</div></div>}>
      {children}
    </ErrorBoundary>
  </ReactModal>;

OpenModal.propTypes = {
  onClose: PropTypes.func.isRequired,
  className: PropTypes.string,
  // [claude comment] at the top of the screen instead of the middle, for a modal that grows while open - so it doesn't move
  ifPinnedToTop: PropTypes.bool,
  children: PropTypes.node.isRequired
};

export default OpenModal;
