import CourseCardSimple from '~/appComponents/CourseCardSimple';
import CourseCardLearnReview from '~/appComponents/CourseCardLearnReview';

import css from './index.scss';

class ListOfCourseCards extends React.Component {
  static propTypes = {
    courseDtos: PropTypes.array.isRequired,
    // every Dto can have a type, or we can provide a single type for all dtos
    type: PropTypes.oneOf(['simple', 'learnReview']),
    className: PropTypes.string,
    // [claude comment] (courseDto, cardElement) => element - puts each card into something, e.g. a draggable slot on the user page
    wrapCard: PropTypes.func
  }

  static defaultProps = {
    className: ''
  }

  renderLayoutDivs = () =>
    [...Array(10)].map((_, i) => <div key={i} className="layout-div"/>)

  renderCard = (courseDto) =>
    this.props.type === 'simple' || courseDto.type === 'simple' ?
      <CourseCardSimple
        key={courseDto.course.id}
        courseDto={courseDto}
      /> :
      <CourseCardLearnReview
        key={courseDto.course.id}
        courseDto={courseDto}
      />

  render = () =>
    <section className={`${this.props.className} ${css.section}`}>
      {this.props.courseDtos.map((courseDto) =>
        this.props.wrapCard ? this.props.wrapCard(courseDto, this.renderCard(courseDto)) : this.renderCard(courseDto)
      )}
      {this.renderLayoutDivs()}
    </section>
}

export default ListOfCourseCards;
