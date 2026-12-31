import session from './session';

const readOrMake = (storage: Storage, key: string, make: () => string): string => {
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

const post = (method: string, body: object) => {
  const currentSession = session.read();
  return fetch(`/api/AnalyticsApi.${method}`, {
    method: 'POST',
    keepalive: true,
    headers: {
      'Content-Type': 'application/json',
      ...(currentSession ? { Authorization: `Bearer ${currentSession.token}` } : {})
    },
    body: JSON.stringify(body)
  });
};

const ifNotTracked = (): boolean => {
  try {
    if (new URLSearchParams(window.location.search).has('no-tracking') && localStorage.getItem('analyticsNoTracking') !== 'yes') {
      localStorage.setItem('analyticsNoTracking', 'yes');
      const existingVisitorId = localStorage.getItem('analyticsVisitorId');
      if (existingVisitorId) post('forgetPageViews', { visitorId: existingVisitorId }).catch(() => {});
    }
    return localStorage.getItem('analyticsNoTracking') === 'yes';
  } catch {
    return false;
  }
};

const visitorId = () => readOrMake(localStorage, 'analyticsVisitorId', () => crypto.randomUUID());

const interactionEvents = ['scroll', 'mousemove', 'touchstart', 'keydown'];
let disarmInteraction = () => {};

const armInteraction = (pageViewIdPromise: Promise<number | null>) => {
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

const pageView = (path: string) => {
  if (ifNotTracked()) return;
  const ifVisitStart = readOrMake(sessionStorage, 'analyticsVisitStarted', () => 'new') === 'new';
  if (ifVisitStart) {
    try { sessionStorage.setItem('analyticsVisitStarted', 'yes'); } catch {}
  }
  const referrer = document.referrer && new URL(document.referrer).host !== window.location.host ? document.referrer : null;
  const pageViewIdPromise = post('trackPageView', {
    visitorId: visitorId(), path, ifVisitStart, referrer,
    utmSource: new URLSearchParams(window.location.search).get('utm_source'),
    ifTracksInteraction: true,
    site: 'meresei'
  })
    .then((response) => response.json())
    .then(({ pageViewId }) => pageViewId as number | null)
    .catch(() => null);
  armInteraction(pageViewIdPromise);
};

const visitorIdIfTracked = () => ifNotTracked() ? null : visitorId();

export default { pageView, visitorIdIfTracked };
