import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { TextField } from '@mui/material';
import { Session } from '../../TYPES';
import api from '../../services/api';

interface AccountPageProps {
  session: Session | null;
  signIn: (session: Session, ifNew: boolean) => void;
}

const AccountPage: React.FC<AccountPageProps> = ({ session, signIn }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    setError(null);
    api.post('AccountApi.loginOrSignup', { email, password })
      .then(({ ifNew, ...newSession }) => signIn(newSession as Session, ifNew))
      .catch((e) => {
        setError(e.message);
        setIsLoading(false);
      });
  };

  if (session) return <Navigate to="/" replace/>;

  return (
    <div className="container">
      <form className="account-form" onSubmit={handleSubmit}>
        <h2>Log in</h2>
        <p>New here? Pick a password with at least 8 characters, and we'll create your account.</p>

        <TextField
          label="Email" type="email" name="email" autoComplete="email" size="small" required autoFocus
          value={email} onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Password" type="password" name="password" autoComplete="current-password" size="small" required
          value={password} onChange={(e) => setPassword(e.target.value)}
        />

        {error && <div className="error" role="alert">{error}</div>}

        <button type="submit" className="green-button" disabled={isLoading}>Continue</button>
      </form>
    </div>
  );
};

export default AccountPage;
