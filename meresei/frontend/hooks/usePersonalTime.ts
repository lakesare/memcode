import { useEffect, useState } from 'react';
import { FormState, Session, WakeUp } from '../TYPES';
import getPersonalTime from '../services/getPersonalTime';
import getRhythmSettings from '../services/getRhythmSettings';
import rememberedTimes from '../services/rememberedTimes';

const usePersonalTime = (session: Session | null, wakeUps: WakeUp[] | null, formState: FormState, ifReady: boolean) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const interval = setInterval(update, 15 * 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  useEffect(() => { setNow(new Date()); }, [wakeUps]);

  const { nOfHoursAwake, nOfHoursInDay } = getRhythmSettings(formState);
  const latestWakeUpAt = wakeUps && wakeUps.length > 0 ? wakeUps[0].wokeUpAt : null;

  const [remembered] = useState(rememberedTimes.read);
  useEffect(() => {
    if (session && ifReady && wakeUps) rememberedTimes.write(latestWakeUpAt ? { latestWakeUpAt, nOfHoursAwake, nOfHoursInDay } : null);
  }, [session, ifReady, wakeUps, latestWakeUpAt, nOfHoursAwake, nOfHoursInDay]);

  const times =
    !session ? null :
    !ifReady ? remembered :
    latestWakeUpAt ? { latestWakeUpAt, nOfHoursAwake, nOfHoursInDay } :
    null;
  const personalTime = times ? getPersonalTime(times.latestWakeUpAt, times.nOfHoursAwake, times.nOfHoursInDay, now) : null;
  const phase        = personalTime ? personalTime.phase : 'morning';

  useEffect(() => {
    document.body.classList.add(`-${phase}`);
    return () => document.body.classList.remove(`-${phase}`);
  }, [phase]);

  return { personalTime, phase, now };
};

export default usePersonalTime;
