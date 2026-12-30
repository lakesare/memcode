import { useEffect, useRef, useState } from 'react';
import { Moment } from 'moment';
import { Session, WakeUp } from '../TYPES';
import api from '../services/api';

const useWakeUps = (session: Session | null) => {
  const [wakeUps, setWakeUps] = useState<WakeUp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const token = session ? session.token : null;

  const call = (method: string, body: object = {}) => {
    queue.current = queue.current.then(() =>
      api.post(`WakeUpApi.${method}`, body)
        .then((payload) => {
          setWakeUps(payload.wakeUps);
          setError(null);
        })
        .catch((e) => setError(e.message))
    );
  };

  useEffect(() => {
    setWakeUps(null);
    setError(null);
    if (token) call('getAll');
  }, [token]);

  const add = (wokeUpAt: Moment) => call('create', { wokeUpAt: wokeUpAt.toISOString() });

  const setDay = (day: Moment, wokeUpAts: Moment[]) => call('setDay', {
    from:      day.toISOString(),
    to:        day.clone().add(1, 'day').toISOString(),
    wokeUpAts: wokeUpAts.map((wokeUpAt) => wokeUpAt.toISOString())
  });

  return { wakeUps, error, add, setDay };
};

export default useWakeUps;
