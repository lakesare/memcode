import dayjs from 'dayjs';
import orFalse from '~/services/orFalse';
import pluralize from '~/services/pluralize';
import MyModel from '~/models/MyModel';
import api from '~/api';

import ReadonlyEditor from '~/components/ReadonlyEditor';
import StandardTooltip from '~/components/StandardTooltip';
import CourseMeta from './CourseMeta';

class CourseDescriptionAndStats extends React.Component {
  static propTypes = {
    currentUser: orFalse(PropTypes.object).isRequired,
    courseDto: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired,
    onOpenSharing: PropTypes.func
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
      <i className="fa fa-calendar"/>,
      <div className="stat-line">
        <span className="label">Review in</span>
        <span className="number">{nextDueDateIn.amount}</span>
        <span className="label">{nextDueDateIn.measure}</span>
      </div>
    );
  }

  renderScheduleStat = () => {
    const cuil = this.props.courseDto.courseUserIsLearning;
    if (!cuil || !cuil.active || !cuil.repeatEveryHours) {
      return null;
    }
    const { amount, measure } = MyModel.dateToDueIn(dayjs().add(cuil.repeatEveryHours, 'hour'));
    return this.renderStat(
      <i className="fa fa-refresh"/>,
      <StandardTooltip
        tooltipEl={`This course is on a fixed review schedule, you will be asked to review the flashcards every ${cuil.repeatEveryHours % 24 === 0 ? `${cuil.repeatEveryHours / 24} ${pluralize(cuil.repeatEveryHours / 24, 'day', 'days')}` : `${cuil.repeatEveryHours} ${pluralize(cuil.repeatEveryHours, 'hour', 'hours')}`}.`}
        tooltipProps={{ placement: 'bottom' }}
      >
        <div className="stat-line">
          <span className="label">Every</span>
          <span className="number">{amount}</span>
          <span className="label">{measure}</span>
        </div>
      </StandardTooltip>
    );
  }

  render = () =>
    <section className="course-description-and-stats">
      <div className="container">
        <div className="meta-and-description">
          <CourseMeta
            currentUser={this.props.currentUser}
            courseDto={this.props.courseDto}
            My={this.props.My}
            onOpenSharing={this.props.onOpenSharing}
            publicFolderCard={this.state.folderCards.length > 0 ? this.state.folderCards[0] : undefined}
          />
          {
            this.props.courseDto.course.description &&
            <ReadonlyEditor className="course-description" html={this.props.courseDto.course.description}/>
          }
        </div>

        <ul className="course-stats">
          {this.renderScheduleStat()}

          {
            this.props.courseDto.courseUserIsLearning &&
            this.props.courseDto.courseUserIsLearning.active &&
            this.renderReviewInStat()
          }

          {/* <CourseStarRating */}
          {/*   courseId={this.props.courseDto.course.id} */}
          {/*   ifCanRateCourse={this.ifCanRateCourse()} */}
          {/* /> */}
        </ul>
      </div>
    </section>
}

export default CourseDescriptionAndStats;
