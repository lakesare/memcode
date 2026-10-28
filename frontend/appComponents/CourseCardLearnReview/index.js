import Urls from '~/services/Urls';
import api from '~/api';
import MyDuck from '~/ducks/MyDuck';
import SettingsDuck from '~/ducks/SettingsDuck';

import { Link } from 'react-router';
import CourseModal from '~/components/CourseActions/components/CourseModal';
import LearnAndReviewButtons from './components/LearnAndReviewButtons';

import css from './index.scss';
import Icon from '~/components/Icon';

class CourseCardLearnReview extends React.Component {
  static propTypes = {
    currentUser: PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired,
    Settings: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired,

    courseDto: PropTypes.shape({
      course: PropTypes.object.isRequired,
      amountOfProblemsToLearn: PropTypes.number.isRequired,
      amountOfProblemsToReview: PropTypes.number.isRequired,
      nextDueDate: PropTypes.string,
      courseCategory: PropTypes.object,
      author: PropTypes.object
    })
  }

  state = {
    ifMenuOpen: false,
    ifEditing: false
  }

  ifCanLearnAndReview = () =>
    true

  // [claude comment] the card disappears from the courses being learned (the course page's "Stop Learning" does the same)
  stopLearning = () =>
    api.post.CourseUserIsLearningApi.stopLearningCourse(false, { courseId: this.props.courseDto.course.id })
      .then((courseUserIsLearning) => this.props.MyActions.stopLearningCourse(courseUserIsLearning, this.props.currentUser))

  // [claude comment] the learned courses come snake_cased (getMyEverything), the edit form wants the course as the course page has it
  courseForEditing = () => {
    const course = this.props.courseDto.course;
    return { id: course.id, title: course.title, description: course.description, ifPublic: course.if_public, courseCategoryId: course.course_category_id, userId: course.user_id };
  }

  // [claude comment] clicks in the menu happen inside the card's link, so they mustn't open the course
  stopEvent = (event) => {
    event.preventDefault();
    event.stopPropagation();
  }

  // [claude comment] the "⋯" in the card's top strip - shows while the strip is hovered; its menu opens on hover (or a tap) over the card's content, and closes when the pointer leaves the card
  renderMenu = () => {
    const author = this.props.courseDto.author;
    const ifAuthor = !!author && author.id === this.props.currentUser.id;
    return <>
      <button
        type="button"
        className="card-menu-button"
        aria-label="Course options"
        aria-expanded={this.state.ifMenuOpen}
        onMouseEnter={() => this.setState({ ifMenuOpen: true })}
        onClick={(event) => { this.stopEvent(event); this.setState((state) => ({ ifMenuOpen: !state.ifMenuOpen })); }}
      >⋯</button>
      {
        this.state.ifMenuOpen &&
        <div className="card-menu" role="menu" onClick={this.stopEvent}>
          <button type="button" role="menuitemcheckbox" aria-checked={this.ifFocused()} className="toggle" onClick={this.toggleFocus}>
            Focus
            <span className={`focus-switch-dot ${this.ifFocused() ? '-on' : ''}`} aria-hidden="true"/>
          </button>
          {ifAuthor && <button type="button" role="menuitem" onClick={() => this.setState({ ifMenuOpen: false, ifEditing: true })}>Edit course</button>}
          <button type="button" role="menuitem" onClick={() => { this.setState({ ifMenuOpen: false }); this.stopLearning(); }}>Stop learning</button>
        </div>
      }
    </>;
  }

  ifFocused = () =>
    this.props.Settings.focusedCourseId === this.props.courseDto.course.id

  // [claude comment] focusing on a course replaces the focus on a folder, as in the course page's menu (CuilButtons)
  toggleFocus = () => {
    this.props.SettingsActions.updateSetting('focusedFolderId', null);
    this.props.SettingsActions.updateSetting('focusedCourseId', this.ifFocused() ? null : this.props.courseDto.course.id);
  }

  renderEditModal = () =>
    this.state.ifEditing &&
    <CourseModal
      course={this.courseForEditing()}
      amountOfProblems={this.props.courseDto.problems.length}
      uiUpdateCourse={() => {}}
      MyActions={this.props.MyActions}
      onClose={() => this.setState({ ifEditing: false })}
    />

  ifThereIsSomethingToLearnAndReview = () =>
    this.ifCanLearnAndReview() &&
    (
      this.props.courseDto.amountOfProblemsToReview > 0 ||
      this.props.courseDto.amountOfProblemsToLearn > 0
    )

  renderGo = (course) =>
    <Link
      className="go"
      to={Urls.courseShow(course.id)}
      // do not focus the entire card on tab if there is something to review or to learn,
      // because it's faster to tab through learn/review links!
      tabIndex={this.ifThereIsSomethingToLearnAndReview() ? -1 : 0}
    >
      <i className="fa fa-long-arrow-right"/>
    </Link>

  renderMain = (courseDto) =>
    <div className="main">
      <section className="category_and_author">
        <div className="category">{courseDto.courseCategory.name === 'Programming Languages' ? 'Programming' : courseDto.courseCategory.name}</div>
        <div className="author">
          {courseDto.ifShowingPublicMark && courseDto.course.if_public && <span className="public-mark" title="Public"><Icon name="public"/></span>}
          {courseDto.author.username}
        </div>
      </section>

      <h2 className="title">{courseDto.course.title}</h2>

      {
        this.ifCanLearnAndReview() &&
        <LearnAndReviewButtons courseDto={courseDto}/>
      }
    </div>

  render = () => {
    const className = "standard-course-card -learnReviewCourse " + css.CourseCardLearnReview;
    const courseDto = this.props.courseDto;

    if (courseDto.amountOfProblemsToReview === 0 && courseDto.amountOfProblemsToLearn === 0) {
      return <>
        <Link
          className={className + ' -focusable-link'}
          to={Urls.courseShow(courseDto.course.id)}
          onMouseLeave={() => this.setState({ ifMenuOpen: false })}
        >
          <div className="go"><i className="fa fa-long-arrow-right"/></div>
          {this.renderMenu()}
          {this.renderMain(courseDto)}
        </Link>
        {this.renderEditModal()}
      </>;
    } else {
      return <>
        <div className={className} onMouseLeave={() => this.setState({ ifMenuOpen: false })}>
          {this.renderGo(courseDto.course)}
          {this.renderMenu()}
          {this.renderMain(courseDto)}
        </div>
        {this.renderEditModal()}
      </>;
    }
  }
}

export default connect(
  (state) => ({
    currentUser: state.global.Authentication.currentUser,
    Settings: state.global.Settings
  }),
  (dispatch) => ({
    MyActions: MyDuck.getActions(dispatch),
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(CourseCardLearnReview);
