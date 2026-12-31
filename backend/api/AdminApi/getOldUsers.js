import knex from '#~/db/knex.js';
import { mustBeAdmin } from '#~/services/auth.js';

// [claude comment] users who signed up before these `days` days: the ones active in these days, and the ones active in the 30 days before but not since ("stopped")
const getOldUsers = async (request, response) => {
  await mustBeAdmin(request.currentUser);
  const days = Math.min(Math.max(parseInt(request.body['days']) || 7, 1), 90);

  const rows = (await knex.raw(`
    WITH bounds AS (SELECT now() - make_interval(days => :days::int) AS start),
    activity AS (
      SELECT user_id, reviewed_at AS at FROM stats_problem_review, bounds WHERE reviewed_at > bounds.start - interval '30 days'
      UNION ALL
      SELECT user_id, created_at FROM page_view, bounds WHERE user_id IS NOT NULL AND created_at > bounds.start - interval '30 days'
    ),
    seen AS (
      SELECT user_id,
        max(at) AS last_seen_at,
        count(DISTINCT at::date) FILTER (WHERE at > bounds.start) AS n_of_active_days,
        bool_or(at > bounds.start) AS if_active
      FROM activity, bounds GROUP BY user_id
    )
    SELECT "user".id, "user".username, "user".avatar_url, "user".created_at, seen.last_seen_at, seen.n_of_active_days, seen.if_active,
      (SELECT count(*) FROM stats_problem_review r WHERE r.user_id = "user".id AND r.reviewed_at > bounds.start) AS n_reviewed,
      (SELECT count(*) FROM problem_user_is_learning puil JOIN course_user_is_learning cuil ON cuil.id = puil.course_user_is_learning_id
        WHERE cuil.user_id = "user".id AND NOT puil.if_ignored AND puil.created_at > bounds.start) AS n_learned,
      (SELECT count(*) FROM problem JOIN course ON course.id = problem.course_id WHERE course.user_id = "user".id AND problem.created_at > bounds.start) AS n_made,
      (SELECT count(*) FROM course WHERE course.user_id = "user".id AND course.created_at > bounds.start) AS n_of_courses_created
    FROM seen JOIN "user" ON "user".id = seen.user_id, bounds
    WHERE "user".created_at <= bounds.start
    ORDER BY seen.last_seen_at DESC
  `, { days })).rows;

  const userIds = rows.map((row) => row.id);
  const events = userIds.length === 0 ? [] : await knex('event').whereIn('userId', userIds).where('createdAt', '>', knex.raw('now() - make_interval(days => ?::int)', [days])).orderBy('createdAt');

  const users = rows.map((row) => ({
    id:                row.id,
    username:          row.username,
    avatarUrl:         row.avatar_url,
    createdAt:         row.created_at,
    lastSeenAt:        row.last_seen_at,
    ifActive:          row.if_active,
    nOfActiveDays:     parseInt(row.n_of_active_days),
    nReviewed:         parseInt(row.n_reviewed),
    nLearned:          parseInt(row.n_learned),
    nMade:             parseInt(row.n_made),
    nOfCoursesCreated: parseInt(row.n_of_courses_created),
    events:            events.filter((event) => event.userId === row.id).map((event) => ({ kind: event.kind, courseId: event.data.courseId ? event.data.courseId : null, data: event.data, at: event.createdAt }))
  }));
  const courseIds = [...new Set(events.map((event) => event.data.courseId).filter(Boolean))];
  const folderIds = [...new Set(events.map((event) => event.data.folderId).filter(Boolean))];
  const courses = courseIds.length === 0 ? [] : await knex('course').whereIn('id', courseIds).select('id', 'title');
  const folders = folderIds.length === 0 ? [] : await knex('courseFolder').whereIn('id', folderIds).select('id', 'name');
  response.success({ days, users, courses, folders });
};

export default getOldUsers;
