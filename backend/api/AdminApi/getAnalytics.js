import knex from '#~/db/knex.js';
import { mustBeAdmin } from '#~/services/auth.js';
import dataCentreIps from '#~/services/dataCentreIps.js';

// [claude comment] the last `days` days of page_view (from AnalyticsApi.trackPageView), leaving out user 1's browsers; the funnel is read from the users, courses and reviews themselves
const getAnalytics = async (request, response) => {
  await mustBeAdmin(request.currentUser);
  const days = Math.min(Math.max(parseInt(request.body['days']) || 30, 1), 365);
  const site = request.body['site'] === 'meresei' ? 'meresei' : 'memcode';

  const account = site === 'meresei' ? { table: 'meresei_user', column: 'meresei_user_id' } : { table: '"user"', column: 'user_id' };

  const recentViews = `
    own_visitors AS (SELECT DISTINCT visitor_id FROM page_view WHERE user_id = 1),
    views AS (
      SELECT * FROM page_view
      WHERE created_at > now() - make_interval(days => :days::int) AND site = :site AND visitor_id NOT IN (SELECT visitor_id FROM own_visitors)
    ),
    visits AS (
      SELECT views.*,
        CASE
          WHEN utm_source IS NOT NULL THEN 'utm: ' || utm_source
          WHEN referrer IS NULL THEN 'direct'
          ELSE regexp_replace(split_part(split_part(regexp_replace(referrer, '^[a-zA-Z]+://', ''), '/', 1), ':', 1), '^www[.]', '')
        END AS source,
        EXISTS (
          SELECT 1 FROM page_view later JOIN ${account.table} account ON account.id = later.${account.column}
          WHERE later.visitor_id = views.visitor_id AND account.created_at >= views.created_at - interval '1 hour'
        ) AS if_signed_up_after
      FROM views WHERE if_visit_start
    )`;

  const perDay = (await knex.raw(`
    WITH ${recentViews}
    SELECT day::date AS day,
      (SELECT count(DISTINCT visitor_id) FROM views WHERE created_at::date = day::date)::int AS n_of_visitors,
      (SELECT count(*) FROM visits WHERE created_at::date = day::date)::int AS n_of_visits,
      (SELECT count(*) FROM views WHERE created_at::date = day::date)::int AS n_of_page_views,
      (SELECT count(*) FROM ${account.table} WHERE created_at::date = day::date)::int AS n_of_sign_ups
    FROM generate_series(now() - make_interval(days => :days::int - 1), now(), interval '1 day') AS day
    ORDER BY day DESC
  `, { days, site })).rows;

  const sources = (await knex.raw(`
    WITH ${recentViews}
    SELECT source, count(*)::int AS n_of_visits, count(DISTINCT visitor_id)::int AS n_of_visitors,
      count(DISTINCT visitor_id) FILTER (WHERE if_signed_up_after)::int AS n_signed_up
    FROM visits GROUP BY source ORDER BY n_of_visits DESC LIMIT 30
  `, { days, site })).rows;

  const referrers = (await knex.raw(`
    WITH ${recentViews}
    SELECT referrer, count(*)::int AS n_of_visits FROM visits
    WHERE referrer IS NOT NULL AND referrer !~* '^https{0,1}://(www[.]){0,1}(google|bing|duckduckgo|yandex|yahoo|baidu|ecosia)[.]'
    GROUP BY referrer ORDER BY n_of_visits DESC LIMIT 30
  `, { days, site })).rows;

  const landingPages = (await knex.raw(`
    WITH ${recentViews}
    SELECT path, count(*)::int AS n_of_visits FROM visits GROUP BY path ORDER BY n_of_visits DESC LIMIT 30
  `, { days, site })).rows;

  const funnel = site === 'meresei' ? (await knex.raw(`
    SELECT
      count(*)::int AS signed_up,
      count(*) FILTER (WHERE n_of_wake_ups >= 1)::int AS wrote_a_wake_up,
      count(*) FILTER (WHERE n_of_wake_ups >= 5)::int AS wrote_5_wake_ups,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM meresei_shared_calendar WHERE user_id = account.id))::int AS copied_a_link,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM page_view WHERE meresei_user_id = account.id AND created_at::date > account.created_at::date))::int AS came_back_on_a_later_day
    FROM (
      SELECT id, created_at, (SELECT count(*) FROM meresei_wake_up WHERE user_id = meresei_user.id) AS n_of_wake_ups
      FROM meresei_user WHERE created_at > now() - make_interval(days => :days::int)
    ) account
  `, { days })).rows[0] : (await knex.raw(`
    SELECT
      count(*)::int AS signed_up,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM problem_user_is_learning puil JOIN course_user_is_learning cuil ON cuil.id = puil.course_user_is_learning_id WHERE cuil.user_id = "user".id AND NOT puil.if_ignored))::int AS learned_a_flashcard,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM course WHERE course.user_id = "user".id))::int AS made_a_course,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM problem JOIN course ON course.id = problem.course_id WHERE course.user_id = "user".id AND (course.duplicated_from_course_id IS NULL OR problem.created_at > course.created_at + interval '1 minute')))::int AS created_a_flashcard,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM stats_problem_review r WHERE r.user_id = "user".id))::int AS reviewed,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM stats_problem_review r WHERE r.user_id = "user".id AND r.reviewed_at::date > "user".created_at::date))::int AS reviewed_on_a_later_day,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM stats_problem_review r WHERE r.user_id = "user".id AND r.reviewed_at > "user".created_at + interval '7 days'))::int AS reviewed_after_a_week
    FROM "user" WHERE created_at > now() - make_interval(days => :days::int) AND id <> 1
  `, { days })).rows[0];

  // [claude comment] visitors who scrolled, moved a mouse, touched or typed from an address outside data centres - interaction is recorded since migration 37
  const interactedViews = (await knex.raw(`
    WITH ${recentViews}
    SELECT DISTINCT visitor_id, ip_address FROM views WHERE if_interacted
  `, { days, site })).rows;
  const ifDataCentreIp = await dataCentreIps.checker();
  funnel.visited = new Set(interactedViews.filter((view) => ifDataCentreIp(view.ip_address) !== true).map((view) => view.visitor_id)).size;

  response.success({ days, perDay, sources, referrers, landingPages, funnel });
};

export default getAnalytics;
