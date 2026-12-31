import bcrypt from 'bcrypt';
import knex from '#~/db/knex.js';
import token from '../services/token.js';

const loginOrSignup = async (request, response) => {
  const email    = typeof request.body['email'] === 'string' ? request.body['email'].trim().toLowerCase() : '';
  const password = typeof request.body['password'] === 'string' ? request.body['password'] : '';

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return response.validation('Please enter a valid email');
  }

  const existingUser = await knex('mereseiUser').where({ email }).first();
  if (existingUser) {
    if (await bcrypt.compare(password, existingUser.passwordHash)) {
      const visitorId = typeof request.body['visitorId'] === 'string' ? request.body['visitorId'].slice(0, 64) : null;
      await knex('mereseiLogin').insert({ userId: existingUser.id, visitorId });
      return response.success({ token: token.sign(existingUser), email, ifNew: false });
    } else {
      return response.validation('Wrong password for this email');
    }
  }

  if (password.length < 8) {
    return response.validation('Password must be at least 8 characters');
  }
  if (Buffer.byteLength(password) > 72) {
    return response.validation('Password is too long');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const [newUser] = await knex('mereseiUser')
    .insert({ email, passwordHash })
    .onConflict('email').ignore()
    .returning(['id', 'email']);
  if (!newUser) {
    return response.validation('Please try again');
  }

  response.success({ token: token.sign(newUser), email, ifNew: true });
};

export default { loginOrSignup };
