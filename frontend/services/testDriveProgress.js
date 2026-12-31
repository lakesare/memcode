// [claude comment] a test drive (/courses/:id/test-drive) in progress, kept in this browser so a refresh carries on where it was - for 14 days
const maxAgeMs = 14 * 24 * 60 * 60 * 1000;
const keyOf = (courseId) => `testDrive.${courseId}`;

const read = (courseId) => {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(courseId)));
    return saved && Date.now() - saved.savedAt < maxAgeMs ? saved : null;
  } catch {
    return null;
  }
};

const save = (courseId, progress) => {
  try { localStorage.setItem(keyOf(courseId), JSON.stringify({ ...progress, savedAt: Date.now() })); } catch { /* [claude comment] a refresh then starts over */ }
};

const clear = (courseId) => {
  try { localStorage.removeItem(keyOf(courseId)); } catch { /* nothing to clear */ }
};

// [claude comment] the test drive's own FAILED pile, as the review's (FailedFlashcardsDuck): flashcards gotten wrong go on it, getting them right takes them off - kept apart from the progress so it outlasts a finished test drive
const failedKeyOf = (courseId) => `testDriveFailed.${courseId}`;

const readFailed = (courseId) => {
  try {
    const ids = JSON.parse(localStorage.getItem(failedKeyOf(courseId)));
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
};

const writeFailed = (courseId, ids) => {
  try { localStorage.setItem(failedKeyOf(courseId), JSON.stringify(ids)); } catch { /* [claude comment] the pile then lasts until the page is left */ }
};

const addFailed = (courseId, problemId) => {
  const ids = readFailed(courseId);
  if (!ids.includes(problemId)) writeFailed(courseId, [...ids, problemId]);
};

const removeFailed = (courseId, problemId) =>
  writeFailed(courseId, readFailed(courseId).filter((id) => id !== problemId));

const clearFailed = (courseId) => {
  try { localStorage.removeItem(failedKeyOf(courseId)); } catch { /* nothing to clear */ }
};

// [claude comment] the score each flashcard got the first time it was answered - what signing up turns into learning the course (CourseUserIsLearningApi.importTestDrive)
const answersKeyOf = (courseId) => `testDriveAnswers.${courseId}`;

const readAnswers = (courseId) => {
  try {
    const answers = JSON.parse(localStorage.getItem(answersKeyOf(courseId)));
    return answers && typeof answers === 'object' ? answers : {};
  } catch {
    return {};
  }
};

const recordAnswer = (courseId, problemId, score) => {
  const answers = readAnswers(courseId);
  if (answers[problemId] !== undefined) return;
  try { localStorage.setItem(answersKeyOf(courseId), JSON.stringify({ ...answers, [problemId]: score })); } catch { /* [claude comment] signing up then starts the course from the beginning */ }
};

const clearAnswers = (courseId) => {
  try { localStorage.removeItem(answersKeyOf(courseId)); } catch { /* nothing to clear */ }
};

// [claude comment] the flashcards learned on the test drive's learn page (/courses/:id/test-drive/learn), in the order they were learned - the test drive reviews these
const learnedKeyOf = (courseId) => `testDriveLearned.${courseId}`;

const readLearned = (courseId) => {
  try {
    const ids = JSON.parse(localStorage.getItem(learnedKeyOf(courseId)));
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
};

const writeLearned = (courseId, ids) => {
  try { localStorage.setItem(learnedKeyOf(courseId), JSON.stringify(ids)); } catch { /* [claude comment] the learned flashcards then last until the page is left */ }
};

const learn = (courseId, problemId) => {
  const ids = readLearned(courseId);
  if (!ids.includes(problemId)) writeLearned(courseId, [...ids, problemId]);
};

// [claude comment] the flashcard goes back to how it was before it was learned: its answer and its place on the FAILED pile are forgotten too
const unlearn = (courseId, problemId) => {
  writeLearned(courseId, readLearned(courseId).filter((id) => id !== problemId));
  removeFailed(courseId, problemId);
  const answers = readAnswers(courseId);
  if (answers[problemId] !== undefined) {
    delete answers[problemId];
    try { localStorage.setItem(answersKeyOf(courseId), JSON.stringify(answers)); } catch { /* [claude comment] signing up then still counts the answer */ }
  }
};

const clearLearned = (courseId) => {
  try { localStorage.removeItem(learnedKeyOf(courseId)); } catch { /* nothing to clear */ }
};

// [claude comment] the TEST DRIVE (n) count - learned flashcards not answered yet
const nToTestDrive = (courseId) => {
  const answers = readAnswers(courseId);
  return readLearned(courseId).filter((id) => answers[id] === undefined).length;
};

// [claude comment] for the buttons in the header of a signed-out course (CuilButtons)
const countsOf = (courseId) => ({
  nLearned:  readLearned(courseId).length,
  nLeft:     nToTestDrive(courseId),
  nFailed:   readFailed(courseId).length,
  nAnswered: Object.keys(readAnswers(courseId)).length
});

// [claude comment] set by signing up from "Save my progress" - only then does signing in turn the test drive into learning the course (Page_courses_id_review's importTestDrive)
const toKeepKey = 'testDriveToKeep';

const keep = (courseId) => {
  try { sessionStorage.setItem(toKeepKey, String(courseId)); } catch { /* [claude comment] the test drive then stays in this browser */ }
};

const ifToKeep = (courseId) => {
  try { return sessionStorage.getItem(toKeepKey) === String(courseId); } catch { return false; }
};

// [claude comment] everything about the test drive of this course - Start over, and after its answers became the signed-up user's progress
const clearAll = (courseId) => {
  clear(courseId);
  clearFailed(courseId);
  clearAnswers(courseId);
  clearLearned(courseId);
  try { if (ifToKeep(courseId)) sessionStorage.removeItem(toKeepKey); } catch { /* nothing to clear */ }
};

export default { read, save, clear, readFailed, addFailed, removeFailed, clearFailed, readAnswers, recordAnswer, clearAnswers, readLearned, learn, unlearn, clearLearned, nToTestDrive, countsOf, keep, ifToKeep, clearAll };
