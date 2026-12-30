import knex from '#~/db/knex.js';

const hour = 60 * 60 * 1000;

const findWakeUps = (userId) =>
  knex('mereseiWakeUp').where({ userId }).orderBy('wokeUpAt', 'desc').select('id', 'wokeUpAt');

const getAll = async (request, response) => {
  response.success({ wakeUps: await findWakeUps(request.mereseiUser.id) });
};

const create = async (request, response) => {
  const wokeUpAt = new Date(request.body['wokeUpAt']);
  if (Number.isNaN(wokeUpAt.getTime()) || Math.abs(wokeUpAt.getTime() - Date.now()) > hour) {
    return response.validation('Invalid time');
  }

  const userId = request.mereseiUser.id;
  await knex('mereseiWakeUp').insert({ userId, wokeUpAt }).onConflict(['userId', 'wokeUpAt']).ignore();
  response.success({ wakeUps: await findWakeUps(userId) });
};

const setDay = async (request, response) => {
  const from      = new Date(request.body['from']);
  const to        = new Date(request.body['to']);
  const wokeUpAts = Array.isArray(request.body['wokeUpAts']) ? request.body['wokeUpAts'].map((wokeUpAt) => new Date(wokeUpAt)) : null;

  const ifDay = to > from && to - from <= 26 * hour;
  if (!ifDay || !wokeUpAts || wokeUpAts.length > 10 || !wokeUpAts.every((wokeUpAt) => wokeUpAt >= from && wokeUpAt < to)) {
    return response.validation('Invalid time');
  }
  if (wokeUpAts.some((wokeUpAt) => wokeUpAt.getTime() > Date.now() + 5 * 60 * 1000)) {
    return response.validation('This time is in the future');
  }

  const userId = request.mereseiUser.id;
  await knex.transaction(async (trx) => {
    await trx('mereseiWakeUp').where({ userId }).where('wokeUpAt', '>=', from).where('wokeUpAt', '<', to).del();
    if (wokeUpAts.length > 0) {
      await trx('mereseiWakeUp').insert(wokeUpAts.map((wokeUpAt) => ({ userId, wokeUpAt }))).onConflict(['userId', 'wokeUpAt']).ignore();
    }
  });
  response.success({ wakeUps: await findWakeUps(userId) });
};

export default { getAll, create, setDay };
