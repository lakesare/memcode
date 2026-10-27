import knex from '#~/db/knex.js';
import dayjs from 'dayjs';
import { mustOwnCuil } from '#~/services/auth.js';
import applyReview from './services/applyReview.js';

const reviewProblem = async (request, response) => {
  const courseUserIsLearningId = request.body['id'];

  await mustOwnCuil(courseUserIsLearningId, request.currentUser);
  const problemId = request.body['problemId'];
  const performanceRating = request.body['performanceRating'];
  // [claude comment] reviews done offline are sent later, so the client says how long ago the review happened - an age rather than a timestamp, so a wrong phone clock doesn't matter
  const reviewedMsAgo = Math.max(0, parseInt(request.body['reviewedMsAgo']) || 0);

  const puil = (await knex('problemUserIsLearning').where({ courseUserIsLearningId, problemId }))[0];
  const courseUserIsLearning = await knex('courseUserIsLearning').where({ id: courseUserIsLearningId }).first();
  const updatedPuil = await applyReview({
    puil, courseUserIsLearning, performanceRating,
    reviewedAt: dayjs().subtract(reviewedMsAgo, 'ms'),
    userId: request.currentUser.id
  });

  response.success(updatedPuil);
};

export default reviewProblem;
