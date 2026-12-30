import React from 'react';
import './index.scss';
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import analytics from './services/analytics';
import Header from './components/Header';
import HomePage from './pages/home';
import AboutPage from './pages/about';
import SleepTrackerPage from './pages/sleep-tracker';
import AccountPage from './pages/account';
import WakeUpsPage from './pages/wake-ups';
import SharedPage from './pages/shared';
import sessionStore from './services/session';
import useSettings from './hooks/useSettings';
import useWakeUps from './hooks/useWakeUps';
import nOfHoursInDayToFloat from './components/Calendar/services/nOfHoursInDayToFloat';
import { Session } from './TYPES';

function PageViewTracker() {
  const { pathname } = useLocation();
  React.useEffect(() => { analytics.pageView(pathname.startsWith('/calendar/') ? '/calendar' : pathname); }, [pathname]);
  return null;
}

function App() {
  const [session, setSession] = React.useState<Session | null>(sessionStore.read);
  const { wakeUps, error: wakeUpsError, add, setDay } = useWakeUps(session);
  const { formState, setFormState, error: settingsError } = useSettings(session, wakeUps && wakeUps.length > 0 ? wakeUps[0].wokeUpAt : null);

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
  };

  return (
    <div className="App">
      <BrowserRouter>
        <PageViewTracker />
        <Header session={session} signOut={signOut} />
        <Routes>
          <Route path="/" element={<HomePage session={session} ifNewAccount={ifNewAccount} formState={formState} setFormState={setFormState} settingsError={settingsError} />} />
          <Route path="/cure" element={<SleepTrackerPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/wake-ups" element={<WakeUpsPage session={session} wakeUps={wakeUps} error={wakeUpsError} nOfHoursInDay={nOfHoursInDayToFloat(formState.nOfHoursInDay, formState.nOfMinutesInDay)} add={add} setDay={setDay} />} />
          <Route path="/calendar/:id" element={<SharedPage />} />
          <Route path="/login" element={<AccountPage session={session} signIn={signIn} />} />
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