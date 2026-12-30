import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import moment from "moment";
import 'moment-timezone';
import { Cell, FormState, Session } from '../../TYPES';
import Settings from '../../components/Settings';
import Calendar from '../../components/Calendar';
import CopyLink from './components/CopyLink';

interface HomePageProps {
  session: Session | null;
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  settingsError: string | null;
}

const HomePage: React.FC<HomePageProps> = ({ session, formState, setFormState, settingsError }) => {
  const userTimezone : number = moment.tz(moment.tz.guess()).utcOffset() / 60;
  const [startDate] = useState(() => moment().format('YYYY-MM-DD'));
  const [clickedCells, setClickedCells] = useState<Cell[]>([]);

  return (
    <div className="container">
      <Settings formState={formState} setFormState={setFormState} userTimezone={userTimezone}/>
      {!session && <div className="save-status"><Link to="/signup">Sign up</Link> to keep these settings and your wake-up times.</div>}
      {settingsError && <div className="save-status error" role="alert">{settingsError}</div>}
      <CopyLink calendar={{ formState, clickedCells, startDate, userTimezone }}/>
      <Calendar formState={formState} userTimezone={userTimezone} startDate={startDate} clickedCells={clickedCells} setClickedCells={setClickedCells}/>
    </div>
  );
};

export default HomePage;