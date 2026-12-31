import React from 'react';
import moment, { Moment } from 'moment';
import { Link } from 'react-router-dom';
import { FormState, Session, WakeUp } from '../../TYPES';
import Tabs from '../../components/Tabs';
import Introduction from './components/Introduction';
import Tracker from './components/Tracker';

interface TrackingPageProps {
  session: Session | null;
  sky: React.ReactNode;
  formState: FormState;
  startDate: string;
  ifReady: boolean;
  ifTodayMissing: boolean;
  wakeUps: WakeUp[] | null;
  wakeUpsError: string | null;
  add: (wokeUpAt: Moment) => void;
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;
}

const TrackingPage: React.FC<TrackingPageProps> = ({ session, sky, formState, startDate, ifReady, ifTodayMissing, wakeUps, wakeUpsError, add, setDay }) => (
  <>
    {sky}
    <div className="content tracking">
      <Tabs ifTodayMissing={ifTodayMissing}/>
      <div className="heading">
        <h1>Tracking</h1>
        {ifReady && ifTodayMissing && wakeUps && wakeUps.length > 0 && <button type="button" className="main-button" onClick={() => add(moment().startOf('minute'))}>I woke up just now</button>}
      </div>
      {
        !session &&
        <>
          <Introduction/>
          <Link to="/login" className="main-button">Log in to start</Link>
        </>
      }
      {
        session && ifReady &&
        <Tracker formState={formState} startDate={startDate} wakeUps={wakeUps || []} error={wakeUpsError} setDay={setDay}/>
      }
    </div>
  </>
);

export default TrackingPage;
