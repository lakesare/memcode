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
  ifNewAccount: boolean;
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  settingsError: string | null;
}

const HomePage: React.FC<HomePageProps> = ({ session, ifNewAccount, formState, setFormState, settingsError }) => {
  const userTimezone : number = moment.tz(moment.tz.guess()).utcOffset() / 60;
  const [startDate] = useState(() => moment().format('YYYY-MM-DD'));
  const [clickedCells, setClickedCells] = useState<Cell[]>([]);

  return (
    <div className="container">
      {session && ifNewAccount && <div className="new-account" role="status">Welcome! We created a new account for <b>{session.email}</b>. Your settings now save by themselves.</div>}
      <Settings formState={formState} setFormState={setFormState} userTimezone={userTimezone}/>
      {!session && <div className="save-status"><Link to="/login">Log in</Link> to keep these settings and your wake-up times.</div>}
      {settingsError && <div className="save-status error" role="alert">{settingsError}</div>}
      <CopyLink calendar={{ formState, clickedCells, startDate, userTimezone }}/>
      <Calendar formState={formState} userTimezone={userTimezone} startDate={startDate} clickedCells={clickedCells} setClickedCells={setClickedCells}/>
    </div>
  );
};

export default HomePage;