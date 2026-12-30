import React, { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { TextField } from '@mui/material';
import { Session } from '../../TYPES';
import api from '../../services/api';

interface AccountPageProps {
  mode: 'signup' | 'login';
  session: Session | null;
  signIn: (session: Session) => void;
}

const AccountPage: React.FC<AccountPageProps> = ({ mode, session, signIn }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const ifSignup = mode === 'signup';

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    setError(null);
    api.post(`AccountApi.${mode}`, { email, password })
      .then(signIn)
      .catch((e) => {
        setError(e.message);
        setIsLoading(false);
      });
  };

  if (session) return <Navigate to="/" replace/>;

  return (
    <div className="container">
      <form className="account-form" onSubmit={handleSubmit}>
        <h2>{ifSignup ? 'Sign up' : 'Log in'}</h2>
        {ifSignup && <p>An account keeps your settings and your wake-up times.</p>}

        <TextField
          label="Email" type="email" name="email" autoComplete="email" size="small" required autoFocus
          value={email} onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password" type="password" name="password" size="small" required
          autoComplete={ifSignup ? 'new-password' : 'current-password'}
          helperText={ifSignup ? 'At least 8 characters' : undefined}
          value={password} onChange={(e) => setPassword(e.target.value)}
        />

        {error && <div className="error" role="alert">{error}</div>}

        <button type="submit" className="green-button" disabled={isLoading}>
          {ifSignup ? 'Sign up' : 'Log in'}
        </button>

        <div className="other-mode">
          {
            ifSignup ?
              <>Already have an account? <Link to="/login">Log in</Link></> :
              <>No account yet? <Link to="/signup">Sign up</Link></>
          }
        </div>
      </form>
    </div>
  );
};

export default AccountPage;
