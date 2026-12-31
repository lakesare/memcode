import moment from 'moment';
import { WakeUp } from '../TYPES';

const times = '04:00 04:33 03:46 04:15 06:30 07:30 08:44 09:29 09:11 10:09 13:00 13:04 12:40 13:00 14:00 16:22 15:37 18:00 17:30 17:20 19:30 19:30 21:21 22:27 23:51'.split(' ');

const getExampleWakeUps = (): WakeUp[] =>
  times
    .map((time, i) => ({
      id: i,
      wokeUpAt: moment(time, 'HH:mm').subtract(times.length - i, 'days').toISOString()
    }))
    .reverse();

export default getExampleWakeUps;
