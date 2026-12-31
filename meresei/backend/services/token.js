import crypto from 'crypto';
import jwt from 'jsonwebtoken';

const getSecret = () =>
  crypto.createHmac('sha256', process.env['JWT_SECRET']).update('meresei').digest('hex');

const sign = ({ id, email }) => jwt.sign({ id, email }, getSecret());

const verify = (token) => {
  try {
    return jwt.verify(token, getSecret());
  } catch {
    return null;
  }
};

export default { sign, verify };
