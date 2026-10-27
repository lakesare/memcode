import knex from '#~/db/knex.js';

const ifBot = (userAgent) =>
  !userAgent || /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit/i.test(userAgent);

const textOrNull = (value, maxLength) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : null;

// body: { visitorId, path, ifVisitStart, referrer, utmSource }
const trackPageView = async (request, response) => {
  const visitorId = textOrNull(request.body['visitorId'], 64);
  const path = textOrNull(request.body['path'], 500);
  if (!visitorId || !path || ifBot(request.headers['user-agent'])) return response.success({});
  const ifVisitStart = request.body['ifVisitStart'] === true;
  await knex('pageView').insert({
    visitorId,
    path,
    userId: request.currentUser ? request.currentUser.id : null,
    ifVisitStart,
    referrer: ifVisitStart ? textOrNull(request.body['referrer'], 500) : null,
    utmSource: ifVisitStart ? textOrNull(request.body['utmSource'], 100) : null
  });
  response.success({});
};

export default { trackPageView };
