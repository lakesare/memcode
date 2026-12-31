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
import sessionStore from './services/session';
import rememberedTimes from './services/rememberedTimes';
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

  const renderMyPage = (tab: 'rhythm' | 'calendar' | 'account') =>
    <MyPage
      tab={tab} session={session} signOut={signOut} ifNewAccount={ifNewAccount}
      formState={formState} setFormState={setFormState} ifSettingsReady={ifSettingsReady} settingsError={settingsError}
      wakeUps={wakeUps} wakeUpsError={wakeUpsError} add={add} setDay={setDay}
      startDate={startDate} clickedCells={clickedCells} setClickedCells={setClickedCells}
    />;

  return (
    <div className="App">
      <BrowserRouter>
        <PageViewTracker />
        <Header session={session} />
        <Routes>
          <Route path="/" element={session ? renderMyPage('rhythm') : <HomePage formState={formState} setFormState={setFormState} startDate={startDate} clickedCells={clickedCells} setClickedCells={setClickedCells} />} />
          <Route path="/my-calendar" element={renderMyPage('calendar')} />
          <Route path="/account" element={renderMyPage('account')} />
          <Route path="/wake-ups" element={<Navigate to="/" replace />} />
          <Route path="/cure" element={<SleepTrackerPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/calendar/:id" element={<SharedPage />} />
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