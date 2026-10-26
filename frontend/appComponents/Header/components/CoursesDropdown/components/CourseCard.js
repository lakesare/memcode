import Urls from '~/services/Urls';
import MyModel from '~/models/MyModel';

import { Link } from 'react-router';

class CourseCard extends React.Component {
  static propTypes = {
    courseDto: PropTypes.shape({
      course: PropTypes.object.isRequired,
      amountOfProblemsToLearn: PropTypes.number.isRequired,
      amountOfProblemsToReview: PropTypes.number.isRequired,
      nextDueDate: PropTypes.string,
    }),
    pinned: PropTypes.bool,
    searchString: PropTypes.string
  }

  boldenTitle = (title, searchString) => {
    // "hello", "ll" => 2
    const beginsToMatchAt = title.toLowerCase().indexOf(
      searchString.toLowerCase()
    );
    const endsToMatchAt = beginsToMatchAt + searchString.length;

    // was match in a description instead of in a title?
    // don't bolden anything, return the string as it is
    if (beginsToMatchAt === -1) {
      return title;
    }

    const boldenedTitle =
      title.slice(0, beginsToMatchAt) +
      '<mark>' +
      title.slice(beginsToMatchAt, endsToMatchAt) +
      '</mark>' +
      title.slice(endsToMatchAt);

    return boldenedTitle;
  }

  renderTitle = () => {
    const title = this.props.courseDto.course.title;
    const searchString = this.props.searchString;

    if (this.props.pinned) {
      return <div className="title">{title}</div>;
    } else {
      return <div
        className="title"
        dangerouslySetInnerHTML={{
          __html: this.boldenTitle(title, searchString)
        }}
      />;
    }
  }

  render = () => {
    const courseDto = this.props.courseDto;
    if (this.props.pinned && (courseDto.amountOfProblemsToReview || courseDto.amountOfProblemsToLearn)) {
      return (
        <div className="course-li -pinned">
          <Link className="title" to={Urls.courseShow(courseDto.course.id)}>
            {this.renderTitle()}
          </Link>
          {
            courseDto.amountOfProblemsToReview ?
              <Link className="action -review" to={Urls.courseReview(courseDto.course.id)}>
                {courseDto.amountOfProblemsToReview}
              </Link> :
              <Link className="action -learn" to={Urls.courseLearn(courseDto.course.id)}>
                {courseDto.amountOfProblemsToLearn}
              </Link>
          }
        </div>
      );
    } else if (courseDto.amountOfProblemsToReview) {
      return (
        <div className="course-li -review">
          <Link className="title" to={Urls.courseReview(courseDto.course.id)}>
            {this.renderTitle()}
            <div className="action">{courseDto.amountOfProblemsToReview}</div>
          </Link>
        </div>
      );
    } else if (courseDto.amountOfProblemsToLearn) {
      return (
        <div className="course-li -learn">
          <Link className="title" to={Urls.courseLearn(courseDto.course.id)}>
            {this.renderTitle()}
            <div className="action">{courseDto.amountOfProblemsToLearn}</div>
          </Link>
        </div>
      );
    } else {
      // [claude comment] a course with nothing coming (no flashcards, or all of them ignored) is listed too, with a 0
      const nextDueDateIn = MyModel.getNextDueDateIn(courseDto);
      return (
        <div className={`course-li -next-due-date-in ${nextDueDateIn ? '' : '-nothing-coming'}`}>
          <Link className="title" to={Urls.courseShow(courseDto.course.id)}>
            {this.renderTitle()}
            <div className="action">
              {nextDueDateIn ? `${nextDueDateIn.amount} ${nextDueDateIn.measure}` : 0}
            </div>
          </Link>
        </div>
      );
    }
  }
}

export default CourseCard;
