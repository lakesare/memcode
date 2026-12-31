import session from './session';

const post = async (method: string, body: object = {}) => {
  const currentSession = session.read();
  const response = await fetch(`/api/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(currentSession ? { Authorization: `Bearer ${currentSession.token}` } : {})
    },
    body: JSON.stringify(body)
  }).catch(() => { throw new Error('No connection to the server'); });

  if (response.status === 401) {
    session.write(null);
    window.location.href = '/login';
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(response.status === 400 && typeof payload === 'string' ? payload : 'Something went wrong, please try again');
  }
  return payload;
};

export default { post };
