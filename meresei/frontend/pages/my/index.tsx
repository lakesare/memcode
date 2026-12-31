import React from 'react';
import { Cell, FormState, Session } from '../../TYPES';
import Calendar from '../../components/Calendar';
import Tabs from '../../components/Tabs';

interface MyPageProps {
  session: Session;
  ifNewAccount: boolean;

  sky: React.ReactNode;
  now: Date;
  ifTodayMissing: boolean;

  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  ifReady: boolean;
  settingsError: string | null;

  wakeUpsError: string | null;

  startDate: string;
  clickedCells: Cell[];
  setClickedCells: React.Dispatch<React.SetStateAction<Cell[]>>;
}

const MyPage: React.FC<MyPageProps> = ({
  session, ifNewAccount, sky, now, ifTodayMissing, formState, setFormState, ifReady, settingsError,
  wakeUpsError, startDate, clickedCells, setClickedCells
}) => (
  <>
    {sky}

    <div className="content">
      <Tabs ifTodayMissing={ifTodayMissing}/>
      {ifNewAccount && <p className="welcome" role="status">Welcome! This is a new account for <b>{session.email}</b>. Everything you change here is saved.</p>}
      {settingsError && <p className="error" role="alert">{settingsError}</p>}
      {wakeUpsError && <p className="error" role="alert">{wakeUpsError}</p>}
      {
        ifReady &&
        <Calendar
          formState={formState} setFormState={setFormState} now={now} startDate={startDate}
          clickedCells={clickedCells} setClickedCells={setClickedCells}
        />
      }
    </div>
  </>
);

export default MyPage;
