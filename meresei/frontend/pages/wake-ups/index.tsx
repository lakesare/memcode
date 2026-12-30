import React from 'react';
import moment, { Moment } from 'moment';
import { Navigate } from 'react-router-dom';
import { Session, WakeUp } from '../../TYPES';
import analyzeWakeUps from '../../services/analyzeWakeUps';
import MonthCalendar from './components/MonthCalendar';
import WakeUpsChart from './components/WakeUpsChart';

interface WakeUpsPageProps {
  session: Session | null;
  wakeUps: WakeUp[] | null;
  error: string | null;
  nOfHoursInDay: number;
  add: (wokeUpAt: Moment) => void;
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;
}

const formatLength = (hours: number) => {
  const minutes = Math.round(hours * 60);
  return `${Math.floor(minutes / 60)}h ${minutes % 60}min`;
};

const formatShift = (hours: number) => {
  const minutes = Math.round((hours - 24) * 60);
  if (Math.abs(minutes) < 5 || hours > 36) return '';
  const h      = Math.floor(Math.abs(minutes) / 60);
  const min    = Math.abs(minutes) % 60;
  const amount = [h > 0 ? `${h}h` : '', min > 0 ? `${min}min` : ''].filter(Boolean).join(' ');
  return `, so you wake up ${amount} ${minutes > 0 ? 'later' : 'earlier'} every day`;
};

const WakeUpsPage: React.FC<WakeUpsPageProps> = ({ session, wakeUps, error, nOfHoursInDay, add, setDay }) => {
  if (!session) return <Navigate to="/login" replace/>;

  const analysis = wakeUps && analyzeWakeUps(wakeUps, nOfHoursInDay);

  return (
    <div className="container">
      <section className="wake-ups">
        <div className="top">
          <h2>Wake-ups</h2>
          <button type="button" className="green-button" onClick={() => add(moment().startOf('minute'))}>I woke up just now</button>
        </div>

        {error && <div className="error" role="alert">{error}</div>}

        {wakeUps && <MonthCalendar wakeUps={wakeUps} setDay={setDay}/>}

        {
          analysis && wakeUps &&
          <>
            <p>Your day is about <b>{formatLength(analysis.cycleLength)}</b> long{formatShift(analysis.cycleLength)}.</p>
            <WakeUpsChart wakeUps={wakeUps} trends={analysis.trends} cycleLength={analysis.cycleLength}/>
            <p className="legend">
              <span className="dot"/> when you woke up <span className="line"/> linear regression
              {analysis.ifHasLongGaps && <><br/>The line starts over after more than a week without wake-ups.</>}
            </p>
          </>
        }

        {
          wakeUps && !analysis &&
          <p>After 3 wake-ups within a few days you will see how long your day is. The more you add, the more precise it gets.</p>
        }
      </section>
    </div>
  );
};

export default WakeUpsPage;
