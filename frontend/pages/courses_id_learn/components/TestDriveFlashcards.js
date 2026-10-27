import api from '~/api';
import withOfflineFallback from '~/services/offline/withOfflineFallback';
import offlineFallbacks from '~/services/offline/fallbacks';
import tempIds from '~/services/offline/tempIds';
import { Loading } from '~/components/Loading';
import Problem from '~/components/Problem';

// [claude comment] the learn page of a test drive (/courses/:id/test-drive/learn): all flashcards of the course, clicking one learns or unlearns it in this browser (testDriveProgress)
class TestDriveFlashcards extends React.Component {
  static propTypes = {
    courseId: PropTypes.number.isRequired,
    learnedIds: PropTypes.array.isRequired,
    toggleLearned: PropTypes.func.isRequired
  }

  state = {
    speGetPage: {}
  }

  componentDidMount = () =>
    this.apiGetProblems()

  componentDidUpdate = (prevProps) => {
    if (prevProps.courseId !== this.props.courseId) {
      this.apiGetProblems();
    }
  }

  apiGetProblems = () => {
    const courseId = this.props.courseId;
    return withOfflineFallback(
      (spe) => this.setState({ speGetPage: spe }),
      (dispatchSpe) => api.get.PageApi.getReviewSimulatedPage(dispatchSpe, { courseId }),
      () => offlineFallbacks.getReviewSimulatedPage(courseId),
      { ifOnlyOffline: tempIds.isTempId(courseId) }
    );
  }

  render = () =>
    <>
      <nav>
        <section className="instructions container">
          Click flashcards to learn them.<br/>
          After learning some cards, press <em className="review">test drive</em> to test yourself.
        </section>
      </nav>

      <Loading spe={this.state.speGetPage}>{({ problems }) =>
        <section className="tab-content container">
          {problems.map((problem) =>
            <div key={problem.id} className="problem-wrapper-wrapper">
              <div
                className={`problem-wrapper ${this.props.learnedIds.includes(problem.id) ? '-learned' : '-yet-to-learn'}`}
                onClick={() => this.props.toggleLearned(problem.id)}
              >
                <Problem mode="show" problemContent={problem.content} problemType={problem.type}/>
              </div>
            </div>
          )}
        </section>
      }</Loading>
    </>
}

export default TestDriveFlashcards;
