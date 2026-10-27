import knex from '#~/db/knex.js';
import CourseModel from '#~/models/CourseModel.js'
import { publicUserColumns } from '#~/services/publicUser.js';
import publicFolders from '#~/services/publicFolders.js';

// [claude comment] the folder a link opened, if the viewer may see it: a public one (or one in a public folder), or the viewer's own
const openableFolderOf = async (folderId, currentUser) => {
  const visible = await publicFolders.visibleFolderOf(folderId);
  if (visible) return { id: visible.folder.id, name: visible.folder.name, userId: visible.folder.userId };
  const own = currentUser ? await knex('courseFolder').where({ id: folderId, userId: currentUser.id }).first() : null;
  return own ? { id: own.id, name: own.name, userId: own.userId } : null;
};

// [claude comment] body: { userId, folderId? } | { folderId } (an old /folders/:id link) - folderNotice is 'private' or 'missing' when the folder of /users/:id/folders/:folderId can't be shown, the page is the user's page then
const getUserPage = async (request, response) => {
  const currentUser = request.currentUser || null;
  const folderId = request.body['folderId'] ? parseInt(request.body['folderId']) : null;
  const openable = folderId ? await openableFolderOf(folderId, currentUser) : null;
  const userId = request.body['userId'] ? parseInt(request.body['userId']) : (openable ? openable.userId : null);
  if (!userId) return response.validation(['Folder not found']);
  const user = await knex('user').where({ id: userId }).first(publicUserColumns);
  if (!user) return response.validation(['User not found']);
  const ifOwnPage = !!currentUser && currentUser.id === userId;
  const publicTree = ifOwnPage ? null : await publicFolders.visibleTreeOfUser(userId);
  // [claude comment] a private folder holding public ones opens too, showing only those
  const container = publicTree && folderId ? publicTree.folders.find((f) => f.id === folderId && f.ifContainer) : null;
  const folder = openable && openable.userId === userId ? { id: openable.id, name: openable.name } : (container ? { id: container.id, name: container.name } : null);
  const folderNotice = folderId && !folder ?
    ((await knex('courseFolder').where({ id: folderId, userId }).first()) ? 'private' : 'missing') :
    null;

  const createdCourses = ifOwnPage ?
    await CourseModel.allCreated(userId) :
    await CourseModel.allPublic({ userId });
  if (publicTree) {
    // [claude comment] courses in the public folders that aren't among the ones above: other people's, and nearly empty ones, which "All" leaves out
    const otherCourseIds = [...new Set(publicTree.placements.map((p) => p.courseId))].filter((id) => !createdCourses.some((dto) => dto.course.id === id));
    if (otherCourseIds.length) createdCourses.push(...await CourseModel.allPublic({ courseIds: otherCourseIds, minAmountOfProblems: 0 }));
  }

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

  // [claude comment] flashcards learned per top-level folder of the user page, the folders nested in it counted in; shown instead of the categories once the user has folders - on the user's own page only, as folder names can be private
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

  response.success({
    user, createdCourses, skills: ifOwnPage && folderSkills.length > 0 ? folderSkills : skillsOnly5, stats, nOfBooks, bookStats,
    folder,
    folderNotice,
    publicFolders: publicTree ? publicTree.folders : null,
    publicPlacements: publicTree ? publicTree.placements : null
  });
};

export default getUserPage;
