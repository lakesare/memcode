import React from 'react';
import moment from 'moment';
import './index.scss';
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import analytics from './services/analytics';
import Header from './components/Header';
import MyPage from './pages/my';
import HomePage from './pages/home';
import AboutPage from './pages/about';
import SleepTrackerPage from './pages/sleep-tracker';
import LoginPage from './pages/login';
import SharedPage from './pages/shared';
import TrackingPage from './pages/tracking';
import sessionStore from './services/session';
import rememberedTimes from './services/rememberedTimes';
import usePersonalTime from './hooks/usePersonalTime';
import { Frieze } from './components/Scenery';
import Sky from './pages/my/components/Sky';
import useSettings from './hooks/useSettings';
import useWakeUps from './hooks/useWakeUps';
import { Cell, Session } from './TYPES';

function PageViewTracker() {
  const { pathname } = useLocation();
  React.useEffect(() => { analytics.pageView(pathname.startsWith('/calendar/') ? '/calendar' : pathname); }, [pathname]);
  return null;
}

function App() {
  const [session, setSession] = React.useState<Session | null>(sessionStore.read);
  const { wakeUps, error: wakeUpsError, add, setDay } = useWakeUps(session);
  const { formState, setFormState, ifReady: ifSettingsReady, error: settingsError } = useSettings(session, wakeUps && wakeUps.length > 0 ? wakeUps[0].wokeUpAt : null);

  const [startDate] = React.useState(() => moment().format('YYYY-MM-DD'));
  const [clickedCells, setClickedCells] = React.useState<Cell[]>([]);
  const [ifNewAccount, setIfNewAccount] = React.useState(false);

  const signIn = (newSession: Session, ifNew: boolean) => {
    sessionStore.write(newSession);
    setSession(newSession);
    setIfNewAccount(ifNew);
  };

  const signOut = () => {
    sessionStore.write(null);
    rememberedTimes.write(null);
    setSession(null);
    setIfNewAccount(false);
    setClickedCells([]);
  };

  const ifReady = ifSettingsReady && (wakeUps !== null || wakeUpsError !== null);
  const { personalTime, phase, now } = usePersonalTime(session, wakeUps, formState, ifReady);

  const ifTodayMissing = wakeUps !== null && !wakeUps.some((wakeUp) => moment(wakeUp.wokeUpAt).isSame(now, 'day'));

  const calendarProps = { now, ifTodayMissing, formState, setFormState, startDate, clickedCells, setClickedCells };

  const sky = session ?
    <Sky phase={phase} personalTime={personalTime} ifReady={ifReady || personalTime !== null} addNow={() => add(moment().startOf('minute'))}/> :
    <Frieze phase={phase}/>;

  return (
    <div className="App">
      <BrowserRouter>
        <PageViewTracker />
        <Header session={session} signOut={signOut} />
        <main className="page">
        <Routes>
          <Route path="/" element={
            session ?
              <MyPage
                session={session} ifNewAccount={ifNewAccount} sky={sky} {...calendarProps}
                ifReady={ifReady} settingsError={settingsError} wakeUpsError={wakeUpsError}
              /> :
              <HomePage phase={phase} {...calendarProps} />
          } />
          <Route path="/cure" element={<><Frieze phase={phase} /><SleepTrackerPage /></>} />
          <Route path="/about" element={<><Frieze phase={phase} /><AboutPage /></>} />
          <Route path="/tracking" element={
            <TrackingPage
              session={session} sky={sky} formState={formState} startDate={startDate} ifReady={ifReady} ifTodayMissing={ifTodayMissing}
              wakeUps={wakeUps} wakeUpsError={wakeUpsError} add={add} setDay={setDay}
            />
          } />
          <Route path="/calendar/:id" element={<SharedPage />} />
          <Route path="/login" element={<LoginPage phase={phase} session={session} signIn={signIn} />} />
          <Route path="/signup" element={<Navigate to="/login" replace />} />
          <Route path="/wake-ups" element={<Navigate to="/tracking" replace />} />
          <Route path="/account" element={<Navigate to="/" replace />} />
        </Routes>
        </main>
      </BrowserRouter>
    </div>
  );
}

import ReactDOM from 'react-dom/client';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
root.render(
  <React.StrictMode>
    <App/>
  </React.StrictMode>
);