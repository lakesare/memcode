import AnkiImport from '~/appComponents/AnkiImport';
import SectionImportFlashcardsFromText from './SectionImportFlashcardsFromText';
import SectionExportFlashcardsToText from './SectionExportFlashcardsToText';

import css from './index.scss';

class TabImportExport extends React.Component {
  static propTypes = {
    course: PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired,
    onProblemsImported: PropTypes.func,
    closeModal: PropTypes.func.isRequired
  }

  state = {
    kind: 'anki'
  }

  onAnkiImported = async ({ createdProblemIds }) => {
    createdProblemIds.forEach((problemId) => {
      this.props.MyActions.createProblem(this.props.course.id, problemId);
    });
    if (this.props.onProblemsImported) await this.props.onProblemsImported();
    this.props.closeModal();
  }

  renderKinds = () =>
    <div className="kinds" role="radiogroup" aria-label="Import or export">
      {[['anki', 'Import from Anki'], ['text', 'Import from text'], ['export', 'Export']].map(([kind, label]) =>
        <button
          type="button"
          role="radio"
          key={kind}
          className={this.state.kind === kind ? '-active' : ''}
          aria-checked={this.state.kind === kind}
          onClick={() => this.setState({ kind })}
        >{label}</button>
      )}
    </div>

  renderKind = () => {
    if (this.state.kind === 'anki') {
      return <AnkiImport courseId={this.props.course.id} onImported={this.onAnkiImported}/>;
    } else if (this.state.kind === 'text') {
      return <SectionImportFlashcardsFromText
        courseId={this.props.course.id}
        MyActions={this.props.MyActions}
        onProblemsImported={this.props.onProblemsImported}
        closeModal={this.props.closeModal}
      />;
    } else {
      return <SectionExportFlashcardsToText course={this.props.course}/>;
    }
  }

  render = () =>
    <div className={`tab-import-export ${css.tab}`}>
      {this.renderKinds()}
      {this.renderKind()}
    </div>
}

export default TabImportExport;
