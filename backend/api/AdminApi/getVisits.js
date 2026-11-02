import knex from '#~/db/knex.js';
import { mustBeAdmin } from '#~/services/auth.js';
import dataCentreIps from '#~/services/dataCentreIps.js';
import ipCountries from '#~/services/ipCountries.js';

const minutes30 = 30 * 60 * 1000;

const sourceOf = (view) => {
  if (view.utm_source) {
    return 'utm: ' + view.utm_source;
  } else if (!view.referrer) {
    return null;
  } else {
    return view.referrer.replace(/^[a-zA-Z]+:\/\//, '').split('/')[0].split(':')[0].replace(/^www\./, '');
  }
};

// [claude comment] visits in the last `days` days by people who weren't users before these days (a visit is a visitor's page views until 30 minutes of nothing), newest first, with what they did after signing up
const getVisits = async (request, response) => {
  await mustBeAdmin(request.currentUser);
  const days = Math.min(Math.max(parseInt(request.body['days']) || 7, 1), 90);

  const views = (await knex.raw(`
    SELECT visitor_id, user_id, path, if_visit_start, referrer, utm_source, user_agent, ip_address, if_interacted, created_at FROM page_view
    WHERE created_at > now() - make_interval(days => :days::int)
      AND visitor_id NOT IN (
        SELECT DISTINCT page_view.visitor_id FROM page_view JOIN "user" ON "user".id = page_view.user_id
        WHERE "user".created_at <= now() - make_interval(days => :days::int)
      )
    ORDER BY visitor_id, created_at
    LIMIT 50000
  `, { days })).rows;

  const visits = [];
  views.forEach((view) => {
    const last = visits[visits.length - 1];
    const ifSameVisit = last && last.visitorId === view.visitor_id && !view.if_visit_start &&
      new Date(view.created_at) - new Date(last.endedAt) < minutes30;
    if (ifSameVisit) {
      last.pages.push({ path: view.path, at: view.created_at });
      last.endedAt = view.created_at;
      if (view.user_id && !last.userIds.includes(view.user_id)) last.userIds.push(view.user_id);
      if (!last.userAgent) last.userAgent = view.user_agent;
      if (!last.ipAddress) last.ipAddress = view.ip_address;
      if (view.if_interacted !== null) last.ifInteracted = last.ifInteracted === true || view.if_interacted;
    } else {
      visits.push({
        visitorId: view.visitor_id,
        startedAt: view.created_at,
        endedAt:   view.created_at,
        source:    sourceOf(view),
        referrer:  view.referrer,
        userAgent: view.user_agent,
        ipAddress: view.ip_address,
        ifInteracted: view.if_interacted,
        pages:     [{ path: view.path, at: view.created_at }],
        userIds:   view.user_id ? [view.user_id] : [],
        actions:   []
      });
    }
  });

  const userIds = [...new Set(visits.flatMap((visit) => visit.userIds))];
  const users = userIds.length === 0 ? [] : await knex('user').whereIn('id', userIds).select('id', 'username', 'avatarUrl', 'createdAt', 'oauthProvider');

  const actions = userIds.length === 0 ? [] : (await knex.raw(`
    SELECT id AS user_id, 'signed up' AS kind, NULL AS course_id, 1 AS n, created_at AS at FROM "user" WHERE id = ANY(:userIds)
    UNION ALL
    SELECT user_id, 'started learning', course_id, 1, started_learning_at FROM course_user_is_learning WHERE user_id = ANY(:userIds) AND started_learning_at > now() - make_interval(days => :days::int + 1)
    UNION ALL
    SELECT user_id, 'created a course', id, 1, created_at FROM course WHERE user_id = ANY(:userIds) AND created_at > now() - make_interval(days => :days::int + 1)
    UNION ALL
    SELECT course.user_id, 'made flashcards', course.id, count(*), min(problem.created_at) FROM problem JOIN course ON course.id = problem.course_id
    WHERE course.user_id = ANY(:userIds) AND problem.created_at > now() - make_interval(days => :days::int + 1)
    GROUP BY course.user_id, course.id, date_trunc('hour', problem.created_at)
    UNION ALL
    SELECT user_id, 'reviewed', NULL, count(*), min(reviewed_at) FROM stats_problem_review
    WHERE user_id = ANY(:userIds) AND reviewed_at > now() - make_interval(days => :days::int + 1)
    GROUP BY user_id, date_trunc('hour', reviewed_at)
    ORDER BY at
  `, { userIds, days })).rows;

  actions.forEach((action) => {
    const at = new Date(action.at);
    const visit = visits.find((v) =>
      v.userIds.includes(action.user_id) &&
      new Date(v.startedAt) - minutes30 <= at && at <= new Date(v.endedAt).getTime() + minutes30
    );
    if (visit) visit.actions.push({ kind: action.kind, courseId: action.course_id, n: parseInt(action.n), at: action.at });
  });

  // [claude comment] test drives (simulated_review) go with the visit of the same visitor they happened in
  const visitorIds = [...new Set(visits.map((visit) => visit.visitorId))];
  const testDrives = visitorIds.length === 0 ? [] : await knex('simulatedReview').whereIn('visitorId', visitorIds).where('startedAt', '>', knex.raw('now() - make_interval(days => ?::int + 1)', [days])).orderBy('startedAt');
  testDrives.forEach((testDrive) => {
    const at = new Date(testDrive.startedAt);
    const visit = visits.find((v) =>
      v.visitorId === testDrive.visitorId &&
      new Date(v.startedAt).getTime() - minutes30 <= at && at <= new Date(v.endedAt).getTime() + minutes30
    );
    if (visit) visit.actions.push({ kind: 'test drive', courseId: testDrive.courseId, n: testDrive.nAnswered, of: testDrive.nOfFlashcards, ifFinished: testDrive.ifFinished, at: testDrive.startedAt });
  });
  const learnings = visitorIds.length === 0 ? [] : await knex('testDriveLearning').whereIn('visitorId', visitorIds).where('startedAt', '>', knex.raw('now() - make_interval(days => ?::int + 1)', [days]));
  learnings.forEach((learning) => {
    const at = new Date(learning.startedAt);
    const visit = visits.find((v) =>
      v.visitorId === learning.visitorId &&
      new Date(v.startedAt).getTime() - minutes30 <= at && at <= new Date(v.endedAt).getTime() + minutes30
    );
    if (visit) visit.actions.push({ kind: 'test drive learning', courseId: learning.courseId, n: learning.nLearned, at: learning.startedAt });
  });
  visits.forEach((visit) => visit.actions.sort((a, b) => new Date(a.at) - new Date(b.at)));

  const courseIds = new Set([...actions.map((action) => action.course_id), ...testDrives.map((testDrive) => testDrive.courseId), ...learnings.map((learning) => learning.courseId)].filter(Boolean));
  visits.forEach((visit) => visit.pages.forEach((page) => {
    const match = page.path.match(/^\/courses\/(\d+)/);
    if (match) courseIds.add(parseInt(match[1]));
  }));
  const courses = courseIds.size === 0 ? [] : await knex('course').whereIn('id', [...courseIds]).select('id', 'title');
  const folderIds = new Set();
  visits.forEach((visit) => visit.pages.forEach((page) => {
    const match = page.path.match(/^\/users\/\d+\/folders\/(\d+)/);
    if (match) folderIds.add(parseInt(match[1]));
  }));
  const folders = folderIds.size === 0 ? [] : await knex('courseFolder').whereIn('id', [...folderIds]).select('id', 'name');

  const ifDataCentreIp = await dataCentreIps.checker();
  const countryOf = ipCountries.lookup();
  visits.forEach((visit) => {
    visit.ifDataCentreIp = ifDataCentreIp(visit.ipAddress);
    visit.country = countryOf(visit.ipAddress);
  });

  visits.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
  response.success({ days, visits, users, courses, folders });
};

export default getVisits;
