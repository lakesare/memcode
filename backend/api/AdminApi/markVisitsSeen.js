import knex from '#~/db/knex.js';
import { mustBeAdmin } from '#~/services/auth.js';

const markVisitsSeen = async (request, response) => {
  await mustBeAdmin(request.currentUser);
  const until = new Date(request.body['until']);
  if (Number.isNaN(until.getTime())) {
    response.validation(['"until" must be a date']);
  } else {
    await knex('user').where({ id: request.currentUser.id }).update({ visitsSeenUntil: until });
    response.success({ seenUntil: until });
  }
};

export default markVisitsSeen;
