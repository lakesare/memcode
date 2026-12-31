import crypto from 'crypto';
import knex from '#~/db/knex.js';

const textKeys = [
  'nOfHoursAwake', 'nOfHoursInDay', 'nOfMinutesInDay',
  'wakingTime', 'paddingTop', 'paddingBottom',
  'daysToGenerate', 'displayTimezone', 'hideMorningHours', 'hideEveningHours'
];
const booleanKeys = ['hidePaddingHours', 'shouldColorNightHours', 'ifShowPreviousDay'];

const ifIntegerBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const ifNumberBetween  = (value, min, max) => typeof value === 'number' && value >= min && value <= max;

const parseFormState = (formState) => {
  if (!formState || typeof formState !== 'object') return null;

  const parsed = { wakingDayOffset: ifIntegerBetween(formState.wakingDayOffset, 0, 7) ? formState.wakingDayOffset : 0 };
  textKeys.forEach((key) => {
    parsed[key] = ['string', 'number'].includes(typeof formState[key]) ? String(formState[key]).slice(0, 10) : '';
  });
  booleanKeys.forEach((key) => { parsed[key] = formState[key] === true; });

  const ifSmall = ['nOfHoursAwake', 'nOfHoursInDay', 'paddingTop', 'paddingBottom']
    .every((key) => Math.abs(parseInt(parsed[key]) || 0) <= 100);
  return ifSmall ? parsed : null;
};

const parseClickedCells = (clickedCells) => {
  if (!Array.isArray(clickedCells) || clickedCells.length > 5000) return null;
  const parsed = clickedCells.map((cell) => ({
    dateSlotId: cell?.dateSlotId,
    timeSlotId: cell?.timeSlotId,
    ifFree:     typeof cell?.ifFree === 'boolean' ? cell.ifFree : undefined
  }));
  return parsed.every((cell) => ifNumberBetween(cell.dateSlotId, -2, 400) && ifNumberBetween(cell.timeSlotId, -24, 24)) ? parsed : null;
};

const create = async (request, response) => {
  const { startDate, userTimezone } = request.body['calendar'] || {};
  const formState    = parseFormState(request.body['calendar']?.formState);
  const clickedCells = parseClickedCells(request.body['calendar']?.clickedCells);

  if (!formState || !clickedCells || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !ifNumberBetween(userTimezone, -12, 14)) {
    return response.validation('The link could not be made, please check the settings');
  }
  if (!ifIntegerBetween(parseInt(formState.daysToGenerate), 1, 366)) {
    return response.validation('To copy a link, set "Days to generate" to 366 or less');
  }

  const id = crypto.randomBytes(9).toString('base64url');
  await knex('mereseiSharedCalendar').insert({
    id,
    userId: request.mereseiUser ? request.mereseiUser.id : null,
    calendar: { formState, clickedCells, startDate, userTimezone }
  });
  response.success({ id });
};

const get = async (request, response) => {
  const id = request.body['id'];
  const row = typeof id === 'string' ? await knex('mereseiSharedCalendar').where({ id }).first('calendar') : null;
  if (!row) return response.validation('There is no calendar at this link');
  response.success({ calendar: row.calendar });
};

export default { create, get };
