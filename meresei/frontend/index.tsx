import React from 'react';
import './index.scss';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import analytics from './services/analytics';
import Header from './components/Header';
import HomePage from './pages/home';
import AboutPage from './pages/about';
import SleepTrackerPage from './pages/sleep-tracker';

function PageViewTracker() {
  const { pathname } = useLocation();
  React.useEffect(() => { analytics.pageView(pathname); }, [pathname]);
  return null;
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <PageViewTracker />
        <Header />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/cure" element={<SleepTrackerPage />} />
          <Route path="/about" element={<AboutPage />} />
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