import { Session } from '../TYPES';

const key = 'mereseiSession';

const read = (): Session | null => {
  try {
    const json = localStorage.getItem(key);
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
};

const write = (session: Session | null) => {
  try {
    session ?
      localStorage.setItem(key, JSON.stringify(session)) :
      localStorage.removeItem(key);
  } catch {}
};

export default { read, write };
