import knex from '#~/db/knex.js';
import NotificationModel from '#~/models/NotificationModel.js';

/**
 * Sets up a newly created user with welcome notification and welcome course
 * @param {Object} user - The newly created user object with user.id
 */
const setupNewUser = async (user) => {
  // Create welcome notification
  await NotificationModel.create({ type: 'welcome_to_memcode', content: {}, userId: user.id });

  // [claude comment] a database made with "make db-reset" has no welcome course, so it's only given where it exists
  const welcomeCourseId = 6868;
  if (await knex('course').where({ id: welcomeCourseId }).first()) {
    await knex('courseUserIsLearning').insert({
      courseId: welcomeCourseId,
      userId: user.id,
      active: true
    });
  }
};

export default setupNewUser;
