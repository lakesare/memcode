// [claude comment] memcode's own analytics (AnalyticsApi): page views, whether the visitor interacted, and test drives - not sent from a browser that opened any page with ?no-tracking
const readOrMake = (storage, key, make) => {
  try {
    const existing = storage.getItem(key);
    if (existing) return existing;
    const made = make();
    storage.setItem(key, made);
    return made;
  } catch {
    return make();
  }
};

const ifNotTracked = () => {
  try {
    if (new URLSearchParams(window.location.search).has('no-tracking')) localStorage.setItem('analyticsNoTracking', 'yes');
    return localStorage.getItem('analyticsNoTracking') === 'yes';
  } catch {
    return false;
  }
};

const visitorId = () => readOrMake(localStorage, 'analyticsVisitorId', () => crypto.randomUUID());

const post = (method, body) => {
  const jwt = localStorage.getItem('jwt');
  return fetch(`/api/AnalyticsApi.${method}`, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
    body: JSON.stringify(body)
  });
};

// ___page views
const interactionEvents = ['scroll', 'mousemove', 'touchstart', 'keydown'];
let disarmInteraction = () => {};

const armInteraction = (pageViewIdPromise) => {
  disarmInteraction();
  const onInteraction = () => {
    disarmInteraction();
    pageViewIdPromise.then((pageViewId) => {
      if (pageViewId) post('trackInteraction', { visitorId: visitorId(), pageViewId }).catch(() => {});
    });
  };
  interactionEvents.forEach((name) => window.addEventListener(name, onInteraction, { passive: true, capture: true }));
  disarmInteraction = () => interactionEvents.forEach((name) => window.removeEventListener(name, onInteraction, { capture: true }));
};

// [claude comment] a visit starts with the first page of a browser tab, and only then is the referrer sent
const pageView = (path) => {
  if (ifNotTracked()) return;
  const ifVisitStart = readOrMake(sessionStorage, 'analyticsVisitStarted', () => 'new') === 'new';
  if (ifVisitStart) {
    try { sessionStorage.setItem('analyticsVisitStarted', 'yes'); } catch { /* the next page then counts as a visit start too */ }
  }
  const referrer = document.referrer && new URL(document.referrer).host !== window.location.host ? document.referrer : null;
  const pageViewIdPromise = post('trackPageView', {
    visitorId: visitorId(), path, ifVisitStart, referrer,
    utmSource: new URLSearchParams(window.location.search).get('utm_source'),
    ifTracksInteraction: true
  })
    .then((response) => response.json())
    .then(({ pageViewId }) => pageViewId)
    .catch(() => null);
  armInteraction(pageViewIdPromise);
};

// ___test drives
let testDrive = null;

const sendTestDrive = () => {
  if (ifNotTracked()) return;
  const nAnswered = testDrive.ifFinished ? testDrive.nOfFlashcards : testDrive.answeredIds.size;
  testDrive.nSent = nAnswered;
  testDrive.ifFinishedSent = testDrive.ifFinished;
  post('trackSimulatedReview', {
    sessionId: testDrive.sessionId, visitorId: visitorId(), courseId: testDrive.courseId,
    nOfFlashcards: testDrive.nOfFlashcards, nAnswered, ifFinished: testDrive.ifFinished
  }).catch(() => {});
};

const testDriveFlush = () => {
  if (testDrive && (testDrive.answeredIds.size > testDrive.nSent || testDrive.ifFinished !== testDrive.ifFinishedSent)) sendTestDrive();
};

// [claude comment] carriedOn is testDriveSnapshot() of a test drive continued after a refresh
const testDriveStarted = (courseId, nOfFlashcards, carriedOn = null) => {
  testDriveFlush();
  const answeredIds = carriedOn && carriedOn.answeredIds ? carriedOn.answeredIds : [];
  testDrive = {
    sessionId: carriedOn ? carriedOn.sessionId : crypto.randomUUID(),
    courseId, nOfFlashcards, answeredIds: new Set(answeredIds), ifFinished: false, nSent: answeredIds.length, ifFinishedSent: false
  };
};

const testDriveSnapshot = () =>
  testDrive ? { sessionId: testDrive.sessionId, answeredIds: [...testDrive.answeredIds] } : null;

// [claude comment] sent with the first flashcard and then every 5, so a test drive left in the middle still counts
const testDriveAnswered = (problemId) => {
  if (!testDrive || testDrive.answeredIds.has(problemId)) return;
  testDrive.answeredIds.add(problemId);
  const n = testDrive.answeredIds.size;
  if (n === 1 || n - testDrive.nSent >= 5) sendTestDrive();
};

const testDriveFinished = () => {
  if (!testDrive || testDrive.ifFinished) return;
  testDrive.ifFinished = true;
  sendTestDrive();
};

const testDriveLearned = (courseId, nLearned) => {
  if (!ifNotTracked()) post('trackTestDriveLearning', { visitorId: visitorId(), courseId, nLearned }).catch(() => {});
};

// ___events
const event = (kind, data = {}) => {
  if (!ifNotTracked()) post('trackEvent', { visitorId: visitorId(), kind, data }).catch(() => {});
};

window.addEventListener('pagehide', testDriveFlush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') testDriveFlush(); });

export default { pageView, event, testDriveLearned, testDriveStarted, testDriveAnswered, testDriveFinished, testDriveFlush, testDriveSnapshot };
