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

// [claude comment] flashcards not yet seen: none once the test drive is finished (saved as { ifFinished: true }) or is repeating its failed flashcards at the end
const nLeftOf = (saved) =>
  saved.ifFinished || saved.ifReviewingFailedProblems ? 0 : saved.problemIds.length - saved.index;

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

// [claude comment] everything about the test drive of this course - Start over, and after its answers became the signed-up user's progress
const clearAll = (courseId) => {
  clear(courseId);
  clearFailed(courseId);
  clearAnswers(courseId);
};

export default { read, save, clear, nLeftOf, readFailed, addFailed, removeFailed, clearFailed, readAnswers, recordAnswer, clearAnswers, clearAll };
