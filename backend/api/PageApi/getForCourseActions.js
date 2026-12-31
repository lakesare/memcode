import knex from '#~/db/knex.js';
import { mustBeAbleToReadCourse } from '#~/services/auth.js';
import { publicUserColumns } from '#~/services/publicUser.js';

const getForCourseActions = async (request, response) => {
  const courseId = request.body['courseId'];
  const currentUser = request.currentUser;

  await mustBeAbleToReadCourse(courseId, request.currentUser);

  // Get course data
  const course = await knex('course').where({ id: courseId }).first();

  const author = await knex('user').where({ id: course.userId }).first(publicUserColumns);
  const courseCategory = (await knex('courseCategory').where({ id: course.courseCategoryId }))[0];
  const amountOfProblems = Number.parseInt((await knex('problem').count('id as amount').where({ courseId: course.id }))[0].amount);

  const amountOfLearners = Number.parseInt((await knex('courseUserIsLearning').count('id as amount').where({ courseId, active: true }))[0].amount);

  const coauthors = await knex('user')
    .select(publicUserColumns)
    .join('coauthor', { 'coauthor.userId': 'user.id' })
    .where({ 'coauthor.courseId': courseId })
    .orderBy('coauthor.createdAt', 'asc');

  const courseUserIsLearning = currentUser ?
    (await knex('courseUserIsLearning').where({ userId: currentUser.id, courseId }))[0] :
    null;

  response.success({
    course,
    author,
    courseUserIsLearning,
    courseCategory,
    amountOfProblems,
    coauthors,
    amountOfLearners,
  });
};

export default getForCourseActions;
