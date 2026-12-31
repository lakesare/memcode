import { useState } from 'react';

const key = 'mereseiIfSkyIsOpen';

const read = (): boolean => {
  try {
    return localStorage.getItem(key) === 'yes';
  } catch {
    return false;
  }
};

const write = (ifOpen: boolean) => {
  try {
    localStorage.setItem(key, ifOpen ? 'yes' : 'no');
  } catch {}
};

const foldSky = () => write(false);

const useIfSkyIsOpen = (): [boolean, (ifOpen: boolean) => void] => {
  const [ifOpen, setIfOpen] = useState(read);

  const choose = (newIfOpen: boolean) => {
    setIfOpen(newIfOpen);
    write(newIfOpen);
  };

  return [ifOpen, choose];
};

export default useIfSkyIsOpen;
export { foldSky };
