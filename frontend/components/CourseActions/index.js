import Urls from '~/services/Urls';
import orFalse from '~/services/orFalse';
import api from '~/api';
import Roles from '~/services/Roles';
import MyModel from '~/models/MyModel';

import { Link }        from 'react-router';
import StandardTooltip from '~/components/StandardTooltip';
import MetaTags        from './components/MetaTags';
import Loading         from '~/components/Loading';
import Icon            from '~/components/Icon';

import CourseModal from './components/CourseModal';
import CuilButtons from './components/CuilButtons';
import ImportExportModal from '~/appComponents/ImportExportModal';
import CourseDescriptionAndStats from './components/CourseDescriptionAndStats';

import css from './index.scss';

class CourseActions extends React.Component {
  static propTypes = {
    courseId: PropTypes.number.isRequired,
    currentUser: orFalse(PropTypes.object).isRequired,
    type: PropTypes.oneOf(['editOrShow', 'review', 'learn']),

    My: PropTypes.object.isRequired,
    Settings: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired,
    currentProblem: PropTypes.object,
    updateCurrentProblem: PropTypes.func,
    onProblemsImported: PropTypes.func,
    restartReview: PropTypes.func,
    restartFailedReview: PropTypes.func,
    // [claude comment] on a test drive: { nLeft, nFailed, ifStarted } - see Page_courses_id_review's testDriveCounts
    testDrive: PropTypes.object
  }

  state = {
    // [claude comment] the edit modal opened on its Sharing tab, from the globe's tooltip
    ifSharingOpen: false
  }

  apiStartLearning = () =>
    api.post.CourseUserIsLearningApi.startLearningCourse(
      false,
      { courseId: this.props.courseId }
    )
      .then((courseUserIsLearning) => {
        this.props.MyActions.startLearningCourse(courseUserIsLearning, this.props.currentUser);
        this.props.MyActions.apiGetCourses();
      })

  apiStopLearning = () =>
    api.post.CourseUserIsLearningApi.stopLearningCourse(
      false,
      { courseId: this.props.courseId }
    )
      .then((courseUserIsLearning) => {
        this.props.MyActions.stopLearningCourse(courseUserIsLearning, this.props.currentUser);
      })

  apiResumeLearning = () =>
    api.post.CourseUserIsLearningApi.resumeLearningCourse(
      false,
      { courseId: this.props.courseId }
    )
      .then((courseUserIsLearning) => {
        this.props.MyActions.resumeLearningCourse(courseUserIsLearning, this.props.currentUser);
        this.props.MyActions.apiGetCourses();
      })

  uiUpdateCourse = (courseData) => {
    const spe = this.props.My.speCourseForActions;
    this.props.MyActions.setSpeCourseForActions({
      ...spe,
      payload: {
        ...spe.payload,
        course: courseData.course,
        courseCategory: courseData.courseCategory || spe.payload.courseCategory
      }
    });
  }

  // renderPlaceholder = () => (
  //   this.props.type === 'editOrShow' ?
  //     <div>
  //       <div style={{ height: 75, background: 'rgb(7, 9, 39)' }}/>
  //       <div style={{ height: 120, background: 'rgb(14, 16, 49)' }}/>
  //     </div> :
  //     null
  // )

  renderPlaceholder = () => {
    const dto = this.props.My.courses.find((someDto) => someDto.course.id === this.props.courseId);
//     const nOfProblemsToLearn = dto && dto.problems.filter(MyModel.isProblemToLearn).length;
//     const nOfProblemsToReview = dto && dto.problems.filter(MyModel.isProblemToReview).length;
//
//     console.log(dto);


    return <section className={`course-actions ${css.actions}`}>
      <section className="title-and-buttons">
        <div className="container">
          <section className="course-title_and_category_and_author">
            <h1 className="title">
              {
                dto ?
                  <Link to={`/courses/${dto.course.id}`}>
                    {dto.course.title}
                  </Link> :
                  ''
              }
            </h1>
          </section>

          <div className="buttons"/>

          {
//             dto &&
//             <CuilButtons
//               nOfProblemsToLearn={nOfProblemsToLearn}
//               nOfProblemsToReview={nOfProblemsToReview}
//               currentUser={this.props.currentUser}
//               courseDto={dto}
//
//               apiStartLearning={this.apiStartLearning}
//               apiStopLearning={this.apiStopLearning}
//               apiResumeLearning={this.apiResumeLearning}
//               MyActions={this.props.MyActions}
//               My={this.props.My}
//               type={this.props.type}
//             />
          }
        </div>
      </section>

      {
        // this.props.type === 'editOrShow' &&
        // <CourseDescriptionAndStats
        //   currentUser={this.props.currentUser}
        //   courseDto={courseDto}
        //   ifWithDescriptionPlaceholder={this.canIEditCourse()}
        //   My={this.props.My}
        // />
      }
    </section>;
  }

  canIEditCourse = () => {
    const currentUser = this.props.currentUser;
    const spe = this.props.My.speCourseForActions;
    if (spe.status !== 'success') return false;
    const { coauthors, course } = spe.payload;
    return Roles.canIEditCourse({ currentUser, coauthors, course });
  }

  renderTitleAndButtons = (courseDto) => {
    const dto = this.props.My.courses.find((someDto) => someDto.course.id === this.props.courseId);
    const nOfProblemsToLearn = (dto && dto.problems.filter(MyModel.isProblemToLearn).length) || 0;
    const nOfProblemsToReview = (dto && MyModel.getProblemsToReview(dto).length) || 0;
    const repetitionsDue = (dto && MyModel.countRepetitionsDue(dto)) || 0;

    return <section className="title-and-buttons">
      <div className="container">
        <section className="course-title_and_category_and_author">
          <h1 className="title">
            <Link to={Urls.courseShow(courseDto.course.id)}>
              {courseDto.course.title}
            </Link>
          </h1>

          {
            (
              this.props.type === 'editOrShow' ||
              this.props.type === 'learn'
            ) &&
            <section className="category_and_author">
              <div className="category">
                <span className="in-or-by">In</span>
                <Link to={`/courses?categoryId=${courseDto.courseCategory.id}`}>
                  {courseDto.courseCategory.name}
                </Link>
              </div>

              <div className="author">
                <span className="in-or-by">By</span>
                <Link to={`/users/${courseDto.author.id}`}>
                  {courseDto.author.username}
                </Link>
              </div>
            </section>
          }

          {
            (
              this.props.type === 'editOrShow' ||
              this.props.type === 'learn'
            ) &&
            this.canIEditCourse() &&
            <section className="edit-invite-buttons">
              <CourseModal
                toggler={
                  <button className="button edit-button" type="button">
                    <i className="fa fa-hand-pointer-o"/> EDIT
                  </button>
                }
                course={courseDto.course}
                uiUpdateCourse={this.uiUpdateCourse}
                MyActions={this.props.MyActions}
                author={courseDto.author}
                coauthors={courseDto.coauthors}
                amountOfProblems={courseDto.amountOfProblems}
                amountOfLearners={courseDto.amountOfLearners}
              />

              <ImportExportModal
                course={courseDto.course}
                MyActions={this.props.MyActions}
                onProblemsImported={this.props.onProblemsImported}
                toggler={
                  <button className="button invite-coauthor-button" type="button">
                    <i className="fa fa-download"/> IMPORT
                  </button>
                }
              />
            </section>
          }

          {
            this.props.type === 'editOrShow' &&
            courseDto.course.ifPublic &&
            this.canIEditCourse() &&
            <StandardTooltip
              width={230}
              tooltipEl={
                <div className="public-mark-tooltip">
                  <p>Public - anyone can find this course and start learning it.</p>
                  <button type="button" className="button -purple -move-up-on-hover sharing-button" onClick={() => { if (this.globeTooltip) this.globeTooltip.hide(); this.setState({ ifSharingOpen: true }); }}>Sharing settings</button>
                </div>
              }
              tooltipProps={{ placement: 'bottom', interactive: true, appendTo: () => document.body, onCreate: (instance) => { this.globeTooltip = instance; } }}
            >
              <span className="public-mark" aria-label="Public"><Icon name="public"/></span>
            </StandardTooltip>
          }

          {
            this.state.ifSharingOpen &&
            <CourseModal
              initialTab="Sharing"
              onClose={() => this.setState({ ifSharingOpen: false })}
              course={courseDto.course}
              uiUpdateCourse={this.uiUpdateCourse}
              MyActions={this.props.MyActions}
              author={courseDto.author}
              coauthors={courseDto.coauthors}
              amountOfProblems={courseDto.amountOfProblems}
              amountOfLearners={courseDto.amountOfLearners}
            />
          }

          {
            this.props.type === 'editOrShow' &&
            courseDto.course.duplicatedFromCourseId &&
            <StandardTooltip
              tooltipEl={<>This course was duplicated, see the <Link style={{ color: 'rgb(120, 175, 244)' }} to={`/courses/${courseDto.course.duplicatedFromCourseId}`} target="_blank">original course</Link>.</>}
              tooltipProps={{ placement: 'bottom', interactive: true }}
            >
              <div className="course-label -duplicated">DUPLICATED</div>
            </StandardTooltip>
          }
        </section>

        <CuilButtons
          nOfProblemsToLearn={nOfProblemsToLearn}
          nOfProblemsToReview={nOfProblemsToReview}
          repetitionsDue={repetitionsDue}
          currentUser={this.props.currentUser}
          courseDto={courseDto}
          author={courseDto.author}
          coauthors={courseDto.coauthors}

          apiStartLearning={this.apiStartLearning}
          apiStopLearning={this.apiStopLearning}
          apiResumeLearning={this.apiResumeLearning}
          MyActions={this.props.MyActions}
          My={this.props.My}
          Settings={this.props.Settings}
          SettingsActions={this.props.SettingsActions}
          type={this.props.type}
          currentProblem={this.props.currentProblem}
          updateCurrentProblem={this.props.updateCurrentProblem}
          ignoreCurrentFlashcard={this.props.ignoreCurrentFlashcard}
          restartReview={this.props.restartReview}
          testDrive={this.props.testDrive}
          restartFailedReview={this.props.restartFailedReview}

          canIEditCourse={this.canIEditCourse()}
          onProblemsImported={this.props.onProblemsImported}
          uiUpdateCourse={this.uiUpdateCourse}
        />
      </div>
    </section>;
  }

  render = () =>
    <Loading spe={this.props.My.speCourseForActions} placeholder={this.renderPlaceholder()}>{(courseDto) =>
      <section className={`course-actions ${css.actions}`}>
        {this.renderTitleAndButtons(courseDto)}

        {
          this.props.type === 'editOrShow' &&
          <CourseDescriptionAndStats
            currentUser={this.props.currentUser}
            courseDto={courseDto}
            ifWithDescriptionPlaceholder={this.canIEditCourse()}
            My={this.props.My}
          />
        }

        <MetaTags title={courseDto.course.title} description={courseDto.course.description}/>
      </section>
    }</Loading>
}

export { CourseActions };
export default CourseActions;
