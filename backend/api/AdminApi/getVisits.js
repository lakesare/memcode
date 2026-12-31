import knex from '#~/db/knex.js';
import { mustBeAdmin } from '#~/services/auth.js';
import dataCentreIps from '#~/services/dataCentreIps.js';
import ipCountries from '#~/services/ipCountries.js';

const sourceOf = (view) => {
  if (view.utm_source) {
    return 'utm: ' + view.utm_source;
  } else if (!view.referrer) {
    return null;
  } else {
    return view.referrer.replace(/^[a-zA-Z]+:\/\//, '').split('/')[0].split(':')[0].replace(/^www\./, '');
  }
};

const pushDistinct = (array, value) => {
  if (value && !array.includes(value)) array.push(value);
};

// [claude comment] one row per person: browsers (visitor ids) that were signed in as the same user are one person, anonymous browsers that share an IP address are one person; everyone who was a user before these `days` days is left out
const getVisits = async (request, response) => {
  await mustBeAdmin(request.currentUser);
  const days = Math.min(Math.max(parseInt(request.body['days']) || 7, 1), 90);
  const site = request.body['site'] === 'meresei' ? 'meresei' : 'memcode';

  const views = (await knex.raw(`
    SELECT visitor_id, user_id, meresei_user_id, path, if_visit_start, referrer, utm_source, user_agent, ip_address, if_interacted, created_at FROM page_view
    WHERE created_at > now() - make_interval(days => :days::int) AND site = :site
      AND visitor_id NOT IN (
        SELECT DISTINCT page_view.visitor_id FROM page_view JOIN "user" ON "user".id = page_view.user_id
        WHERE "user".created_at <= now() - make_interval(days => :days::int)
      )
    ORDER BY created_at
    LIMIT 50000
  `, { days, site })).rows;

  const parentOf = {};
  const rootOf = (visitorId) => {
    if (!(visitorId in parentOf)) parentOf[visitorId] = visitorId;
    while (parentOf[visitorId] !== visitorId) {
      parentOf[visitorId] = parentOf[parentOf[visitorId]];
      visitorId = parentOf[visitorId];
    }
    return visitorId;
  };
  const unite = (a, b) => { parentOf[rootOf(a)] = rootOf(b); };

  const mereseiLogins = site === 'meresei' ? (await knex.raw(`
    SELECT user_id, visitor_id, created_at FROM meresei_login WHERE created_at > now() - make_interval(days => :days::int) ORDER BY created_at
  `, { days })).rows : [];

  const userOfVisitor = {};
  views.forEach((view) => { if (view.user_id) userOfVisitor[view.visitor_id] = view.user_id; });
  if (site === 'meresei') {
    mereseiLogins.forEach((login) => { if (login.visitor_id) userOfVisitor[login.visitor_id] = login.user_id; });
    views.forEach((view) => { if (view.meresei_user_id) userOfVisitor[view.visitor_id] = view.meresei_user_id; });
  }
  const visitorOfUser = {};
  const visitorOfIp = {};
  views.forEach((view) => {
    const userId = userOfVisitor[view.visitor_id];
    if (userId) {
      if (visitorOfUser[userId]) unite(view.visitor_id, visitorOfUser[userId]);
      visitorOfUser[userId] = view.visitor_id;
    } else if (view.ip_address) {
      if (visitorOfIp[view.ip_address]) unite(view.visitor_id, visitorOfIp[view.ip_address]);
      visitorOfIp[view.ip_address] = view.visitor_id;
    }
  });

  const personOfRoot = {};
  const persons = [];
  views.forEach((view) => {
    const root = rootOf(view.visitor_id);
    if (!personOfRoot[root]) {
      personOfRoot[root] = {
        visitorIds:     [],
        userIds:        [],
        mereseiUserIds: [],
        ipAddresses:    [],
        userAgents:     [],
        referrers:      [],
        sources:        [],
        startedAt:      view.created_at,
        endedAt:        view.created_at,
        ifInteracted:   null,
        pages:          [],
        actions:        []
      };
      persons.push(personOfRoot[root]);
    }
    const person = personOfRoot[root];
    pushDistinct(person.visitorIds, view.visitor_id);
    pushDistinct(person.userIds, view.user_id);
    if (site === 'meresei') pushDistinct(person.mereseiUserIds, userOfVisitor[view.visitor_id]);
    pushDistinct(person.ipAddresses, view.ip_address);
    pushDistinct(person.userAgents, view.user_agent);
    if (view.if_visit_start) {
      pushDistinct(person.referrers, view.referrer);
      pushDistinct(person.sources, sourceOf(view));
    }
    person.endedAt = view.created_at;
    if (view.if_interacted !== null) person.ifInteracted = person.ifInteracted === true || view.if_interacted;
    person.pages.push({ path: view.path, at: view.created_at });
  });

  const userIds = [...new Set(persons.flatMap((person) => person.userIds))];
  const users = userIds.length === 0 ? [] : await knex('user').whereIn('id', userIds).select('id', 'username', 'avatarUrl', 'createdAt', 'oauthProvider');

  const actions = userIds.length === 0 ? [] : (await knex.raw(`
    SELECT id AS user_id, 'signed up' AS kind, NULL AS course_id, 1 AS n, created_at AS at FROM "user" WHERE id = ANY(:userIds)
    UNION ALL
    SELECT user_id, 'started learning', course_id, 1, started_learning_at FROM course_user_is_learning WHERE user_id = ANY(:userIds) AND started_learning_at > now() - make_interval(days => :days::int + 1)
    UNION ALL
    SELECT user_id, CASE WHEN duplicated_from_course_id IS NULL THEN 'created a course' ELSE 'copied a course' END, id, 1, created_at FROM course WHERE user_id = ANY(:userIds) AND created_at > now() - make_interval(days => :days::int + 1)
    UNION ALL
    SELECT course.user_id, 'made flashcards', course.id, count(*), min(problem.created_at) FROM problem JOIN course ON course.id = problem.course_id
    WHERE course.user_id = ANY(:userIds) AND problem.created_at > now() - make_interval(days => :days::int + 1)
    GROUP BY course.user_id, course.id, date_trunc('hour', problem.created_at)
    UNION ALL
    SELECT cuil.user_id, 'learned', cuil.course_id, count(*), min(puil.created_at) FROM problem_user_is_learning puil JOIN course_user_is_learning cuil ON cuil.id = puil.course_user_is_learning_id
    WHERE cuil.user_id = ANY(:userIds) AND NOT puil.if_ignored AND puil.created_at > now() - make_interval(days => :days::int + 1)
    GROUP BY cuil.user_id, cuil.course_id, date_trunc('hour', puil.created_at)
    UNION ALL
    SELECT user_id, 'reviewed', NULL, count(*), min(reviewed_at) FROM stats_problem_review
    WHERE user_id = ANY(:userIds) AND reviewed_at > now() - make_interval(days => :days::int + 1)
    GROUP BY user_id, date_trunc('hour', reviewed_at)
    ORDER BY at
  `, { userIds, days })).rows;

  const mereseiUserIds = [...new Set(persons.flatMap((person) => person.mereseiUserIds))];
  const mereseiUsers = mereseiUserIds.length === 0 ? [] : await knex('mereseiUser').whereIn('id', mereseiUserIds).select('id', 'email', 'createdAt');
  const mereseiActions = mereseiUserIds.length === 0 ? [] : (await knex.raw(`
    SELECT id AS user_id, 'signed up' AS kind, 1 AS n, created_at AS at FROM meresei_user
    WHERE id = ANY(:mereseiUserIds) AND created_at > now() - make_interval(days => :days::int)
    UNION ALL
    SELECT user_id, 'logged in', 1, created_at FROM meresei_login
    WHERE user_id = ANY(:mereseiUserIds) AND created_at > now() - make_interval(days => :days::int)
    UNION ALL
    SELECT user_id, 'wrote down wake-ups', count(*), min(created_at) FROM meresei_wake_up
    WHERE user_id = ANY(:mereseiUserIds) AND created_at > now() - make_interval(days => :days::int)
    GROUP BY user_id, date_trunc('hour', created_at)
    UNION ALL
    SELECT user_id, 'copied a calendar link', 1, created_at FROM meresei_shared_calendar
    WHERE user_id = ANY(:mereseiUserIds) AND created_at > now() - make_interval(days => :days::int)
    UNION ALL
    SELECT user_id, 'last changed the settings', 1, updated_at FROM meresei_settings
    WHERE user_id = ANY(:mereseiUserIds) AND updated_at > now() - make_interval(days => :days::int)
  `, { mereseiUserIds, days })).rows;
  mereseiActions.forEach((action) => {
    const person = persons.find((p) => p.mereseiUserIds.includes(action.user_id));
    if (person) person.actions.push({ kind: action.kind, courseId: null, n: parseInt(action.n), at: action.at });
  });

  const personOfUser = {};
  const personOfVisitor = {};
  persons.forEach((person) => {
    person.userIds.forEach((userId) => { personOfUser[userId] = person; });
    person.visitorIds.forEach((visitorId) => { personOfVisitor[visitorId] = person; });
  });

  actions.forEach((action) => {
    const person = personOfUser[action.user_id];
    if (person) person.actions.push({ kind: action.kind, courseId: action.course_id, n: parseInt(action.n), at: action.at });
  });

  const visitorIds = Object.keys(personOfVisitor);
  const testDrives = visitorIds.length === 0 ? [] : await knex('simulatedReview').whereIn('visitorId', visitorIds).where('startedAt', '>', knex.raw('now() - make_interval(days => ?::int + 1)', [days])).orderBy('startedAt');
  testDrives.forEach((testDrive) => {
    personOfVisitor[testDrive.visitorId].actions.push({ kind: 'test drive', courseId: testDrive.courseId, n: testDrive.nAnswered, of: testDrive.nOfFlashcards, ifFinished: testDrive.ifFinished, at: testDrive.startedAt });
  });
  const learnings = visitorIds.length === 0 ? [] : await knex('testDriveLearning').whereIn('visitorId', visitorIds).where('startedAt', '>', knex.raw('now() - make_interval(days => ?::int + 1)', [days]));
  learnings.forEach((learning) => {
    personOfVisitor[learning.visitorId].actions.push({ kind: 'test drive learning', courseId: learning.courseId, n: learning.nLearned, at: learning.startedAt });
  });
  const events = visitorIds.length === 0 ? [] : await knex('event').whereIn('visitorId', visitorIds).where('createdAt', '>', knex.raw('now() - make_interval(days => ?::int + 1)', [days]));
  events.forEach((event) => {
    personOfVisitor[event.visitorId].actions.push({ kind: event.kind, courseId: event.data.courseId ? event.data.courseId : null, data: event.data, at: event.createdAt });
  });
  persons.forEach((person) => person.actions.sort((a, b) => new Date(a.at) - new Date(b.at)));

  const courseIds = new Set([...actions.map((action) => action.course_id), ...testDrives.map((testDrive) => testDrive.courseId), ...learnings.map((learning) => learning.courseId), ...events.map((event) => event.data.courseId)].filter(Boolean));
  persons.forEach((person) => person.pages.forEach((page) => {
    const match = page.path.match(/^\/courses\/(\d+)/);
    if (match) courseIds.add(parseInt(match[1]));
  }));
  const courses = courseIds.size === 0 ? [] : await knex('course').whereIn('id', [...courseIds]).select('id', 'title');
  const folderIds = new Set();
  persons.forEach((person) => person.pages.forEach((page) => {
    const match = page.path.match(/^\/users\/\d+\/folders\/(\d+)/);
    if (match) folderIds.add(parseInt(match[1]));
  }));
  events.forEach((event) => { if (event.data.folderId) folderIds.add(event.data.folderId); });
  const folders = folderIds.size === 0 ? [] : await knex('courseFolder').whereIn('id', [...folderIds]).select('id', 'name');

  const ifDataCentreIp = await dataCentreIps.checker();
  const countryOf = await ipCountries.lookup();
  persons.forEach((person) => {
    person.ipAddresses = person.ipAddresses.map((ipAddress) => ({ ipAddress, country: countryOf(ipAddress), ifDataCentre: ifDataCentreIp(ipAddress) }));
    person.ifDataCentreIp = person.ipAddresses.length > 0 && person.ipAddresses.every((ip) => ip.ifDataCentre === true);
    person.countries = [...new Set(person.ipAddresses.map((ip) => ip.country).filter(Boolean))];
  });

  persons.sort((a, b) => new Date(b.endedAt) - new Date(a.endedAt));
  const seenUntilColumn = site === 'meresei' ? 'mereseiVisitsSeenUntil' : 'visitsSeenUntil';
  const admin = await knex('user').where({ id: request.currentUser.id }).select(seenUntilColumn).first();
  response.success({ days, persons, users, mereseiUsers, courses, folders, seenUntil: admin[seenUntilColumn] });
};

export default getVisits;
