import orFalse from '~/services/orFalse';
import { NavLink } from 'react-router';
import { SignInLinks } from './components/SignInLinks';
import CurrentUser from './components/CurrentUser';
import Tools from './components/Tools';
import Logo from './components/Logo';
import CoursesDropdown from './components/CoursesDropdown';
import CreateCourseButton from '~/components/CreateCourseButton';
import clickShine from '~/services/clickShine';

import css from './index.scss';

class Header extends React.Component {
  static propTypes = {
    currentUser: orFalse(PropTypes.object).isRequired,
    dontLinkToLearnOrReview: PropTypes.number
  }

  state = {
    ifCreateShining: false
  }

  componentWillUnmount = () => {
    clearTimeout(this.ifCreateShiningTimeout);
  }

  renderNavigation = () =>
    <nav>
      {
        !this.props.currentUser &&
        <NavLink
          end
          to="/courses"
          className="button link courses"
        >Courses</NavLink>
      }
      <CreateCourseButton>
        <button className={`button link create ${this.state.ifCreateShining ? '-shining' : ''}`} onClick={() => clickShine(this, 'ifCreateShining')}>Create</button>
      </CreateCourseButton>
      {
        this.props.currentUser &&
        <CoursesDropdown/>
      }
      {
        false && this.props.currentUser &&
        <NavLink to="/books" className="button link books">Books</NavLink>
      }
      {
        !this.props.currentUser &&
        <NavLink
          end
          to="/contact"
          className="button link contact"
        >Contact</NavLink>
      }
    </nav>

  renderUser = () => (
    this.props.currentUser ?
      <CurrentUser
        currentUser={this.props.currentUser}
        dontLinkToLearnOrReview={this.props.dontLinkToLearnOrReview}
      /> :
      <SignInLinks/>
  )

  render = () =>
    <header className={css.header}>
      <div className="container">
        <Logo currentUser={this.props.currentUser}/>

        <div className={`nav-and-current-user ${!this.props.currentUser ? '-not-signed-in' : ''}`}>
          {this.renderNavigation()}
          <Tools ifSignedIn={!!this.props.currentUser}/>
          {this.renderUser()}
        </div>
      </div>
    </header>
}

export { Header };
export default connect(
  (state) => ({
    currentUser: state.global.Authentication.currentUser || false
  })
)(Header);
