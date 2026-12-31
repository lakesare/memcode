import { useState } from 'react';

const key = 'mereseiIfSkyIsOpen';

const read = (): boolean | null => {
  try {
    const value = localStorage.getItem(key);
    return value === null ? null : value === 'yes';
  } catch {
    return null;
  }
};

const useIfSkyIsOpen = (ifOpenByDefault: boolean): [boolean, (ifOpen: boolean) => void] => {
  const [choice, setChoice] = useState<boolean | null>(read);

  const choose = (ifOpen: boolean) => {
    setChoice(ifOpen);
    try {
      localStorage.setItem(key, ifOpen ? 'yes' : 'no');
    } catch {
      return;
    }
  };

  return [choice === null ? ifOpenByDefault : choice, choose];
};

export default useIfSkyIsOpen;
