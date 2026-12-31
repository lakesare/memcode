import TogglerAndModal from '~/components/TogglerAndModal';
import OpenModal from '~/components/OpenModal';
import TabNavigation   from '~/components/TabNavigation';

import TabEditCourseDetails from './components/TabEditCourseDetails';
import TabSharing from './components/TabSharing';
import TabImportExport from './components/TabImportExport';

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
    onCoauthorsChange: PropTypes.func,
    amountOfProblems: PropTypes.number,
    amountOfLearners: PropTypes.number,
    onProblemsImported: PropTypes.func,
    initialTab: PropTypes.oneOf(['Details', 'Sharing', 'Import/Export']),
    currentUser: PropTypes.object.isRequired
  }

  state = {
    selectedTab: this.props.initialTab ? this.props.initialTab : 'Details',
    // [claude comment] saved in the Sharing tab - kept here so the modal shows them when opened again
    coauthors: this.props.coauthors
  }

  changeCoauthors = (coauthors) => {
    this.setState({ coauthors });
    if (this.props.onCoauthorsChange) this.props.onCoauthorsChange(coauthors);
  }

  tabs = () => ['Details', 'Import/Export', 'Sharing']

  renderTab = (tab, closeModal) => {
    if (tab === 'Details') {
      return <TabEditCourseDetails
        closeModal={closeModal}
        course={this.props.course}
        uiUpdateCourse={this.props.uiUpdateCourse}
        ifCanDelete={this.props.course.userId === this.props.currentUser.id}
        amountOfProblems={this.props.amountOfProblems}
        amountOfLearners={this.props.amountOfLearners}
      />;
    } else if (tab === 'Sharing') {
      return <TabSharing
        course={this.props.course}
        uiUpdateCourse={this.props.uiUpdateCourse}
        amountOfProblems={this.props.amountOfProblems}
        author={this.props.author}
        coauthors={this.state.coauthors}
        onCoauthorsChange={this.changeCoauthors}
      />;
    } else {
      return <TabImportExport
        course={this.props.course}
        MyActions={this.props.MyActions}
        onProblemsImported={this.props.onProblemsImported}
        closeModal={closeModal}
      />;
    }
  }

  renderModal = (closeModal) =>
    <section className="standard-modal course-modal">
      <div className="standard-modal__header">
        <h2 className="standard-modal__title">{this.props.course.title}</h2>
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
