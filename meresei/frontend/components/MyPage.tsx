import React from 'react';
import { NavLink } from 'react-router-dom';

const MyPage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="my-page">
    <nav className="container tabs" aria-label="My page">
      <NavLink to="/" end>Calendar</NavLink>
      <NavLink to="/wake-ups">Wake-ups</NavLink>
      <NavLink to="/account" className="account">Account</NavLink>
    </nav>

    {children}
  </div>
);

export default MyPage;
