import bcrypt from 'bcrypt';
import knex from '#~/db/knex.js';
import token from '../services/token.js';

const normalizeEmail = (email) =>
  typeof email === 'string' ? email.trim().toLowerCase() : '';

const signup = async (request, response) => {
  const email    = normalizeEmail(request.body['email']);
  const password = request.body['password'];

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return response.validation('Please enter a valid email');
  }
  if (typeof password !== 'string' || password.length < 8) {
    return response.validation('Password must be at least 8 characters');
  }
  if (Buffer.byteLength(password) > 72) {
    return response.validation('Password is too long');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const [user] = await knex('mereseiUser')
    .insert({ email, passwordHash })
    .onConflict('email').ignore()
    .returning(['id', 'email']);
  if (!user) {
    return response.validation('This email already has an account');
  }

  response.success({ token: token.sign(user), email: user.email });
};

const login = async (request, response) => {
  const email    = normalizeEmail(request.body['email']);
  const password = request.body['password'];

  const user = await knex('mereseiUser').where({ email }).first();
  const ifCorrect = user && typeof password === 'string' && await bcrypt.compare(password, user.passwordHash);
  if (!ifCorrect) {
    return response.validation('Wrong email or password');
  }

  response.success({ token: token.sign(user), email: user.email });
};

export default { signup, login };
