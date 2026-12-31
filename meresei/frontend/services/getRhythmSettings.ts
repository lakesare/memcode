import { FormState } from '../TYPES';
import nOfHoursInDayToFloat from '../components/Calendar/services/nOfHoursInDayToFloat';

const getRhythmSettings = (formState: FormState) => {
  const typedInDay = nOfHoursInDayToFloat(formState.nOfHoursInDay, formState.nOfMinutesInDay);
  const typedAwake = parseInt(formState.nOfHoursAwake);

  const nOfHoursInDay = typedInDay >= 12 && typedInDay <= 100 ? typedInDay : 25;
  const nOfHoursAwake = typedAwake >= 1 && typedAwake < nOfHoursInDay ? typedAwake : nOfHoursInDay * 0.64;
  return { nOfHoursInDay, nOfHoursAwake };
};

export default getRhythmSettings;
