import AnkiImport from '~/appComponents/AnkiImport';

class TabAnki extends React.Component {
  static propTypes = {
    courseId: PropTypes.number.isRequired,
    MyActions: PropTypes.object.isRequired,
    onProblemsImported: PropTypes.func,
    closeModal: PropTypes.func
  }

  // [claude comment] as SectionImportFlashcardsFromText does after its import
  onImported = async ({ createdProblemIds }) => {
    createdProblemIds.forEach((problemId) => {
      this.props.MyActions.createProblem(this.props.courseId, problemId);
    });
    if (this.props.onProblemsImported) await this.props.onProblemsImported();
    if (this.props.closeModal) this.props.closeModal();
  }

  render = () =>
    <div className="tab-anki">
      <AnkiImport courseId={this.props.courseId} onImported={this.onImported}/>
    </div>
}

export default TabAnki;
