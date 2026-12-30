import express from 'express';
import knex from '#~/db/knex.js';
import catchAsync from '#~/services/catchAsync.js';
import injectResponseTypes from '#~/middlewares/injectResponseTypes.js';
import token from '../services/token.js';

import AccountApi  from './AccountApi.js';
import SettingsApi from './SettingsApi.js';
import WakeUpApi   from './WakeUpApi.js';
import SharedCalendarApi from './SharedCalendarApi.js';

const apis = { AccountApi, SettingsApi, WakeUpApi, SharedCalendarApi };
const publicApis = ['AccountApi', 'SharedCalendarApi'];

const router = express.Router();

const skipOtherApis = (request, response, next) => {
  const { controllerName, methodName } = request.params;
  const ifOurs = Object.hasOwn(apis, controllerName) && Object.hasOwn(apis[controllerName], methodName);
  next(ifOurs ? undefined : 'route');
};

const authenticate = async (request, response, next) => {
  const payload = token.verify((request.headers['authorization'] || '').split('Bearer ')[1]);
  request.mereseiUser = payload ? await knex('mereseiUser').where({ id: payload.id }).first('id', 'email') : null;
  if (request.mereseiUser || publicApis.includes(request.params.controllerName)) {
    next();
  } else {
    response.status(401).json('Please log in again');
  }
};

router.post('/api/:controllerName.:methodName',
  skipOtherApis,
  express.json({ limit: '200kb' }),
  (request, response, next) => {
    request.body = request.body ? request.body : {};
    next();
  },
  injectResponseTypes,
  catchAsync(authenticate),
  catchAsync((request, response) => {
    const { controllerName, methodName } = request.params;
    return apis[controllerName][methodName](request, response);
  })
);

export default router;
