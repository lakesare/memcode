import { readVisitorId, ifNotTracked } from './trackPageView';

// [claude comment] the test drive (/courses/:id/test-drive) going on: { sessionId, courseId, nOfFlashcards, answeredIndexes, ifFinished, nSent, ifFinishedSent }
let session = null;

const send = () => {
  if (ifNotTracked()) return;
  const nAnswered = session.answeredIndexes.size;
  session.nSent = nAnswered;
  session.ifFinishedSent = session.ifFinished;
  const jwt = localStorage.getItem('jwt');
  fetch('/api/AnalyticsApi.trackSimulatedReview', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
    body: JSON.stringify({
      sessionId: session.sessionId, visitorId: readVisitorId(), courseId: session.courseId,
      nOfFlashcards: session.nOfFlashcards, nAnswered, ifFinished: session.ifFinished
    })
  }).catch(() => {});
};

// [claude comment] what wasn't sent yet - when the page is left or hidden, or another test drive starts
const flush = () => {
  if (session && (session.answeredIndexes.size > session.nSent || session.ifFinished !== session.ifFinishedSent)) send();
};

// [claude comment] carried on is { sessionId, answeredIndexes } of a test drive continued after a refresh (snapshot())
const start = (courseId, nOfFlashcards, carriedOn = null) => {
  flush();
  session = carriedOn ?
    { sessionId: carriedOn.sessionId, courseId, nOfFlashcards, answeredIndexes: new Set(carriedOn.answeredIndexes), ifFinished: false, nSent: carriedOn.answeredIndexes.length, ifFinishedSent: false } :
    { sessionId: crypto.randomUUID(), courseId, nOfFlashcards, answeredIndexes: new Set(), ifFinished: false, nSent: 0, ifFinishedSent: false };
};

const snapshot = () =>
  session ? { sessionId: session.sessionId, answeredIndexes: [...session.answeredIndexes] } : null;

// [claude comment] sent with the first flashcard and then every 5, so a test drive left in the middle still counts
const answered = (index) => {
  if (!session || session.answeredIndexes.has(index)) return;
  session.answeredIndexes.add(index);
  const n = session.answeredIndexes.size;
  if (n === 1 || n - session.nSent >= 5) send();
};

const finished = () => {
  if (!session || session.ifFinished) return;
  for (let i = 0; i < session.nOfFlashcards; i++) session.answeredIndexes.add(i);
  session.ifFinished = true;
  send();
};

window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });

export default { start, answered, finished, flush, snapshot };
