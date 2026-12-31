import { Moment } from 'moment';

const parseTimes = (text: string, day: Moment): Moment[] | null => {
  const times = text.split(/[\s,]+/).filter((word) => word !== '').map((word) => {
    const match = word.match(/^(\d{1,2})[:.]?(\d{2})$/);
    if (!match || parseInt(match[1]) > 23 || parseInt(match[2]) > 59) return null;
    return day.clone().set({ hour: parseInt(match[1]), minute: parseInt(match[2]) });
  });
  return times.some((time) => time === null) ? null : times as Moment[];
};

export default parseTimes;
