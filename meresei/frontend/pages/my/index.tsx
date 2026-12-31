import React, { useEffect, useState } from 'react';
import moment, { Moment } from 'moment';
import { Navigate, NavLink } from 'react-router-dom';
import { Cell, FormState, Session, WakeUp } from '../../TYPES';
import getPersonalTime from '../../services/getPersonalTime';
import getRhythmSettings from '../../services/getRhythmSettings';
import rememberedTimes from '../../services/rememberedTimes';
import Sky from './components/Sky';
import Rhythm from './components/Rhythm';
import Planner from './components/Planner';

interface MyPageProps {
  tab: 'rhythm' | 'calendar' | 'account';
  session: Session | null;
  signOut: () => void;
  ifNewAccount: boolean;

  formState: FormState;
  setFormState: React.Dispatch<React.SetStateAction<FormState>>;
  ifSettingsReady: boolean;
  settingsError: string | null;

  wakeUps: WakeUp[] | null;
  wakeUpsError: string | null;
  add: (wokeUpAt: Moment) => void;
  setDay: (day: Moment, wokeUpAts: Moment[]) => void;

  startDate: string;
  clickedCells: Cell[];
  setClickedCells: React.Dispatch<React.SetStateAction<Cell[]>>;
}

const MyPage: React.FC<MyPageProps> = (props) => {
  const { tab, session, wakeUps, formState, setFormState, settingsError } = props;

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const interval = setInterval(update, 15 * 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  useEffect(() => { setNow(new Date()); }, [wakeUps]);

  const { nOfHoursAwake, nOfHoursInDay } = getRhythmSettings(formState);
  const latestWakeUpAt = wakeUps && wakeUps.length > 0 ? wakeUps[0].wokeUpAt : null;
  const ifReady = props.ifSettingsReady && (wakeUps !== null || props.wakeUpsError !== null);

  const [remembered] = useState(rememberedTimes.read);
  useEffect(() => {
    if (ifReady && wakeUps) rememberedTimes.write(latestWakeUpAt ? { latestWakeUpAt, nOfHoursAwake, nOfHoursInDay } : null);
  }, [ifReady, wakeUps, latestWakeUpAt, nOfHoursAwake, nOfHoursInDay]);

  const times =
    ifReady && latestWakeUpAt ? { latestWakeUpAt, nOfHoursAwake, nOfHoursInDay } :
    !ifReady && session ? remembered :
    null;
  const personalTime = times ? getPersonalTime(times.latestWakeUpAt, times.nOfHoursAwake, times.nOfHoursInDay, now) : null;
  const phase        = personalTime ? personalTime.phase : 'morning';

  useEffect(() => {
    document.body.classList.add('in-my-page', `-${phase}`);
    return () => document.body.classList.remove('in-my-page', `-${phase}`);
  }, [phase]);

  if (!session) return <Navigate to="/" replace/>;

  return (
    <main className="my-page">
      <Sky phase={phase} personalTime={personalTime} ifReady={ifReady || personalTime !== null} addNow={() => props.add(moment().startOf('minute'))}/>

      <nav className="tabs" aria-label="My page">
        <NavLink to="/" end>My rhythm</NavLink>
        <NavLink to="/my-calendar">Calendar</NavLink>
        <NavLink to="/account" className="account">Account</NavLink>
      </nav>

      <div className="content">
        {props.ifNewAccount && <p className="welcome" role="status">Welcome! This is a new account for <b>{session.email}</b>. Everything you change here is saved.</p>}
        {settingsError && <p className="error" role="alert">{settingsError}</p>}

        {tab === 'rhythm' && ifReady && <Rhythm formState={formState} setFormState={setFormState} wakeUps={wakeUps || []} error={props.wakeUpsError} setDay={props.setDay}/>}
        {tab === 'calendar' && <Planner formState={formState} setFormState={setFormState} startDate={props.startDate} clickedCells={props.clickedCells} setClickedCells={props.setClickedCells}/>}
        {
          tab === 'account' &&
          <section>
            <h2>Account</h2>
            <p>You are logged in as <b>{session.email}</b>.</p>
            <button type="button" className="quiet-button" onClick={props.signOut}>Log out</button>
          </section>
        }
      </div>
    </main>
  );
};

export default MyPage;
