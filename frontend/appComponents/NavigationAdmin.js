import { NavLink } from 'react-router';

class NavigationAdmin extends React.Component {
  render = () =>
    <nav className="navigation-admin">
      <NavLink end to="/admin">Stats</NavLink>
      <NavLink to="/admin/notifications">Notifications</NavLink>
      <NavLink to="/admin/users">Users</NavLink>
      <NavLink to="/admin/reader">Reader</NavLink>
      <NavLink to="/admin/analytics">Analytics</NavLink>
      <NavLink to="/admin/meresei-analytics">Meresei analytics</NavLink>
    </nav>
}

export default NavigationAdmin;
