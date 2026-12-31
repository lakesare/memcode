import React from 'react';
import { Link } from 'react-router-dom';
import moment from "moment";
import 'moment-timezone';
import { Cell, FormState } from '../../TYPES';
import Settings from '../../components/Settings';
import Calendar from '../../components/Calendar';
import CopyLink from './components/CopyLink';

interface HomePageProps {
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  startDate: string;
  clickedCells: Cell[];
  setClickedCells: React.Dispatch<React.SetStateAction<Cell[]>>;
}

const HomePage: React.FC<HomePageProps> = ({ formState, setFormState, startDate, clickedCells, setClickedCells }) => {
  const userTimezone : number = moment.tz(moment.tz.guess()).utcOffset() / 60;

  return (
    <div className="container">
      <Settings formState={formState} setFormState={setFormState} userTimezone={userTimezone}/>
      <div className="save-status"><Link to="/login">Log in</Link> to keep these settings and your wake-up times.</div>
      <CopyLink calendar={{ formState, clickedCells, startDate, userTimezone }}/>
      <Calendar formState={formState} userTimezone={userTimezone} startDate={startDate} clickedCells={clickedCells} setClickedCells={setClickedCells}/>
    </div>
  );
};

export default HomePage;