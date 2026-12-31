import { PersonalTime } from '../TYPES';

const hour = 60 * 60 * 1000;
const longestPrediction = 14 * 24;

const getPersonalTime = (latestWakeUpAt: string, nOfHoursAwake: number, nOfHoursInDay: number, now: Date): PersonalTime | null => {
  const latest     = new Date(latestWakeUpAt).getTime();
  const hoursSince = Math.max(0, (now.getTime() - latest) / hour);
  if (hoursSince > longestPrediction) return null;

  const nOfCycles = Math.floor(hoursSince / nOfHoursInDay);
  const wokeUpAt  = latest + nOfCycles * nOfHoursInDay * hour;
  const sleepAt   = wokeUpAt + nOfHoursAwake * hour;
  const wakeUpAt  = wokeUpAt + nOfHoursInDay * hour;

  const hoursIntoDay = hoursSince - nOfCycles * nOfHoursInDay;
  const ifAwake      = hoursIntoDay < nOfHoursAwake;

  const phase =
    !ifAwake ? 'night' :
    hoursIntoDay < nOfHoursAwake * 0.15 ? 'morning' :
    hoursIntoDay > nOfHoursAwake * 0.85 ? 'evening' :
    'day';

  return {
    phase, ifAwake,
    ifPredicted: nOfCycles > 0,
    wokeUpAt:    new Date(wokeUpAt),
    sleepAt:     new Date(sleepAt),
    wakeUpAt:    new Date(wakeUpAt),
    hoursIntoDay,
    hoursAsleep: ifAwake ? 0 : hoursIntoDay - nOfHoursAwake,
    hoursLeft:   ifAwake ? nOfHoursAwake - hoursIntoDay : nOfHoursInDay - hoursIntoDay,
    progress:    ifAwake ? hoursIntoDay / nOfHoursAwake : (hoursIntoDay - nOfHoursAwake) / (nOfHoursInDay - nOfHoursAwake)
  };
};

export default getPersonalTime;
