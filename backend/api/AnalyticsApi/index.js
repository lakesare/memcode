import knex from '#~/db/knex.js';
import mereseiToken from '../../../meresei/backend/services/token.js';

const ifBot = (userAgent) =>
  !userAgent || /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit/i.test(userAgent);

const textOrNull = (value, maxLength) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, maxLength) : null;

// [claude comment] Heroku's router appends the address it was connected from as the last entry of x-forwarded-for, so earlier entries can be faked by the client and the last one can't
const ipAddressOf = (request) => {
  const forwardedFor = request.headers['x-forwarded-for'];
  return forwardedFor ? forwardedFor.split(',').pop().trim() : request.socket.remoteAddress;
};

const mereseiUserIdOf = async (request) => {
  const payload = mereseiToken.verify((request.headers['authorization'] || '').split('Bearer ')[1]);
  const user = payload ? await knex('mereseiUser').where({ id: payload.id }).first('id') : null;
  return user ? user.id : null;
};

// body: { visitorId, path, ifVisitStart, referrer, utmSource, site }
const trackPageView = async (request, response) => {
  const visitorId = textOrNull(request.body['visitorId'], 64);
  const path = textOrNull(request.body['path'], 500);
  if (!visitorId || !path || ifBot(request.headers['user-agent'])) return response.success({});
  const ifVisitStart = request.body['ifVisitStart'] === true;
  const site = request.body['site'] === 'meresei' ? 'meresei' : 'memcode';
  const [pageView] = await knex('pageView').insert({
    visitorId,
    path,
    site,
    mereseiUserId: site === 'meresei' ? await mereseiUserIdOf(request) : null,
    userId: request.currentUser ? request.currentUser.id : null,
    ifVisitStart,
    referrer: ifVisitStart ? textOrNull(request.body['referrer'], 500) : null,
    utmSource: ifVisitStart ? textOrNull(request.body['utmSource'], 100) : null,
    userAgent: textOrNull(request.headers['user-agent'], 500),
    ipAddress: textOrNull(ipAddressOf(request), 64),
    // [claude comment] null (unknown) from a browser still running a cached version of the app that doesn't report interaction
    ifInteracted: request.body['ifTracksInteraction'] === true ? false : null
  }).returning('id');
  response.success({ pageViewId: pageView.id });
};

// body: { visitorId, pageViewId } - sent on the first scroll, mouse move, touch or key press after a page view
const trackInteraction = async (request, response) => {
  const visitorId = textOrNull(request.body['visitorId'], 64);
  const pageViewId = parseInt(request.body['pageViewId']);
  if (!visitorId || !Number.isSafeInteger(pageViewId)) return response.success({});
  await knex('pageView').where({ id: pageViewId, visitorId }).update({ ifInteracted: true });
  response.success({});
};

const forgetPageViews = async (request, response) => {
  const visitorId = textOrNull(request.body['visitorId'], 64);
  if (visitorId) await knex('pageView').where({ visitorId, site: 'meresei' }).del();
  response.success({});
};

const countOrNull = (value) => {
  const n = parseInt(value);
  return Number.isInteger(n) && n >= 0 && n < 100000 ? n : null;
};

// body: { sessionId, visitorId, courseId, nOfFlashcards, nAnswered, ifFinished } - sent a few times during one test drive, each time with the progress so far
const trackSimulatedReview = async (request, response) => {
  const sessionId = textOrNull(request.body['sessionId'], 64);
  const visitorId = textOrNull(request.body['visitorId'], 64);
  const courseId = countOrNull(request.body['courseId']);
  const nOfFlashcards = countOrNull(request.body['nOfFlashcards']);
  const nAnswered = countOrNull(request.body['nAnswered']);
  if (!sessionId || !visitorId || !courseId || nOfFlashcards === null || nAnswered === null || ifBot(request.headers['user-agent'])) return response.success({});
  if (!await knex('course').where({ id: courseId }).first('id')) return response.success({});
  const ifFinished = request.body['ifFinished'] === true;
  await knex.raw(`
    INSERT INTO simulated_review (session_id, visitor_id, user_id, course_id, n_of_flashcards, n_answered, if_finished)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (session_id) DO UPDATE SET
      n_answered = GREATEST(simulated_review.n_answered, EXCLUDED.n_answered),
      if_finished = simulated_review.if_finished OR EXCLUDED.if_finished,
      user_id = COALESCE(EXCLUDED.user_id, simulated_review.user_id),
      updated_at = now()
  `, [sessionId, visitorId, request.currentUser ? request.currentUser.id : null, courseId, nOfFlashcards, Math.min(nAnswered, nOfFlashcards), ifFinished]);
  response.success({});
};

// body: { visitorId, courseId, nLearned } - sent on every click on the test drive learn page, with how many flashcards are learned now
const trackTestDriveLearning = async (request, response) => {
  const visitorId = textOrNull(request.body['visitorId'], 64);
  const courseId = countOrNull(request.body['courseId']);
  const nLearned = countOrNull(request.body['nLearned']);
  if (!visitorId || !courseId || nLearned === null || ifBot(request.headers['user-agent'])) return response.success({});
  if (!await knex('course').where({ id: courseId }).first('id')) return response.success({});
  await knex.raw(`
    INSERT INTO test_drive_learning (visitor_id, course_id, n_learned) VALUES (?, ?, ?)
    ON CONFLICT (visitor_id, course_id) DO UPDATE SET n_learned = EXCLUDED.n_learned, updated_at = now()
  `, [visitorId, courseId, nLearned]);
  response.success({});
};

const eventKinds = ['searched', 'changed setting', 'opened notifications', 'copied folder link', 'made folder public', 'imported anki deck'];

// body: { visitorId, kind, data }
const trackEvent = async (request, response) => {
  const visitorId = textOrNull(request.body['visitorId'], 64);
  const kind = request.body['kind'];
  const data = request.body['data'] && typeof request.body['data'] === 'object' ? request.body['data'] : {};
  if (!visitorId || !eventKinds.includes(kind) || JSON.stringify(data).length > 1000 || ifBot(request.headers['user-agent'])) return response.success({});
  await knex('event').insert({ visitorId, userId: request.currentUser ? request.currentUser.id : null, kind, data });
  response.success({});
};

export default { trackPageView, trackInteraction, forgetPageViews, trackSimulatedReview, trackTestDriveLearning, trackEvent };
