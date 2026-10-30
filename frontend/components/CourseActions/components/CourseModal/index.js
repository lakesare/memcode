import TogglerAndModal from '~/components/TogglerAndModal';
import OpenModal from '~/components/OpenModal';
import TabNavigation   from '~/components/TabNavigation';

import TabEditCourseDetails from './components/TabEditCourseDetails';
import TabSharing from './components/TabSharing';
import TabManage from './components/TabManage';

import css from './index.scss';

class CourseModal extends React.Component {
  static propTypes = {
    course: PropTypes.object.isRequired,
    uiUpdateCourse: PropTypes.func.isRequired,
    // [claude comment] the button that opens the modal - or, without one, the modal is open while it's rendered and onClose closes it (opened from a menu)
    toggler: PropTypes.element,
    onClose: PropTypes.func,
    MyActions: PropTypes.object.isRequired,
    author: PropTypes.object,
    coauthors: PropTypes.array,
    amountOfProblems: PropTypes.number,
    amountOfLearners: PropTypes.number,
    initialTab: PropTypes.oneOf(['Details', 'Sharing', 'Manage']),
    currentUser: PropTypes.object.isRequired
  }

  state = {
    selectedTab: this.props.initialTab ? this.props.initialTab : 'Details',
    // [claude comment] changed in the Sharing tab, which saves them at once - kept here so the modal shows them when opened again
    coauthors: this.props.coauthors
  }

  // [claude comment] only the author can delete the course
  tabs = () =>
    this.props.course.userId === this.props.currentUser.id ? ['Details', 'Sharing', 'Manage'] : ['Details', 'Sharing']

  renderTab = (tab, closeModal) => {
    if (tab === 'Details') {
      return <TabEditCourseDetails
        closeModal={closeModal}
        course={this.props.course}
        uiUpdateCourse={this.props.uiUpdateCourse}
      />;
    } else if (tab === 'Sharing') {
      return <TabSharing
        course={this.props.course}
        uiUpdateCourse={this.props.uiUpdateCourse}
        amountOfProblems={this.props.amountOfProblems}
        author={this.props.author}
        coauthors={this.state.coauthors}
        onCoauthorsChange={(coauthors) => this.setState({ coauthors })}
      />;
    } else {
      return <TabManage
        course={this.props.course}
        amountOfProblems={this.props.amountOfProblems}
        amountOfLearners={this.props.amountOfLearners}
      />;
    }
  }

  renderModal = (closeModal) =>
    <section className="standard-modal course-modal">
      <div className="standard-modal__header">
        <h2 className="standard-modal__title">Edit course</h2>
        <TabNavigation
          selectTab={(selectedTab) => this.setState({ selectedTab })}
          selectedTab={this.state.selectedTab}
          tabs={this.tabs()}
        />
      </div>

      {/* [claude comment] every tab stays rendered while the modal is open, so switching tabs keeps what was typed into the Details tab */}
      <div className="standard-modal__main">
        {this.tabs().map((tab) =>
          <div key={tab} hidden={this.state.selectedTab !== tab}>{this.renderTab(tab, closeModal)}</div>
        )}
      </div>
    </section>

  render = () => {
    if (this.props.toggler) {
      return <TogglerAndModal toggler={this.props.toggler} className={css.modal} ifPinnedToTop>{this.renderModal}</TogglerAndModal>;
    } else {
      return <OpenModal onClose={this.props.onClose} className={css.modal} ifPinnedToTop>{this.renderModal(this.props.onClose)}</OpenModal>;
    }
  }
}

export default connect((state) => ({
  currentUser: state.global.Authentication.currentUser
}))(CourseModal);
