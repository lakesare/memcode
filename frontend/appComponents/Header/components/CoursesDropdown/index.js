import withRouter from '~/services/withRouter';
import clickShine from '~/services/clickShine';

import StandardTooltip from '~/components/StandardTooltip';
import CourseCard from './components/CourseCard';

import MyModel from '~/models/MyModel';
import SettingsDuck from '~/ducks/SettingsDuck';

import css from './index.scss';

class CoursesDropdown extends React.Component {
  static propTypes = {
    location: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired,
    Settings: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired
  }

  state = {
    searchString: '',
    isDropdownVisible: '',
    ifShining: false
  }

  shine = () => clickShine(this, 'ifShining')

  componentDidMount = () => {
    document.addEventListener('keydown', this.uiHideDropdownOnEsc, false);
  }

  componentDidUpdate = (prevProps) => {
    if (prevProps.location.pathname !== this.props.location.pathname) {
      this.uiHideDropdown();
    }
  }

  componentWillUnmount = () => {
    document.removeEventListener('keydown', this.uiHideDropdownOnEsc, false);
    clearTimeout(this.ifShiningTimeout);
  }

  uiHideDropdownOnEsc = (event) => {
    if (event.keyCode === 27) {
      this.uiHideDropdown();
    }
  }

  uiHideDropdown = () => {
    this.setState({ isDropdownVisible: false });
  }

  uiShowDropdown = () => {
    this.setState({ isDropdownVisible: true });
  }

  filterCoursesForSearchString = (dtos) =>
    dtos.filter((dto) =>
      dto.course.title.toLowerCase().includes(this.state.searchString.toLowerCase())
    )

  // [claude comment] the pinned courses show above the list, so not in it again
  getCourseDtos = () => {
    let courseDtos = this.props.My.courses
      .filter((dto) => !this.props.Settings.pinnedCourseIds.includes(dto.course.id))
      .map(MyModel.dtoToCourseCardProps);

    courseDtos = MyModel.filterCoursesByFocus(courseDtos, this.props.Settings, this.props.My);

    MyModel.sortByHowMuchToDo(courseDtos);
    return courseDtos;
  }

  getPinnedCourses = () => {
    let pinned = this.props.My.courses.filter((dto) =>
      this.props.Settings.pinnedCourseIds.includes(dto.course.id)
    );

    pinned = MyModel.filterCoursesByFocus(pinned, this.props.Settings, this.props.My);

    pinned = pinned
      .map(MyModel.dtoToCourseCardProps)
      .sort((a, b) => a.course.title.localeCompare(b.course.title));
    return pinned;
  }

  // [claude comment] what the list and the review count are narrowed to: { kind: 'course' | 'folder', name }, or null
  focusOf = () => {
    const { focusedCourseId, focusedFolderId } = this.props.Settings;
    if (focusedCourseId) {
      const dto = this.props.My.courses.find((someDto) => someDto.course.id === focusedCourseId);
      return { kind: 'course', name: dto ? dto.course.title : `#${focusedCourseId}` };
    }
    const folder = focusedFolderId && this.props.My.courseFolders ? this.props.My.courseFolders.find((f) => f.id === focusedFolderId) : null;
    return folder ? { kind: 'folder', name: folder.name } : null;
  }

  unfocus = () => {
    this.props.SettingsActions.updateSetting('focusedCourseId', null);
    this.props.SettingsActions.updateSetting('focusedFolderId', null);
  }

  renderFocusNote = (focus) =>
    <div className="focus-note">
      Focused on the {focus.kind} "{focus.name}"
      <button type="button" className="unfocus" onClick={this.unfocus}>Show all courses</button>
    </div>

  renderDropdown = () => {
    const focus = this.focusOf();
    if (!this.props.My.coursesAlreadyFetched) {
      return <div style={{ padding: "5px 10px", fontSize: "12px" }}>Loading courses...</div>;
    } else if (this.getCourseDtos().length === 0 && this.getPinnedCourses().length === 0) {
      return focus ?
        <div className={css.tooltip}>
          {this.renderFocusNote(focus)}
          <div className="empty-focus">{focus.kind === 'course' ? 'You are not learning this course.' : 'You are not learning any course in this folder.'}</div>
        </div> :
        <div style={{ padding: "5px 10px", fontSize: "12px" }}>
          You are not learning any courses at the moment.<br/>
          When you start learning some course, it will appear in this dropdown.
        </div>;
    } else {
      return <div className={css.tooltip}>
        {focus && this.renderFocusNote(focus)}
        <div className="pinned-courses">
          {this.getPinnedCourses().map((courseDto) =>
            <CourseCard
              key={courseDto.course.id}
              courseDto={courseDto}
              pinned
            />
          )}
        </div>

        <div className="search-courses">
          <input
            className="standard-input -TextInput"
            type="text"
            value={this.state.searchString}
            onChange={(e) => this.setState({ searchString: e.target.value })}
            autoComplete="off"
          />
        </div>

        <div className="all-courses">
          {this.filterCoursesForSearchString(this.getCourseDtos()).map((courseDto) =>
            <CourseCard
              key={courseDto.course.id}
              courseDto={courseDto}
              searchString={this.state.searchString}
            />
          )}
        </div>
      </div>;
    }
  }

  renderNOfProblemsToReview = () => {
    let courses = this.props.My.courses;

    courses = MyModel.filterCoursesByFocus(courses, this.props.Settings, this.props.My);

    const dtosToReview = MyModel.getDtosToReview(courses);
    const nOfProblems = MyModel.countAllProblemsToReview(dtosToReview);

    return <div className={`button total-n-to-review-button ${this.props.My.speCourses.status === 'request' ? '-loading' : '-not-loading'} ${this.props.My.speCourses.status === 'success' ? '-just-saved' : ''} ${nOfProblems === 0 ? '-zero' : ''}`}>
      {nOfProblems || ""}
    </div>;
  }

  render = () =>
    <StandardTooltip
      tooltipEl={this.renderDropdown()}
      tooltipProps={{
        className: 'standard-tooltip -no-padding -bright my-courses-dropdown',
        interactive: true,
        placement: 'bottom-end',
        // trigger: 'click',
        arrow: false,
        // plugins: [hideOnEsc],
        onShow: () => {
          // This is primarily for courses to renew!
          this.setState({ searchString: '' });
        },
        // visible: this.state.isDropdownVisible,
        // onClickOutside: this.uiHideDropdown
        trigger: 'mouseenter click'
      }}
      width={window.innerWidth >= 500 ? 420 : 800}
    >
      <div className="my-courses-toggler">
        <button
          type="button"
          className={`button link courses ${this.state.ifShining ? '-shining' : ''}`}
          onClick={() => { this.shine(); if (this.state.isDropdownVisible) { this.uiHideDropdown(); } else { this.uiShowDropdown(); } }}
        >
          Courses

          {this.renderNOfProblemsToReview()}

        </button>
      </div>
    </StandardTooltip>
}

export default withRouter(connect(
  (state) => ({
    My: state.global.My,
    Settings: state.global.Settings
  }),
  (dispatch) => ({
    SettingsActions: SettingsDuck.getActions(dispatch)
  })
)(CoursesDropdown));
