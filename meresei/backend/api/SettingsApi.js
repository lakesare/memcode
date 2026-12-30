import knex from '#~/db/knex.js';

const get = async (request, response) => {
  const row = await knex('mereseiSettings').where({ userId: request.mereseiUser.id }).first();
  response.success({ settings: row ? row.settings : null });
};

const save = async (request, response) => {
  const settings = request.body['settings'];
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) || JSON.stringify(settings).length > 2000) {
    return response.validation('Invalid settings');
  }

  await knex('mereseiSettings')
    .insert({ userId: request.mereseiUser.id, settings, updatedAt: new Date() })
    .onConflict('userId').merge();
  response.success();
};

export default { get, save };
