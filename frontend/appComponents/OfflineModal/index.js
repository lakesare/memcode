import { Link } from 'react-router';
import TogglerAndModal from '~/components/TogglerAndModal';
import ProgressBar from '~/components/ProgressBar';
import Icon from '~/components/Icon';
import OfflineDuck from '~/ducks/OfflineDuck';
import pluralize from '~/services/pluralize';

import css from './index.scss';

const flashcardsIgnored = ['flashcard ignored', 'flashcards ignored'];
const flashcardsUnlearned = ['flashcard unlearned', 'flashcards unlearned'];
const marksInBooks = ['change in a book', 'changes in books'];
const libraryChanges = ['change to the library', 'changes to the library'];
// [claude comment] by the kinds in Offline.queuedChangeCounts - kinds with the same name add up
const queuedChangeNames = {
  'CourseApi.createCourse':                               ['course created', 'courses created'],
  'CourseApi.updateCourse':                               ['course edited', 'courses edited'],
  'ProblemApi.create':                                    ['flashcard created', 'flashcards created'],
  'ProblemApi.update':                                    ['flashcard edited', 'flashcards edited'],
  'ProblemApi.deleteMany':                                ['flashcard deleted', 'flashcards deleted'],
  'ProblemApi.moveToCourseMany':                          ['flashcard moved', 'flashcards moved'],
  'ProblemApi.reorder':                                   ['course reordered', 'courses reordered'],
  'ProblemUserIsLearningApi.reviewProblem':               ['review', 'reviews'],
  'ProblemUserIsLearningApi.learnProblem':                ['flashcard learned', 'flashcards learned'],
  'ProblemUserIsLearningApi.ignoreProblem':               flashcardsIgnored,
  'ProblemUserIsLearningApi.ignoreAlreadyLearnedProblem': flashcardsIgnored,
  'ProblemUserIsLearningApi.unlearnAlreadyLearnedProblem': flashcardsUnlearned,
  'ProblemUserIsLearningApi.unlearnUnignoreProblem':      flashcardsUnlearned,
  'PdfApi.createHighlight':                               marksInBooks,
  'PdfApi.deleteHighlight':                               marksInBooks,
  'PdfApi.createBookmark':                                marksInBooks,
  'PdfApi.removeBookmark':                                marksInBooks,
  'PdfApi.restoreBookmark':                               marksInBooks,
  'PdfApi.deleteBookmark':                                marksInBooks,
  'PdfApi.setBookmarkRegion':                             marksInBooks,
  'PdfApi.updatePdf':                                     marksInBooks,
  'PdfApi.setAnchors':                                    marksInBooks,
  'PdfApi.addBookFlashcard':                              ['flashcard from a book', 'flashcards from books'],
  'PdfFileApi.upload':                                    ['book added', 'books added'],
  'PdfFileApi.fromLink':                                  ['link added', 'links added'],
  'PdfApi.movePdf':                                       libraryChanges,
  'PdfApi.setPdfPosition':                                libraryChanges,
  'PdfApi.deletePdf':                                     libraryChanges,
  'PdfApi.createFolder':                                  libraryChanges,
  'PdfApi.renameFolder':                                  libraryChanges,
  'PdfApi.moveFolder':                                    libraryChanges,
  'PdfApi.nestFolder':                                    libraryChanges,
  'PdfApi.deleteFolder':                                  libraryChanges
};
const otherChanges = ['other change', 'other changes'];

class OfflineModal extends React.Component {
  static propTypes = {
    toggler:        PropTypes.element.isRequired,
    Offline:        PropTypes.object.isRequired,
    OfflineActions: PropTypes.object.isRequired,
    My:             PropTypes.object.isRequired
  }

  state = {
    ifWithImages: false
  }

  onOpen = () => {
    this.props.OfflineActions.loadState();
  }

  // [claude comment] on while the first download runs too, before anything is saved
  ifOn = () =>
    Boolean(this.props.Offline.meta) || this.props.Offline.status === 'downloadingCourses'

  ifWithImages = () =>
    this.props.Offline.meta ? this.props.Offline.meta.ifWithImages : this.state.ifWithImages

  toggleOn = () => {
    if (this.ifOn()) {
      this.props.OfflineActions.turnOff();
    } else {
      this.props.OfflineActions.download(this.state.ifWithImages);
    }
  }

  toggleImages = (event) => {
    if (this.props.Offline.meta) {
      this.props.OfflineActions.setIfWithImages(event.target.checked);
    } else {
      this.setState({ ifWithImages: event.target.checked });
    }
  }

  ifShowImagesProgress = () => {
    const { meta, status, nOfImagesDownloaded } = this.props.Offline;
    return meta &&
      meta.imageUrls.length > 0 &&
      status !== 'downloadingCourses' &&
      (status === 'downloadingImages' || nOfImagesDownloaded < meta.imageUrls.length);
  }

  // [claude comment] only the images saved so far - the progress bar shows how many are still coming
  renderStatus = () => {
    const { meta, nOfImagesDownloaded } = this.props.Offline;
    const countOf = (n, one, many) => `${n.toLocaleString('en-US')} ${pluralize(n, one, many)}`;
    const counts = [
      countOf(meta.courseIds.length, 'course', 'courses'),
      countOf(meta.nOfFlashcards, 'flashcard', 'flashcards'),
      ...(meta.ifWithImages && nOfImagesDownloaded > 0 ? [countOf(nOfImagesDownloaded, 'image', 'images')] : [])
    ];
    return <div className="status">
      <div className="ready"><span className="dot"/>Ready offline</div>
      <div className="counts">{counts.join(' · ')}</div>
    </div>;
  }

  renderQueuedChanges = () => {
    const nByNames = new Map();
    Object.entries(this.props.Offline.queuedChangeCounts).forEach(([kind, n]) => {
      const names = queuedChangeNames[kind] ? queuedChangeNames[kind] : otherChanges;
      nByNames.set(names, (nByNames.has(names) ? nByNames.get(names) : 0) + n);
    });
    const parts = [...nByNames].map(([[one, many], n]) => `${n} ${pluralize(n, one, many)}`);
    const total = [...nByNames.values()].reduce((sum, n) => sum + n, 0);
    return <div className="queued-changes">
      {total} local {pluralize(total, 'change', 'changes')} ({parts.join(', ')}) {pluralize(total, 'is', 'are')} waiting to be sent.
    </div>;
  }

  renderCoursesProgress = () => {
    const { nOfCoursesDownloaded, nOfCoursesToDownload } = this.props.Offline;
    return <div className="progress">
      <div className="progress-label">Downloading courses... {nOfCoursesDownloaded} / {nOfCoursesToDownload}</div>
      <ProgressBar currentAmount={nOfCoursesDownloaded} maxAmount={Math.max(nOfCoursesToDownload, 1)}/>
    </div>;
  }

  renderImagesProgress = () => {
    const { meta, status, nOfImagesDownloaded, nOfImagesFailed } = this.props.Offline;
    const nOfImages = meta.imageUrls.length;
    return <div className="progress">
      <div className="progress-label">
        <span>
          Images: {nOfImagesDownloaded} / {nOfImages}
          {nOfImagesFailed > 0 && <span className="failed"> ({nOfImagesFailed} failed)</span>}
        </span>
        {
          status === 'downloadingImages' ?
            <button type="button" className="button -white pause-button" onClick={this.props.OfflineActions.pauseImages}>Pause</button> :
            <button type="button" className="button -white pause-button" onClick={this.props.OfflineActions.downloadImages}>Resume</button>
        }
      </div>
      <ProgressBar currentAmount={nOfImagesDownloaded + nOfImagesFailed} maxAmount={nOfImages}/>
    </div>;
  }

  renderCourseLink = (courseId, closeModal) => {
    const courseDto = this.props.My.courses.find((dto) => dto.course.id === courseId);
    if (courseDto) {
      return <Link to={`/courses/${courseId}`} onClick={closeModal}>{courseDto.course.title}</Link>;
    } else {
      return 'a course';
    }
  }

  renderNotice = (notice, closeModal) => {
    switch (notice.kind) {
      case 'overwrote':
        return <>Your edit of a flashcard in {this.renderCourseLink(notice.courseId, closeModal)} replaced a newer version that was saved elsewhere.</>;
      case 'refused':
        // [claude comment] a change from the reader (/books) has no course
        return notice.courseId ?
          <>Couldn't save {notice.what} in {this.renderCourseLink(notice.courseId, closeModal)}: {notice.error}</> :
          <>Couldn't save {notice.what}: {notice.error}</>;
    }
  }

  renderNotices = (closeModal) =>
    <div className="notices">
      {this.props.Offline.notices.map((notice) =>
        <div key={notice.noticeId} className="notice">
          <div className="text">{this.renderNotice(notice, closeModal)}</div>
          <button
            type="button"
            className="dismiss-button"
            aria-label="Dismiss"
            onClick={() => this.props.OfflineActions.dismissNotice(notice.noticeId)}
          >×</button>
        </div>
      )}
    </div>

  render = () =>
    <TogglerAndModal toggler={this.props.toggler} afterOpen={this.onOpen}>{(closeModal) =>
      <section className={`standard-modal standard-modal--sm ${css.local}`}>
        <div className="standard-modal__header">
          <h2 className="standard-modal__title">Offline</h2>
          <div className="standard-modal__description">
            Review and edit the courses you're learning without internet.
          </div>
        </div>

        <div className="standard-modal__main">
          <div className="settings">
            <label className="setting">
              <span className="setting-name"><Icon name="download"/>Keep my courses offline</span>
              <input type="checkbox" role="switch" checked={this.ifOn()} onChange={this.toggleOn}/>
            </label>
            <label className="setting">
              <span className="setting-name"><Icon name="image"/>Include images</span>
              <input
                type="checkbox"
                role="switch"
                checked={this.ifWithImages()}
                disabled={this.props.Offline.status === 'downloadingCourses'}
                onChange={this.toggleImages}
              />
            </label>
          </div>

          {this.props.Offline.meta && this.props.Offline.status !== 'downloadingCourses' && this.renderStatus()}

          {this.props.Offline.status === 'downloadingCourses' && this.renderCoursesProgress()}
          {this.ifShowImagesProgress() && this.renderImagesProgress()}
          {
            (this.props.Offline.status === 'downloadingCourses' || this.props.Offline.status === 'downloadingImages') &&
            <div className="background-hint">You can close this - it keeps downloading in the background.</div>
          }

          {this.props.Offline.nOfQueuedChanges > 0 && this.renderQueuedChanges()}

          {this.props.Offline.notices.length > 0 && this.renderNotices(closeModal)}

          {
            this.props.Offline.error &&
            <div className="error">{this.props.Offline.error}</div>
          }
        </div>
      </section>
    }</TogglerAndModal>
}

export default connect(
  (state) => ({
    Offline: state.global.Offline,
    My: state.global.My
  }),
  (dispatch) => ({
    OfflineActions: dispatch(OfflineDuck.getActions)
  })
)(OfflineModal);
