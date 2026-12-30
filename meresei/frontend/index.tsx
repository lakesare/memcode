import React from 'react';
import moment from 'moment';
import './index.scss';
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import analytics from './services/analytics';
import Header from './components/Header';
import MyPage from './components/MyPage';
import HomePage from './pages/home';
import AboutPage from './pages/about';
import SleepTrackerPage from './pages/sleep-tracker';
import AccountPage from './pages/account';
import LoginPage from './pages/login';
import WakeUpsPage from './pages/wake-ups';
import SharedPage from './pages/shared';
import sessionStore from './services/session';
import useSettings from './hooks/useSettings';
import useWakeUps from './hooks/useWakeUps';
import nOfHoursInDayToFloat from './components/Calendar/services/nOfHoursInDayToFloat';
import { Cell, Session } from './TYPES';

function PageViewTracker() {
  const { pathname } = useLocation();
  React.useEffect(() => { analytics.pageView(pathname.startsWith('/calendar/') ? '/calendar' : pathname); }, [pathname]);
  return null;
}

function App() {
  const [session, setSession] = React.useState<Session | null>(sessionStore.read);
  const { wakeUps, error: wakeUpsError, add, setDay } = useWakeUps(session);
  const { formState, setFormState, error: settingsError } = useSettings(session, wakeUps && wakeUps.length > 0 ? wakeUps[0].wokeUpAt : null);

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
    setSession(null);
    setIfNewAccount(false);
    setClickedCells([]);
  };

  const inMyPage = (page: React.ReactElement) =>
    session ? <MyPage>{page}</MyPage> : page;

  return (
    <div className="App">
      <BrowserRouter>
        <PageViewTracker />
        <Header session={session} />
        <Routes>
          <Route path="/" element={inMyPage(<HomePage session={session} ifNewAccount={ifNewAccount} formState={formState} setFormState={setFormState} settingsError={settingsError} startDate={startDate} clickedCells={clickedCells} setClickedCells={setClickedCells} />)} />
          <Route path="/cure" element={<SleepTrackerPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/wake-ups" element={inMyPage(<WakeUpsPage session={session} wakeUps={wakeUps} error={wakeUpsError} nOfHoursInDay={nOfHoursInDayToFloat(formState.nOfHoursInDay, formState.nOfMinutesInDay)} add={add} setDay={setDay} />)} />
          <Route path="/calendar/:id" element={<SharedPage />} />
          <Route path="/account" element={inMyPage(<AccountPage session={session} signOut={signOut} />)} />
          <Route path="/login" element={<LoginPage session={session} signIn={signIn} />} />
          <Route path="/signup" element={<Navigate to="/login" replace />} />
        </Routes>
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