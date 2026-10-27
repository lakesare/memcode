import knex from '#~/db/knex.js';
import dayjs from 'dayjs';
import { mustBeAuthenticated, mustBeAbleToReadCourse } from '#~/services/auth.js';
import NotificationModel from '#~/models/NotificationModel.js';
import createPuil from '../ProblemUserIsLearningApi/services/createPuil.js';
import applyReview from '../ProblemUserIsLearningApi/services/applyReview.js';

// [claude comment] body: { courseId, answers: [{ problemId, score }], learnedIds } - a test drive done before signing up becomes the start of learning the course: each answered flashcard is learned and reviewed with the score it got, each one learned but not answered yet is learned; flashcards already being learned keep their progress
const importTestDrive = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const currentUser = request.currentUser;
  const courseId = parseInt(request.body['courseId']);
  await mustBeAbleToReadCourse(courseId, currentUser);

  let courseUserIsLearning = await knex('courseUserIsLearning').where({ courseId, userId: currentUser.id }).first();
  const ifNewLearner = !courseUserIsLearning;
  if (!courseUserIsLearning) {
    courseUserIsLearning = (await knex('courseUserIsLearning').insert({ courseId, userId: currentUser.id, active: true }).returning('*'))[0];
  } else if (!courseUserIsLearning.active) {
    courseUserIsLearning = (await knex('courseUserIsLearning').where({ id: courseUserIsLearning.id }).update({ active: true }).returning('*'))[0];
  }

  const problemIds = (await knex('problem').where({ courseId }).select('id')).map((row) => row.id);
  const learnedIds = (await knex('problemUserIsLearning').where({ courseUserIsLearningId: courseUserIsLearning.id }).select('problemId')).map((row) => row.problemId);
  const answers = (Array.isArray(request.body['answers']) ? request.body['answers'] : [])
    .map((answer) => ({ problemId: parseInt(answer.problemId), score: parseInt(answer.score) }))
    .filter((answer) => problemIds.includes(answer.problemId) && !learnedIds.includes(answer.problemId) && answer.score >= 0 && answer.score <= 5);

  const notAnsweredIds = (Array.isArray(request.body['learnedIds']) ? request.body['learnedIds'] : [])
    .map((id) => parseInt(id))
    .filter((id) => problemIds.includes(id) && !learnedIds.includes(id) && !answers.some((answer) => answer.problemId === id));

  for (const answer of answers) {
    const puil = await createPuil(answer.problemId, currentUser.id, { ifIgnored: false });
    await applyReview({ puil, courseUserIsLearning, performanceRating: answer.score, reviewedAt: dayjs(), userId: currentUser.id });
  }
  for (const problemId of [...new Set(notAnsweredIds)]) {
    await createPuil(problemId, currentUser.id, { ifIgnored: false });
  }

  const course = await knex('course').where({ id: courseId }).first();
  if (ifNewLearner && course.userId !== currentUser.id) {
    await NotificationModel.create({
      type: 'someone_started_learning_your_course',
      content: { learnerId: currentUser.id, courseId: course.id, learnerUsername: currentUser.username, learnerAvatarUrl: currentUser.avatarUrl, courseTitle: course.title },
      userId: course.userId
    });
  }

  response.success({ courseUserIsLearning, nOfImported: answers.length + new Set(notAnsweredIds).size });
};

export default importTestDrive;
