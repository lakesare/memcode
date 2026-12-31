import api from '~/api';
import { Link } from 'react-router';

import Loading from '~/components/Loading';
import StandardTooltip from '~/components/StandardTooltip';

import css from './index.scss';

class FolderCoursesDropdown extends React.Component {
  static propTypes = {
    folder: PropTypes.shape({
      id: PropTypes.number.isRequired,
      name: PropTypes.string.isRequired,
      url: PropTypes.string.isRequired
    }).isRequired,
    courseId: PropTypes.number.isRequired
  }

  state = {
    speGetCourses: {}
  }

  componentDidUpdate = (prevProps) => {
    if (prevProps.folder.id !== this.props.folder.id) this.setState({ speGetCourses: {} });
  }

  onShow = () => {
    const status = this.state.speGetCourses.status;
    if (status !== 'request' && status !== 'success') {
      api.get.CourseFolderApi.getFolderCourses((spe) => this.setState({ speGetCourses: spe }), { folderId: this.props.folder.id });
    }
  }

  hide = () => {
    if (this.tippy) this.tippy.hide();
  }

  renderDropdown = () =>
    <div className={css.folderCoursesDropdown}>
      <Link className="open-folder" to={this.props.folder.url} onClick={this.hide}>
        <i className="fa fa-folder-open"/>
        <span className="name">{this.props.folder.name}</span>
        <span className="go">Go <span className="arrow">→</span></span>
      </Link>
      <Loading spe={this.state.speGetCourses}>{(courses) =>
        <ul className="courses">
          {courses.map((course) =>
            <li key={course.id}>
              <Link to={`/courses/${course.id}`} className={course.id === this.props.courseId ? '-current' : ''} onClick={this.hide}>{course.title}</Link>
            </li>
          )}
        </ul>
      }</Loading>
    </div>

  render = () =>
    <StandardTooltip
      tooltipEl={this.renderDropdown()}
      tooltipProps={{
        className: 'standard-tooltip -bright folder-courses-tippy',
        interactive: true,
        appendTo: () => document.body,
        placement: 'bottom-start',
        trigger: 'mouseenter click',
        arrow: false,
        onCreate: (instance) => { this.tippy = instance; },
        onShow: this.onShow
      }}
      width={340}
    >
      <button type="button" className="folder">{this.props.folder.name}</button>
    </StandardTooltip>
}

export default FolderCoursesDropdown;
