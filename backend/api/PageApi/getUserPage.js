import knex from '#~/db/knex.js';
import CourseModel from '#~/models/CourseModel.js'

const getUserPage = async (request, response) => {
  const userId = parseInt(request.body['userId']);
  const user = (await knex('user').where({ id: userId }))[0];
  // Only authenticated user should see the emails of other users
  const currentUser = request.currentUser || null;
  const ifOwnPage = !!currentUser && currentUser.id === userId;

  const createdCourses = ifOwnPage ?
    await CourseModel.allCreated(userId) :
    await CourseModel.allPublic({ userId });

  const skills =
    await knex('courseUserIsLearning')
      .select(knex.raw('count(problem_user_is_learning.id) as n, course_category.name'))
      .where({ active: true, 'courseUserIsLearning.userId': userId, 'problemUserIsLearning.ifIgnored': false })

      .join('problemUserIsLearning', { 'problemUserIsLearning.courseUserIsLearningId': 'courseUserIsLearning.id' })

      .join('course', { 'courseUserIsLearning.courseId': 'course.id' })

      .join('courseCategory', { 'course.courseCategoryId': 'courseCategory.id' })
      .groupBy('courseCategory.name');

  const skillsFormatted = skills.map((skill) => ({
    nOfFlashcards: parseInt(skill.n),
    categoryName: skill.name
  }));

  const skillsOrdered = skillsFormatted.sort((a, b) => {
    if (a.nOfFlashcards < b.nOfFlashcards) return 1;
    if (a.nOfFlashcards > b.nOfFlashcards) return -1;
    return 0;
  });

  const skillsOnly5 = skillsOrdered.slice(0, 5);

  // [claude comment] flashcards learned per top-level folder of the user page, the folders nested in it counted in; shown instead of the categories once the user has folders
  const folderSkills = (await knex.raw(`
    WITH RECURSIVE tree AS (
      SELECT id, id AS root_id FROM course_folder WHERE user_id = :userId AND parent_id IS NULL
      UNION ALL
      SELECT f.id, tree.root_id FROM course_folder f JOIN tree ON f.parent_id = tree.id
    )
    SELECT root.id, root.name, count(puil.id)::int AS n
    FROM tree
    JOIN course_folder root ON root.id = tree.root_id
    JOIN course_placement cp ON cp.folder_id = tree.id AND cp.user_id = :userId
    JOIN course_user_is_learning cuil ON cuil.course_id = cp.course_id AND cuil.user_id = :userId AND cuil.active
    JOIN problem_user_is_learning puil ON puil.course_user_is_learning_id = cuil.id AND NOT puil.if_ignored
    GROUP BY root.id, root.name
    ORDER BY n DESC
  `, { userId })).rows.map((row) => ({ nOfFlashcards: row.n, categoryName: row.name, folderId: row.id }));

  // [claude comment] for other people's pages - the user's own page counts its progress from the courses in the app's state (UserInfo's renderOwnProgress)
  const statsOf = async () => {
    // Probably better to use raw sql here (https://stackoverflow.com/a/32544088/3192470)
    const getProgress = (betweenRange) =>
      knex('problemUserIsLearning')
        .count('problemUserIsLearning.id')
        .join('courseUserIsLearning', { 'problemUserIsLearning.courseUserIsLearningId': 'courseUserIsLearning.id' })
        .where({
          'courseUserIsLearning.active': true,
          'courseUserIsLearning.userId': userId,
          'problemUserIsLearning.ifIgnored': false
        })
        .whereBetween('problemUserIsLearning.easiness', betweenRange);

    // [0,    2.80] - short-term (will ask us to review in 0 - 9 days)
    // [2.81, 3.00] - middle-term (will ask us to review in 9 - 77 days)
    // [3.01,  inf] - long-term memory (will ask us to review 124 - inf days)
    const easiness = {
      shortTerm:  parseInt((await getProgress([0, 2.80]))[0].count),
      middleTerm: parseInt((await getProgress([2.81, 3.00]))[0].count),
      longTerm:   parseInt((await getProgress([3.01, 100]))[0].count)
    };

    return { easiness, nOfProblemsLearned: easiness.shortTerm + easiness.middleTerm + easiness.longTerm };
  };
  const stats = ifOwnPage ? null : await statsOf();

  // [claude comment] only for the user's own page - while it's 0, the page offers to add a first book on /books
  const nOfBooks = ifOwnPage ?
    parseInt((await knex('pdf').count().where({ userId }))[0].count) :
    null;

  // [claude comment] only for the user's own page, once there are books - what the Books section of the page counts
  const bookStats = nOfBooks ?
    {
      nOfBookmarks: parseInt((await knex('pdfBookmark').count().join('pdf', 'pdf.id', 'pdfBookmark.pdfId').where({ 'pdf.userId': userId }))[0].count),
      nOfFlashcards: parseInt((await knex('pdfFlashcard').count().join('pdf', 'pdf.id', 'pdfFlashcard.pdfId').where({ 'pdf.userId': userId }))[0].count)
    } :
    null;

  response.success({ user, createdCourses, skills: folderSkills.length > 0 ? folderSkills : skillsOnly5, stats, nOfBooks, bookStats });
};

export default getUserPage;
