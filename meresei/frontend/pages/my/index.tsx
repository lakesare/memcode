import React from 'react';
import moment, { Moment } from 'moment';
import { Cell, FormState, PersonalTime, Phase, Session, WakeUp } from '../../TYPES';
import Calendar from '../../components/Calendar';
import Sky from './components/Sky';
import Tracker from './components/Tracker';

interface MyPageProps {
  session: Session;
  ifNewAccount: boolean;

  personalTime: PersonalTime | null;
  phase: Phase;
  now: Date;

  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  ifReady: boolean;
  settingsError: string | null;

  wakeUps: WakeUp[] | null;
  wakeUpsError: string | null;
  add: (wokeUpAt: Moment) => void;
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;

  startDate: string;
  clickedCells: Cell[];
  setClickedCells: React.Dispatch<React.SetStateAction<Cell[]>>;
}

const MyPage: React.FC<MyPageProps> = ({
  session, ifNewAccount, personalTime, phase, now, formState, setFormState, ifReady, settingsError,
  wakeUps, wakeUpsError, add, setDay, startDate, clickedCells, setClickedCells
}) => (
  <>
    <Sky phase={phase} personalTime={personalTime} ifReady={ifReady || personalTime !== null} addNow={() => add(moment().startOf('minute'))}/>

    <div className="content">
      {ifNewAccount && <p className="welcome" role="status">Welcome! This is a new account for <b>{session.email}</b>. Everything you change here is saved.</p>}
      {settingsError && <p className="error" role="alert">{settingsError}</p>}
      {
        ifReady &&
        <>
          <Calendar
            formState={formState} setFormState={setFormState} now={now} startDate={startDate}
            clickedCells={clickedCells} setClickedCells={setClickedCells}
          />
          <Tracker
            formState={formState} setFormState={setFormState} startDate={startDate}
            wakeUps={wakeUps || []} error={wakeUpsError} setDay={setDay}
          />
        </>
      }
    </div>
  </>
);

export default MyPage;
