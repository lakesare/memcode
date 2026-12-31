import React from 'react';
import { Link } from 'react-router-dom';
import { Cell, FormState, Phase } from '../../TYPES';
import Calendar from '../../components/Calendar';
import { Frieze } from '../../components/Scenery';
import Tabs from '../../components/Tabs';

interface HomePageProps {
  phase: Phase;
  now: Date;
  ifTodayMissing: boolean;
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  startDate: string;
  clickedCells: Cell[];
  setClickedCells: React.Dispatch<React.SetStateAction<Cell[]>>;
}

const HomePage: React.FC<HomePageProps> = ({ phase, ifTodayMissing, ...calendarProps }) => (
  <>
    <Frieze phase={phase}/>
    <div className="content">
      <Tabs ifTodayMissing={ifTodayMissing}/>
      <Calendar {...calendarProps}/>
      <p className="log-in-hint"><Link to="/login">Log in</Link> to keep these settings, and to <Link to="/tracking">find out how long your day really is</Link>.</p>
    </div>
  </>
);

export default HomePage;
