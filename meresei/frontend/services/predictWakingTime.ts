import moment from 'moment';

const predictWakingTime = (latestWakeUpAt: string, nOfHoursInDay: number) => {
  if (!(nOfHoursInDay >= 12)) return {};

  const today      = moment().startOf('day');
  const latest     = moment(latestWakeUpAt);
  const nOfCycles  = Math.max(0, Math.ceil(today.diff(latest, 'hours', true) / nOfHoursInDay));
  const nextWakeUp = latest.clone().add(nOfCycles * nOfHoursInDay * 60, 'minutes');

  return {
    wakingTime:      nextWakeUp.format('HH:mm'),
    wakingDayOffset: nextWakeUp.clone().startOf('day').diff(today, 'days')
  };
};

export default predictWakingTime;
