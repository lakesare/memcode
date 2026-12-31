import React, { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Session } from '../../TYPES';
import Logo from './Logo';

interface HeaderProps {
  session: Session | null;
  signOut: () => void;
}

const Header: React.FC<HeaderProps> = ({ session, signOut }) => {
  const [ifOpen, setIfOpen] = useState(false);
  const [ifJustArrived, setIfJustArrived] = useState(false);
  const { pathname } = useLocation();
  const ifOnMyPage   = ['/', '/tracking'].includes(pathname);

  const close = () => setIfOpen(false);

  const openMyPage = () => {
    close();
    if (!ifOnMyPage) setIfJustArrived(true);
  };

  if (pathname.startsWith('/calendar/')) return null;

  return (
    <header className="header">
      <Link to="/" className="home-link" onClick={close}>
        <Logo/>
        <div>
          <div className="name">Meresei</div>
          <div className="tagline">non-24 sleep calendar</div>
        </div>
      </Link>

      <button type="button" className="menu-toggle" aria-expanded={ifOpen} onClick={() => setIfOpen(!ifOpen)}>{ifOpen ? 'Close' : 'Menu'}</button>

      <nav className={ifOpen ? '-open' : ''}>
        {!session && <NavLink to="/" className={ifOnMyPage ? 'active' : ''} onClick={close}>Home</NavLink>}
        <NavLink to="/cure" onClick={close}>Cure</NavLink>
        <NavLink to="/about" onClick={close}>About</NavLink>
        {
          session ?
            <div className={`my-page-link ${ifOnMyPage && !ifJustArrived ? '-with-dropdown' : ''}`} onMouseLeave={() => setIfJustArrived(false)} onBlur={() => setIfJustArrived(false)}>
              <NavLink to="/" className={ifOnMyPage ? 'active' : ''} onClick={openMyPage}>My page</NavLink>
              <div className="dropdown">
                <div>
                  <span>{session.email}</span>
                  <button type="button" onClick={() => { close(); signOut(); }}>Log out</button>
                </div>
              </div>
            </div> :
            <NavLink to="/login" onClick={close}>Log in</NavLink>
        }
      </nav>
    </header>
  );
};

export default Header;
