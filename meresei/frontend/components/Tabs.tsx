import React from 'react';
import { NavLink } from 'react-router-dom';
import Engraving from './Scenery/Engraving';
import star from './Scenery/images/star-3.webp';

interface TabsProps {
  ifTodayMissing: boolean;
}

const Tabs: React.FC<TabsProps> = ({ ifTodayMissing }) => (
  <nav className="tabs" aria-label="Day and tracking">
    <NavLink to="/">Day</NavLink>
    <NavLink to="/tracking" aria-label={ifTodayMissing ? 'Tracking, today is not written down yet' : undefined}>
      Tracking{ifTodayMissing && <Engraving src={star} className="reminder"/>}
    </NavLink>
  </nav>
);

export default Tabs;
