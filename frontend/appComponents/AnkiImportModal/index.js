import withRouter from '~/services/withRouter';
import MyDuck from '~/ducks/MyDuck';

import TogglerAndModal from '~/components/TogglerAndModal';
import AnkiImport from '~/appComponents/AnkiImport';

// [claude comment] imports an Anki deck as a new course, and opens it
class AnkiImportModal extends React.Component {
  static propTypes = {
    toggler:   PropTypes.element.isRequired,
    history:   PropTypes.object.isRequired,
    MyActions: PropTypes.object.isRequired
  }

  render = () =>
    <TogglerAndModal toggler={this.props.toggler}>{(closeModal) =>
      <section className="standard-modal standard-modal--sm">
        <div className="standard-modal__header">
          <h2 className="standard-modal__title">Import from Anki</h2>
        </div>
        <div className="standard-modal__main">
          <AnkiImport
            onImported={({ courseId }) => {
              this.props.MyActions.apiGetCourses();
              closeModal();
              this.props.history.push(`/courses/${courseId}`);
            }}
          />
        </div>
      </section>
    }</TogglerAndModal>
}

export default withRouter(connect(
  () => ({}),
  (dispatch) => ({
    MyActions: dispatch(MyDuck.getActions)
  })
)(AnkiImportModal));
