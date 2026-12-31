import Icon from '~/components/Icon';

import css from './index.scss';

// [claude comment] a lock, a title and what the viewer can do instead - for a private or deleted folder (the user page) or course (the course page)
const LockedNotice = ({ title, children }) =>
  <div className={`locked-notice ${css.lockedNotice}`} role="status">
    <span className="notice-icon"><Icon name="lock"/></span>
    <span className="notice-text">
      <span className="notice-title">{title}</span>
      <span className="notice-description">{children}</span>
    </span>
  </div>;

LockedNotice.propTypes = {
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired
};

export default LockedNotice;
