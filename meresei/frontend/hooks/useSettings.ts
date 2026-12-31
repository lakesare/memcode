import { useEffect, useState } from 'react';
import { FormState, Session } from '../TYPES';
import api from '../services/api';
import predictWakingTime from '../services/predictWakingTime';
import nOfHoursInDayToFloat from '../components/Calendar/services/nOfHoursInDayToFloat';

const defaultFormState: FormState = {
  nOfHoursAwake: '16',
  nOfHoursInDay: '25',
  nOfMinutesInDay: '00',

  wakingTime: '02:00',
  wakingDayOffset: 0,
  paddingTop: '0',
  paddingBottom: '0',
  daysToGenerate: '30',
  displayTimezone: undefined,
  hideMorningHours: "",
  hideEveningHours: "",
  hidePaddingHours: false,
  shouldColorNightHours: false
};

const useSettings = (session: Session | null, latestWakeUpAt: string | null) => {
  const [formState, setFormState] = useState<FormState>(defaultFormState);
  const [loadedToken, setLoadedToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const token = session ? session.token : null;
  const ifLoaded = token !== null && loadedToken === token;

  const { wakingTime, wakingDayOffset, ...settings } = formState;
  const settingsJson = JSON.stringify(settings);

  useEffect(() => {
    setError(null);
    if (!token) {
      if (loadedToken) setFormState(defaultFormState);
      setLoadedToken(null);
      return;
    }
    let ifStale = false;
    api.post('SettingsApi.get')
      .then(({ settings }) => {
        if (ifStale) return;
        if (settings) setFormState((prevState) => ({
          ...defaultFormState,
          ...settings,
          wakingTime:      prevState.wakingTime,
          wakingDayOffset: prevState.wakingDayOffset
        }));
        setLoadedToken(token);
      })
      .catch((e) => { if (!ifStale) setError(`Your settings could not be loaded: ${e.message}`); });
    return () => { ifStale = true; };
  }, [token]);

  useEffect(() => {
    if (!ifLoaded) return;
    const timeout = setTimeout(() => {
      api.post('SettingsApi.save', { settings: JSON.parse(settingsJson) })
        .then(() => setError(null))
        .catch((e) => setError(`Your settings could not be saved: ${e.message}`));
    }, 500);
    return () => clearTimeout(timeout);
  }, [settingsJson, ifLoaded]);

  useEffect(() => {
    if (!ifLoaded || !latestWakeUpAt) return;
    setFormState((prevState) => ({
      ...prevState,
      ...predictWakingTime(latestWakeUpAt, nOfHoursInDayToFloat(prevState.nOfHoursInDay, prevState.nOfMinutesInDay))
    }));
  }, [ifLoaded, latestWakeUpAt, formState.nOfHoursInDay, formState.nOfMinutesInDay]);

  return { formState, setFormState, ifReady: ifLoaded || error !== null, error };
};

export default useSettings;
