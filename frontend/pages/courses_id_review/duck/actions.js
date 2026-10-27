import api from '~/api';
import MyDuck from '~/ducks/MyDuck';
import FailedFlashcardsDuck from '~/ducks/FailedFlashcardsDuck';
import offlineApi from '~/services/offline/offlineApi';
import withOfflineFallback from '~/services/offline/withOfflineFallback';
import offlineFallbacks from '~/services/offline/fallbacks';
import tempIds from '~/services/offline/tempIds';
import testDriveProgress from '~/services/testDriveProgress';

import selectors from './selectors';

const ignoreCurrentFlashcard = () =>
  (dispatch, getState) => {
    const state = getState().pages.Page_courses_id_review;
    const currentIndex = state.statusOfSolving.index;
    if (state.ifReviewingFailedProblems) {
      dispatch({
        type: 'DELETE_FROM_FAILED_PROBLEMS',
        payload: currentIndex
      });

      const ifNextReReviewProblem = state.indexesOfFailedProblems[0];
      if (ifNextReReviewProblem) {
        dispatch({
          type: 'SET_NEXT_REREVIEW_PROBLEM'
        });
      } else {
        dispatch({
          type: 'SET_NEXT_PROBLEM',
          payload: -1 // ??? unsure
        });
      }
    } else {
      dispatch({
        type: 'SET_NEXT_PROBLEM',
        payload: currentIndex + 1
      });
    }
  }

const enterPressed = () =>
  (dispatch, getState) => {
    const state = getState().pages.Page_courses_id_review;
    if (state.ifReviewingFailedProblems) {
      enterPressedInFailedMode(true)(dispatch, getState);
    } else {
      const currentProblem = selectors.deriveCurrentProblem(state);
      switch (state.statusOfSolving.status) {
        case 'solving':
          dispatch({ type: 'SET_STATUS_TO_SEEING_ANSWER' });
          break;
        case 'seeingAnswer': {
          const score = selectors.deriveScore(state, getState().global.Settings.clozeDeletionMode);
          const currentIndex = state.statusOfSolving.index;
          offlineApi.ProblemUserIsLearningApi.reviewProblem(
            false,
            {
              id: state.speGetPage.payload.courseUserIsLearning.id,
              problemId: currentProblem.id,
              performanceRating: score
            },
            { courseId: currentProblem.courseId }
          );
          // [claude comment] this review is recorded, so it is also what puts the flashcard on the red FAILED pile or takes it off again
          const FailedFlashcardsActions = FailedFlashcardsDuck.getActions(dispatch, getState);
          if (score < 5) {
            FailedFlashcardsActions.addProblem(currentProblem.courseId, currentProblem.id);
            dispatch({
              type: 'ADD_TO_FAILED_PROBLEMS',
              payload: currentIndex
            });
          } else {
            FailedFlashcardsActions.removeProblem(currentProblem.courseId, currentProblem.id);
          }
          dispatch({
            type: 'SET_NEXT_PROBLEM',
            payload: currentIndex + 1
          });

          MyDuck.getActions(dispatch, getState).reviewProblem(currentProblem.courseId, currentProblem.id, score);
          break;
        }
      }
    }
  };

// [claude comment] a test drive's answer, while signed out, puts the flashcard on its FAILED pile or takes it off - as a review's answer does with the review's pile - and is kept for signing up
const trackTestDrivePile = (problem, score, getState) => {
  if (getState().global.Authentication.currentUser) return;
  testDriveProgress.recordAnswer(problem.courseId, problem.id, score);
  if (score < 5) {
    testDriveProgress.addFailed(problem.courseId, problem.id);
  } else {
    testDriveProgress.removeFailed(problem.courseId, problem.id);
  }
};

const enterPressedInFailedMode = (ifTrackingFailedPile = false, ifTrackingTestDrivePile = false) =>
  (dispatch, getState) => {
    const state = getState().pages.Page_courses_id_review;
    switch (state.statusOfSolving.status) {
      case 'solving':
        dispatch({ type: 'SET_STATUS_TO_SEEING_ANSWER' });
        break;
      case 'seeingAnswer': {
        const currentProblem = selectors.deriveCurrentProblem(state);
        const score = selectors.deriveScore(state, getState().global.Settings.clozeDeletionMode);
        const currentIndex = state.statusOfSolving.index;

        dispatch({
          type: 'DELETE_FROM_FAILED_PROBLEMS',
          payload: currentIndex
        });

        // readd if it was bad again
        if (score < 5) {
          dispatch({
            type: 'ADD_TO_FAILED_PROBLEMS',
            payload: currentIndex
          });
        }

        if (ifTrackingTestDrivePile) trackTestDrivePile(currentProblem, score, getState);
        // [claude comment] the red FAILED pile follows this drill too, so getting a flashcard right by heart is what takes it off the pile - a test drive is the one review that leaves the pile alone
        if (ifTrackingFailedPile) {
          const FailedFlashcardsActions = FailedFlashcardsDuck.getActions(dispatch, getState);
          if (score < 5) {
            FailedFlashcardsActions.addProblem(currentProblem.courseId, currentProblem.id);
          } else {
            FailedFlashcardsActions.removeProblem(currentProblem.courseId, currentProblem.id);
          }
        }

        const ifNextReReviewProblem = state.indexesOfFailedProblems[0];
        if (ifNextReReviewProblem) {
          dispatch({
            type: 'SET_NEXT_REREVIEW_PROBLEM'
          });
        } else {
          dispatch({
            type: 'SET_NEXT_PROBLEM',
            payload: -1 // ??? unsure
          });
        }
        break;
      }
    }
  };

const enterPressedInPersistentReview = () => {
  // basically a mix between simulated review and real review
  // if score = 5 -> like simulated
  // if score < 5 -> like real review -> report to api
  return enterPressedInSimulatedReview(true);
};

// [claude comment] ifPresentation: /courses/:id/presentation, which keeps nothing
const enterPressedInSimulatedReview = (isPersistentReview = false, ifPresentation = false) =>
  (dispatch, getState) => {
    const state = getState().pages.Page_courses_id_review;
    if (state.ifReviewingFailedProblems) {
      enterPressedInFailedMode(isPersistentReview, !isPersistentReview && !ifPresentation)(dispatch, getState);
    } else {
      const currentProblem = selectors.deriveCurrentProblem(state);
      switch (state.statusOfSolving.status) {
        case 'solving':
          dispatch({ type: 'SET_STATUS_TO_SEEING_ANSWER' });
          break;
        case 'seeingAnswer': {
          const score = selectors.deriveScore(state, getState().global.Settings.clozeDeletionMode);
          const currentIndex = state.statusOfSolving.index;
          if (!isPersistentReview && !ifPresentation) trackTestDrivePile(currentProblem, score, getState);
          // readd if it was bad again
          if (score < 5) {
            dispatch({
              type: 'ADD_TO_FAILED_PROBLEMS',
              payload: currentIndex
            });
          }

          if (isPersistentReview && score < 5) {
            offlineApi.ProblemUserIsLearningApi.reviewProblem(
              false,
              {
                id: state.speGetPage.payload.courseUserIsLearning.id,
                problemId: currentProblem.id,
                performanceRating: score
              },
              { courseId: currentProblem.courseId }
            );
            MyDuck.getActions(dispatch, getState).reviewProblem(currentProblem.courseId, currentProblem.id, score);
            FailedFlashcardsDuck.getActions(dispatch, getState).addProblem(currentProblem.courseId, currentProblem.id);
          }

          dispatch({
            type: 'SET_NEXT_PROBLEM',
            payload: state.statusOfSolving.index + 1
          });
          break;
        }
      }
    }
  };

const getPage = (courseId, simulated, persistent, failed, presentation) =>
  (dispatch, getState) => {
    const setSpe = (spe) => dispatch({ type: 'SET_SPE_GET_PAGE', payload: spe });
    const options = { ifOnlyOffline: tempIds.isTempId(courseId) };

    if (simulated) {
      // [claude comment] simulated and failed: the test drive's FAILED pile (/courses/:id/test-drive/failed)
      // [claude comment] signed out, a test drive reviews the flashcards learned on its learn page that weren't answered yet - or carries on with the ones of the test drive in progress
      const ifLearnedOnly = !failed && !presentation && !getState().global.Authentication.currentUser;
      const onlyFailed = (payload) => {
        if (failed) {
          const ids = testDriveProgress.readFailed(courseId);
          return { ...payload, problems: payload.problems.filter((problem) => ids.includes(problem.id)) };
        } else if (ifLearnedOnly) {
          const learnedIds = testDriveProgress.readLearned(courseId);
          const answers = testDriveProgress.readAnswers(courseId);
          const saved = testDriveProgress.read(courseId);
          const ids = saved && !saved.ifFinished && saved.problemIds.every((id) => learnedIds.includes(id)) ?
            saved.problemIds :
            learnedIds.filter((id) => answers[id] === undefined);
          return { ...payload, problems: ids.map((id) => payload.problems.find((problem) => problem.id === id)).filter(Boolean) };
        } else {
          return payload;
        }
      };
      return withOfflineFallback(
        setSpe,
        (dispatchSpe) => api.get.PageApi.getReviewSimulatedPage((spe) => dispatchSpe(spe.status === 'success' ? { ...spe, payload: onlyFailed(spe.payload) } : spe), { courseId }),
        () => offlineFallbacks.getReviewSimulatedPage(courseId).then((payload) => (payload ? onlyFailed(payload) : payload)),
        options
      );
    } else if (persistent) {
      return withOfflineFallback(
        setSpe,
        (dispatchSpe) => api.get.PageApi.getReviewPersistentPage(dispatchSpe, { courseId }),
        () => offlineFallbacks.getReviewPersistentPage(courseId),
        options
      );
    } else if (failed) {
      // [claude comment] the pile lives in this browser, so its ids travel to the server rather than the other way round - POST because a query string can't carry an array
      const problemIds = FailedFlashcardsDuck.getProblemIds(getState().global.FailedFlashcards, courseId);

      return withOfflineFallback(
        setSpe,
        (dispatchSpe) => api.post.PageApi.getReviewFailedPage(dispatchSpe, { courseId, problemIds })
          .then((payload) => {
            // [claude comment] flashcards deleted or ignored since they were failed never come back from the server - drop them here, or the red count could never reach zero (not done offline, the download may just predate the flashcard)
            const returnedIds = payload.problems.map((problem) => problem.id);
            const FailedFlashcardsActions = FailedFlashcardsDuck.getActions(dispatch, getState);

            problemIds
              .filter((problemId) => !returnedIds.includes(problemId))
              .forEach((problemId) => FailedFlashcardsActions.removeProblem(courseId, problemId));
            return payload;
          }),
        () => offlineFallbacks.getReviewFailedPage(courseId, problemIds),
        options
      );
    } else {
      return withOfflineFallback(
        setSpe,
        (dispatchSpe) => api.get.PageApi.getReviewPage(dispatchSpe, { courseId }),
        () => offlineFallbacks.getReviewPage(courseId),
        options
      );
    }
  };

const updateCurrentProblem = (problem) =>
  ({ type: 'UPDATE_CURRENT_PROBLEM', payload: problem });

export default { enterPressed, enterPressedInSimulatedReview, enterPressedInPersistentReview, getPage, ignoreCurrentFlashcard, updateCurrentProblem };
