import knex from '#~/db/knex.js';
import { mustBeAdmin } from '#~/services/auth.js';

const getMereseiAccounts = async (request, response) => {
  await mustBeAdmin(request.currentUser);

  const rows = (await knex.raw(`
    WITH activity AS (
      SELECT meresei_user_id AS user_id, created_at AS at FROM page_view WHERE meresei_user_id IS NOT NULL
      UNION ALL SELECT user_id, created_at FROM meresei_login
      UNION ALL SELECT user_id, created_at FROM meresei_wake_up
      UNION ALL SELECT user_id, updated_at FROM meresei_settings
      UNION ALL SELECT user_id, created_at FROM meresei_shared_calendar WHERE user_id IS NOT NULL
      UNION ALL SELECT id, created_at FROM meresei_user
    )
    SELECT meresei_user.id, meresei_user.email, meresei_user.created_at,
      max(activity.at) AS last_seen_at,
      count(DISTINCT activity.at::date)::int AS n_of_active_days,
      (SELECT count(*) FROM meresei_login WHERE user_id = meresei_user.id)::int AS n_of_logins,
      (SELECT max(created_at) FROM meresei_login WHERE user_id = meresei_user.id) AS last_login_at,
      (SELECT count(*) FROM meresei_wake_up WHERE user_id = meresei_user.id)::int AS n_of_wake_ups,
      (SELECT count(*) FROM meresei_shared_calendar WHERE user_id = meresei_user.id)::int AS n_of_links
    FROM meresei_user JOIN activity ON activity.user_id = meresei_user.id
    GROUP BY meresei_user.id
    ORDER BY last_seen_at DESC
  `)).rows;

  response.success({
    accounts: rows.map((row) => ({
      id:            row.id,
      email:         row.email,
      createdAt:     row.created_at,
      lastSeenAt:    row.last_seen_at,
      nOfActiveDays: row.n_of_active_days,
      nOfLogins:     row.n_of_logins,
      lastLoginAt:   row.last_login_at,
      nOfWakeUps:    row.n_of_wake_ups,
      nOfLinks:      row.n_of_links
    }))
  });
};

export default getMereseiAccounts;
