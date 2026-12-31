import React from 'react';
import { Link } from 'react-router-dom';
import { Cell, FormState, Phase } from '../../TYPES';
import Calendar from '../../components/Calendar';
import { Frieze } from '../../components/Scenery';

interface HomePageProps {
  phase: Phase;
  now: Date;
  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  startDate: string;
  clickedCells: Cell[];
  setClickedCells: React.Dispatch<React.SetStateAction<Cell[]>>;
}

const HomePage: React.FC<HomePageProps> = ({ phase, ...calendarProps }) => (
  <>
    <Frieze phase={phase}/>
    <div className="content">
      <Calendar {...calendarProps}/>
      <p className="log-in-hint"><Link to="/login">Log in</Link> to keep these settings, and to find out how long your day really is.</p>
    </div>
  </>
);

export default HomePage;
