import knex from '#~/db/knex.js';
import getNextScore from '../../../../services/getNextScore.js';
import repetitions from '../../../../services/repetitions.js';

// [claude comment] a review of a flashcard being learned: its next score and due date, and the stats_problem_review row - reviewedAt is a dayjs
const applyReview = async ({ puil, courseUserIsLearning, performanceRating, reviewedAt, userId }) => {
  const nextScore = getNextScore(puil.easiness, puil.consecutiveCorrectAnswers, performanceRating);

  // [claude comment] a fixed-interval course keeps its own rhythm - how well it went doesn't change when the flashcard comes back (services/repetitions.js)
  let nextDueDate;
  if (courseUserIsLearning.repeatEveryHours) {
    const wholeCourse = await knex('problemUserIsLearning')
      .where({ courseUserIsLearningId: courseUserIsLearning.id, ifIgnored: false });
    nextDueDate = repetitions.nextDueDateAfterReview(wholeCourse, puil, courseUserIsLearning.repeatEveryHours, reviewedAt.valueOf());
  } else {
    nextDueDate = reviewedAt.add(nextScore.msToNextReview, 'ms').toDate();
  }

  const updatedPuil = (await knex('problemUserIsLearning')
    .where({ id: puil.id })
    .update({
      easiness: nextScore.easiness,
      consecutiveCorrectAnswers: nextScore.consecutiveCorrectAnswers,
      nextDueDate,
      lastReviewedAt: reviewedAt.format()
    })
    .returning('*'))[0];

  await knex('stats_problem_review').insert({
    problem_id: puil.problemId,
    user_id: userId,
    was_correct: performanceRating >= 4, // Same logic as isAnswerCorrect in getNextScore
    reviewed_at: reviewedAt.format()
  });

  return updatedPuil;
};

export default applyReview;
