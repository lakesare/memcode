import Icon from '~/components/Icon';
import { TEXT_SIZES } from '~/services/epub/epubMarks';
import READER_THEMES from '~/services/pdf/readerThemes';
import icons from '../../icons';

import css from './index.scss';

const TRIM_MODE_NAMES = { off: 'Off', auto: 'Auto', manual: 'Manual' };

class MoreMenu extends React.Component {
  static propTypes = {
    pdf: PropTypes.object.isRequired,
    onMarkDone: PropTypes.func.isRequired,
    onOpenSearch: PropTypes.func.isRequired,
    ifReadBarsShown: PropTypes.bool.isRequired,
    onToggleReadBars: PropTypes.func.isRequired,
    ifReadPagesHidden: PropTypes.bool.isRequired,
    nOfNewlyReadPages: PropTypes.number.isRequired,
    onToggleReadPagesHidden: PropTypes.func.isRequired,
    onHideReadPages: PropTypes.func.isRequired,
    theme: PropTypes.string.isRequired,
    onThemeChange: PropTypes.func.isRequired,
    ifEpub: PropTypes.bool.isRequired,
    textSize: PropTypes.number.isRequired,
    ifTextSizeDisabled: PropTypes.bool.isRequired,
    onTextSizeChange: PropTypes.func.isRequired,
    trimMode: PropTypes.oneOf(['off', 'auto', 'manual']).isRequired,
    onTrimModeChange: PropTypes.func.isRequired
  }

  state = {
    ifTrimOptionsOpen: false
  }

  render = () =>
    <span className={css.moreMenu} role="menu">
      <button type="button" role="menuitemcheckbox" aria-checked={!!this.props.pdf.doneAt} className="mark-done" onClick={() => this.props.onMarkDone(!this.props.pdf.doneAt)}>
        Done
        <span className="done-check">{this.props.pdf.doneAt && <Icon name="check_circle"/>}</span>
      </button>
      <button type="button" role="menuitem" className="search" onClick={this.props.onOpenSearch}>
        Search<span className="value">{icons.search}</span>
      </button>
      <button type="button" role="menuitemcheckbox" aria-checked={this.props.ifReadBarsShown} onClick={this.props.onToggleReadBars}>
        Progress bars<span className="value">{this.props.ifReadBarsShown ? 'on' : 'off'}</span>
      </button>
      <button type="button" role="menuitemcheckbox" aria-checked={this.props.ifReadPagesHidden} onClick={this.props.onToggleReadPagesHidden}>
        Hide read pages<span className="value">{this.props.ifReadPagesHidden ? 'on' : 'off'}</span>
      </button>
      {
        this.props.nOfNewlyReadPages > 0 &&
        <button type="button" role="menuitem" className="sub-action" onClick={this.props.onHideReadPages}>
          Hide {this.props.nOfNewlyReadPages} newly read {this.props.nOfNewlyReadPages === 1 ? 'page' : 'pages'}
        </button>
      }
      <span className="theme-row">
        Theme
        <span className="segmented" role="radiogroup" aria-label="Theme">
          {Object.keys(READER_THEMES).map((theme) =>
            <button
              type="button"
              role="radio"
              key={theme}
              className={this.props.theme === theme ? '-active' : ''}
              aria-checked={this.props.theme === theme}
              onClick={() => this.props.onThemeChange(theme)}
            >
              {READER_THEMES[theme].name}
            </button>
          )}
        </span>
      </span>
      {
        this.props.ifEpub &&
        <span className="text-size">
          Text size
          <span className="stepper">
            <button type="button" onClick={() => this.props.onTextSizeChange(-1)} disabled={this.props.textSize <= TEXT_SIZES[0] || this.props.ifTextSizeDisabled} aria-label="Smaller text">A−</button>
            <span className="value">{this.props.textSize}</span>
            <button type="button" onClick={() => this.props.onTextSizeChange(1)} disabled={this.props.textSize >= TEXT_SIZES[TEXT_SIZES.length - 1] || this.props.ifTextSizeDisabled} aria-label="Bigger text">A+</button>
          </span>
        </span>
      }
      <button
        type="button"
        aria-expanded={this.state.ifTrimOptionsOpen}
        onClick={() => this.setState((state) => ({ ifTrimOptionsOpen: !state.ifTrimOptionsOpen }))}
      >
        Trim margins
        <span className="value">
          {TRIM_MODE_NAMES[this.props.trimMode].toLowerCase()}
          <svg className={this.state.ifTrimOptionsOpen ? '-open' : ''} viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </span>
      </button>
      {
        this.state.ifTrimOptionsOpen &&
        <span className="segmented" role="radiogroup" aria-label="Trim margins">
          {['off', 'auto', 'manual'].map((mode) =>
            <button
              type="button"
              role="radio"
              key={mode}
              className={this.props.trimMode === mode ? '-active' : ''}
              aria-checked={this.props.trimMode === mode}
              onClick={() => this.props.onTrimModeChange(mode)}
            >
              {TRIM_MODE_NAMES[mode]}
            </button>
          )}
        </span>
      }
    </span>
}

export default MoreMenu;
