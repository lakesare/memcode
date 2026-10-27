import dayjs from 'dayjs';
import orFalse from '~/services/orFalse';
import pluralize from '~/services/pluralize';
import MyModel from '~/models/MyModel';
import api from '~/api';

import { Link } from 'react-router';

import ReadonlyEditor from '~/components/ReadonlyEditor';
import StandardTooltip from '~/components/StandardTooltip';
import StatsModal from '../components/StatsModal';

const repeatEveryHoursToLabel = (hours) => {
  const { amount, measure } = MyModel.dateToDueIn(dayjs().add(hours, 'hour'), { shortHours: true });
  return measure === 'h' ? `${amount}h` : `${amount} ${measure}`;
};

class CourseDescriptionAndStats extends React.Component {
  static propTypes = {
    currentUser: orFalse(PropTypes.object).isRequired,
    courseDto: PropTypes.object.isRequired,
    ifWithDescriptionPlaceholder: PropTypes.bool.isRequired,
    My: PropTypes.object.isRequired
  }

  state = {
    // [claude comment] the public folders this course is in, the one with most courses first
    folderCards: []
  }

  componentDidMount = () => {
    this.apiGetFolders();
  }

  componentDidUpdate = (prevProps) => {
    if (prevProps.courseDto.course.id !== this.props.courseDto.course.id) this.apiGetFolders();
  }

  componentWillUnmount = () => {
    this.unmounted = true;
  }

  apiGetFolders = () => {
    const courseId = this.props.courseDto.course.id;
    if (!this.props.courseDto.course.ifPublic || courseId < 0) {
      this.setState({ folderCards: [] });
    } else {
      api.get.CourseFolderApi.getPublicFolders(false, { courseId })
        .then((folderCards) => { if (!this.unmounted && this.props.courseDto.course.id === courseId) this.setState({ folderCards }); })
        .catch(() => {});
    }
  }

  ifCanRateCourse = () => (
    this.props.currentUser &&
    this.props.courseDto.course.userId !== this.props.currentUser.id
  )

  ifAuthor = () => (
    this.props.currentUser &&
    this.props.courseDto.course.userId === this.props.currentUser.id
  )

  getCourseDescription = () => {
    const description = this.props.courseDto.course.description;
    if (this.props.ifWithDescriptionPlaceholder && this.ifAuthor() && !description) {
      return '<div class="placeholder">Click [edit] to add some description to your course ♥</div>';
    }
    return description;
  }

  renderStat = (icon, stat) =>
    <li>
      <div className="stat">{stat}</div>
      <div className="icon">{icon}</div>
    </li>

  // lakesare:here
  renderReviewInStat = () => {
    const dto = this.props.My.courses.find((c) => c.course.id === this.props.courseDto.course.id);
    // If we're not learning this course (maybe it's just a test drive)
    if (!dto) {
      return null;
    }
    const nextDueDateIn = MyModel.getNextDueDateIn(dto);

    if (nextDueDateIn === null) {
      return null;
    }
    return this.renderStat(
      <i className="fa fa-hourglass-start"/>,
      <div className="stat-line">
        <span className="label">Review in</span>
        <span className="number">{nextDueDateIn.amount}</span>
        <span className="label">{nextDueDateIn.measure}</span>
      </div>
    );
  }

  renderFixedIntervalLabel = () => {
    const cuil = this.props.courseDto.courseUserIsLearning;
    if (!cuil || !cuil.active || !cuil.repeatEveryHours) {
      return null;
    }
    return <li className="-fixed-interval-label">
      <div className="stat">
        <StandardTooltip
          tooltipEl={`This course is on a fixed review schedule, you will be asked to review the flashcards every ${cuil.repeatEveryHours} ${pluralize(cuil.repeatEveryHours, 'hour', 'hours')}.`}
          tooltipProps={{ placement: 'bottom' }}
        >
          <div className="course-label -fixed-interval">FIXED INTERVAL ({repeatEveryHoursToLabel(cuil.repeatEveryHours)})</div>
        </StandardTooltip>
      </div>
    </li>;
  }

  render = () =>
    <section className="course-description-and-stats">
      <div className="container">
        <ReadonlyEditor
          className="course-description"
          html={this.getCourseDescription()}
        />

        <ul className="course-stats">
          {this.renderFixedIntervalLabel()}

          {
            this.props.courseDto.courseUserIsLearning &&
            this.props.courseDto.courseUserIsLearning.active &&
            this.renderReviewInStat()
          }

          {this.props.courseDto.amountOfLearners > 0 && this.renderStat(
            <i className="fa fa-users"/>,
            <StatsModal
              toggler={
                <a className="stat-line -fade-out-on-hover">
                  <span className="number">{this.props.courseDto.amountOfLearners}</span>
                  <span className="label">{pluralize(this.props.courseDto.amountOfLearners, 'student', 'students')}</span>
                </a>
              }
              course={this.props.courseDto.course}
              currentUser={this.props.currentUser}
              author={this.props.courseDto.author}
            />
          )}

          {this.renderStat(
            <i className="fa fa-list"/>,
            <div className="stat-line">
              <span className="number">{this.props.courseDto.amountOfProblems}</span>
              <span className="label">{pluralize(this.props.courseDto.amountOfProblems, 'flashcard', 'flashcards')}</span>
            </div>
          )}

          {this.state.folderCards.length > 0 && this.renderStat(
            <i className="fa fa-folder-o"/>,
            <Link className="stat-line folder-line -fade-out-on-hover" to={`/users/${this.state.folderCards[0].author.id}/folders/${this.state.folderCards[0].folder.id}`} title={`${this.state.folderCards[0].nOfCourses} courses in this folder`}>
              <span className="label">In</span>
              <span className="folder-name">{this.state.folderCards[0].folder.name}</span>
            </Link>
          )}

          {/* <CourseStarRating */}
          {/*   courseId={this.props.courseDto.course.id} */}
          {/*   ifCanRateCourse={this.ifCanRateCourse()} */}
          {/* /> */}
        </ul>
      </div>
    </section>
}

export default CourseDescriptionAndStats;
