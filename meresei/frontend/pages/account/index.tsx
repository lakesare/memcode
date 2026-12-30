import React from 'react';
import { Navigate } from 'react-router-dom';
import { Session } from '../../TYPES';

interface AccountPageProps {
  session: Session | null;
  signOut: () => void;
}

const AccountPage: React.FC<AccountPageProps> = ({ session, signOut }) => {
  if (!session) return <Navigate to="/" replace/>;

  return (
    <div className="container account-page">
      <p>You are logged in as <b>{session.email}</b>.</p>
      <button type="button" className="grey-button" onClick={signOut}>Log out</button>
    </div>
  );
};

export default AccountPage;
