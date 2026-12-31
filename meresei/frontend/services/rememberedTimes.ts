interface RememberedTimes {
  latestWakeUpAt: string;
  nOfHoursAwake: number;
  nOfHoursInDay: number;
}

const key = 'mereseiRememberedTimes';

const read = (): RememberedTimes | null => {
  try {
    const times = JSON.parse(localStorage.getItem(key) || 'null');
    return times && times.latestWakeUpAt && times.nOfHoursInDay >= 12 ? times : null;
  } catch {
    return null;
  }
};

const write = (times: RememberedTimes | null) => {
  try {
    times ?
      localStorage.setItem(key, JSON.stringify(times)) :
      localStorage.removeItem(key);
  } catch {}
};

export default { read, write };
