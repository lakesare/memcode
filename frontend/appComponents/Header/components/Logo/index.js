import orFalse from '~/services/orFalse';
import Urls from '~/services/Urls';
import { Link } from 'react-router';
import getSeasonalTheme from '~/services/getSeasonalTheme';
import clickShine, { resumeClickShine } from '~/services/clickShine';

import halloweenLogo from './halloweenLogo.png';
import christmasLogo from './christmasLogo.png';

class Logo extends React.Component {
  static propTypes = {
    currentUser: orFalse(PropTypes.object).isRequired
  }

  state = {
    ifShining: false
  }

  componentDidMount = () => {
    resumeClickShine(this, 'ifShining', 'logo');
  }

  componentWillUnmount = () => {
    clearTimeout(this.ifShiningTimeout);
  }

  getLink = () => {
    const currentUser = this.props.currentUser;

    // Signed-in
    if (currentUser) {
      return Urls.courses();
    // Not signed-in
    } else {
      // This renders to the '/articles/welcome', but with a nice '/' link
      return '/';
    }
  }

  renderSeasonalDecoration = () => {
    const theme = getSeasonalTheme();
    if (theme === 'halloween') {
      return <img className="halloween" src={halloweenLogo} alt="Halloween pumpkin" aria-hidden="true"/>;
    } else if (theme === 'christmas') {
      return <img className="christmas-icon" src={christmasLogo} alt="Christmas mistletoe" aria-hidden="true"/>;
    }
    return null;
  }

  render = () =>
    <Link className={`logo ${this.state.ifShining ? '-shining' : ''}`} to={this.getLink()} onClick={() => clickShine(this, 'ifShining', 'logo')}>
      {this.renderSeasonalDecoration()}
      MEMCODE
    </Link>
}

export default Logo;
