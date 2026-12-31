import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Phase, Session } from '../../TYPES';
import analytics from '../../services/analytics';
import api from '../../services/api';
import { Frieze } from '../../components/Scenery';

interface LoginPageProps {
  phase: Phase;
  session: Session | null;
  signIn: (session: Session, ifNew: boolean) => void;
}

const LoginPage: React.FC<LoginPageProps> = ({ phase, session, signIn }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    setError(null);
    api.post('AccountApi.loginOrSignup', { email, password, visitorId: analytics.visitorIdIfTracked() })
      .then(({ ifNew, ...newSession }) => signIn(newSession as Session, ifNew))
      .catch((e) => {
        setError(e.message);
        setIsLoading(false);
      });
  };

  if (session) return <Navigate to="/" replace/>;

  return <>
    <Frieze phase={phase}/>
    <div className="content">
      <form className="login-form" onSubmit={handleSubmit}>
        <h1>Log in</h1>
        <p>New here? Pick a password with at least 8 characters, and we'll create your account.</p>

        <label>
          Email
          <input type="email" name="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)}/>
        </label>
        <label>
          Password
          <input type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}/>
        </label>

        {error && <div className="error" role="alert">{error}</div>}

        <button type="submit" className="main-button" disabled={isLoading}>Continue</button>
      </form>
    </div>
  </>;
};

export default LoginPage;
