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

// [claude comment] the visitor's random id stays in localStorage; a visit starts with the first page of a browser tab (sessionStorage), and only then is the referrer sent
// [claude comment] a browser that opened any page with ?no-tracking (the links on /admin/analytics, opened in a private window to look) isn't tracked from then on
const ifNotTracked = () => {
  try {
    if (new URLSearchParams(window.location.search).has('no-tracking')) localStorage.setItem('analyticsNoTracking', 'yes');
    return localStorage.getItem('analyticsNoTracking') === 'yes';
  } catch {
    return false;
  }
};

const readVisitorId = () => readOrMake(localStorage, 'analyticsVisitorId', () => crypto.randomUUID());

const trackPageView = (path) => {
  if (ifNotTracked()) return;
  const visitorId = readVisitorId();
  const ifVisitStart = readOrMake(sessionStorage, 'analyticsVisitStarted', () => 'new') === 'new';
  if (ifVisitStart) {
    try { sessionStorage.setItem('analyticsVisitStarted', 'yes'); } catch { /* the next page then counts as a visit start too */ }
  }
  const referrer = document.referrer && new URL(document.referrer).host !== window.location.host ? document.referrer : null;
  const jwt = localStorage.getItem('jwt');
  fetch('/api/AnalyticsApi.trackPageView', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
    body: JSON.stringify({
      visitorId, path, ifVisitStart, referrer,
      utmSource: new URLSearchParams(window.location.search).get('utm_source')
    })
  }).catch(() => {});
};

export { readVisitorId, ifNotTracked };
export default trackPageView;
