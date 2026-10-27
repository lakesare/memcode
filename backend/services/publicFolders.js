import knex from '#~/db/knex.js';
import CourseModel from '#~/models/CourseModel.js';
import { publicUserColumns } from '#~/services/publicUser.js';

const byTitle = (a, b) => a.course.title.localeCompare(b.course.title, undefined, { numeric: true, sensitivity: 'base' });

// [claude comment] the folder, if it or a folder it is nested in is public - with path, the folders from that public one down to this one's parent
const visibleFolderOf = async (folderId) => {
  if (!Number.isInteger(folderId) || folderId <= 0) return null;
  const ancestors = (await knex.raw(`
    WITH RECURSIVE up AS (
      SELECT id, name, parent_id, if_public, user_id, 0 AS depth FROM course_folder WHERE id = ?
      UNION ALL
      SELECT f.id, f.name, f.parent_id, f.if_public, f.user_id, up.depth + 1 FROM course_folder f JOIN up ON f.id = up.parent_id
    )
    SELECT * FROM up ORDER BY depth DESC
  `, [folderId])).rows;
  const publicIndex = ancestors.findIndex((f) => f.if_public);
  if (publicIndex === -1) return null;
  const self = ancestors[ancestors.length - 1];
  return {
    folder: { id: self.id, name: self.name, parentId: self.parent_id, ifPublic: self.if_public, userId: self.user_id },
    path: ancestors.slice(publicIndex, -1).map((f) => ({ id: f.id, name: f.name }))
  };
};

const nestedFoldersOf = async (folderId) =>
  (await knex.raw(`
    WITH RECURSIVE tree AS (
      SELECT id, name, parent_id, position, created_at FROM course_folder WHERE parent_id = ?
      UNION ALL
      SELECT f.id, f.name, f.parent_id, f.position, f.created_at FROM course_folder f JOIN tree ON f.parent_id = tree.id
    )
    SELECT id, name, parent_id FROM tree ORDER BY position, created_at
  `, [folderId])).rows.map((f) => ({ id: f.id, name: f.name, parentId: f.parent_id }));

// [claude comment] the public courses in the folder and the folders nested in it, as course cards with the folder each is in
const contentsOf = async (folder) => {
  const folders = await nestedFoldersOf(folder.id);
  const folderIds = [folder.id, ...folders.map((f) => f.id)];
  const placements = await knex('coursePlacement').where({ userId: folder.userId }).whereIn('folderId', folderIds).select('courseId', 'folderId');
  const folderIdOf = Object.fromEntries(placements.map((p) => [p.courseId, p.folderId]));
  const courses = placements.length === 0 ? [] :
    (await CourseModel.allPublic({ courseIds: placements.map((p) => p.courseId), minAmountOfProblems: 0 }))
      .map((dto) => ({ ...dto, folderId: folderIdOf[dto.course.id] }))
      .sort(byTitle);
  return { folders, courses };
};

const summariesOf = async (folderIds) => {
  if (folderIds.length === 0) return {};
  const rows = (await knex.raw(`
    WITH RECURSIVE tree AS (
      SELECT id, id AS root_id, user_id FROM course_folder WHERE id = ANY(?::int[])
      UNION ALL
      SELECT f.id, tree.root_id, tree.user_id FROM course_folder f JOIN tree ON f.parent_id = tree.id
    ),
    courses AS (
      SELECT DISTINCT tree.root_id, course.id AS course_id
      FROM tree
      JOIN course_placement ON course_placement.folder_id = tree.id AND course_placement.user_id = tree.user_id
      JOIN course ON course.id = course_placement.course_id AND course.if_public
    )
    SELECT courses.root_id, count(*)::int AS n_of_courses, sum(problems.n)::int AS n_of_problems
    FROM courses
    JOIN LATERAL (SELECT count(*)::int AS n FROM problem WHERE problem.course_id = courses.course_id) problems ON true
    GROUP BY courses.root_id
  `, [folderIds])).rows;
  return Object.fromEntries(rows.map((row) => [row.root_id, { nOfCourses: row.n_of_courses, nOfProblems: row.n_of_problems }]));
};

const cardsOf = async (folders) => {
  const summaries = await summariesOf(folders.map((f) => f.id));
  const authors = await knex('user').whereIn('id', [...new Set(folders.map((f) => f.user_id))]).select(publicUserColumns);
  return folders
    .filter((f) => summaries[f.id])
    .map((f) => ({
      folder: { id: f.id, name: f.name },
      author: authors.find((a) => a.id === f.user_id),
      ...summaries[f.id]
    }));
};

const searchFolders = async (searchString, limit) => {
  const folders = (await knex.raw(`
    WITH RECURSIVE visible AS (
      SELECT id FROM course_folder WHERE if_public
      UNION
      SELECT f.id FROM course_folder f JOIN visible ON f.parent_id = visible.id
    )
    SELECT f.id, f.name, f.user_id FROM course_folder f JOIN visible ON visible.id = f.id
    WHERE f.name ILIKE ?
    LIMIT 200
  `, [`%${searchString.trim()}%`])).rows;
  return (await cardsOf(folders)).sort((a, b) => b.nOfCourses - a.nOfCourses).slice(0, limit);
};

const foldersOfUser = async (userId) => {
  const folders = (await knex.raw(`
    SELECT f.id, f.name, f.user_id FROM course_folder f
    WHERE f.user_id = ? AND f.if_public
      AND NOT EXISTS (
        WITH RECURSIVE up AS (
          SELECT parent_id FROM course_folder WHERE id = f.id
          UNION ALL
          SELECT p.parent_id FROM course_folder p JOIN up ON p.id = up.parent_id
        )
        SELECT 1 FROM up JOIN course_folder a ON a.id = up.parent_id WHERE a.if_public
      )
    ORDER BY f.position, f.created_at
  `, [userId])).rows;
  return cardsOf(folders);
};

const urlOfFolder = (folder) => `/users/${folder.userId}/folders/${folder.id}`;

const foldersOfCourse = async (courseId) => {
  const placements = await knex('coursePlacement').where({ courseId }).whereNotNull('folderId').select('folderId');
  const visible = (await Promise.all(placements.map((p) => visibleFolderOf(p.folderId)))).filter(Boolean);
  const cards = await cardsOf(visible.map(({ folder }) => ({ id: folder.id, name: folder.name, user_id: folder.userId })));
  return cards
    .map((card) => ({ ...card, path: visible.find(({ folder }) => folder.id === card.folder.id).path }))
    .sort((a, b) => b.nOfCourses - a.nOfCourses)
    .slice(0, 5);
};

// [claude comment] for someone else's page: their public folders and the folders nested in them (a public folder inside a private one shows on the top row), and which of their public courses are in which
const visibleTreeOfUser = async (userId) => {
  const folders = (await knex.raw(`
    WITH RECURSIVE visible AS (
      SELECT id FROM course_folder WHERE user_id = ? AND if_public
      UNION
      SELECT f.id FROM course_folder f JOIN visible ON f.parent_id = visible.id
    )
    SELECT f.id, f.name, f.parent_id, f.if_public FROM course_folder f JOIN visible ON visible.id = f.id
    ORDER BY f.position, f.created_at
  `, [userId])).rows;
  const ids = folders.map((f) => f.id);
  const placements = ids.length === 0 ? [] :
    await knex('coursePlacement')
      .join('course', 'course.id', 'coursePlacement.courseId')
      .where({ 'coursePlacement.userId': userId, 'course.ifPublic': true })
      .whereIn('coursePlacement.folderId', ids)
      .select('coursePlacement.courseId', 'coursePlacement.folderId');
  // [claude comment] a folder with no public courses in it or in the folders nested in it isn't shown
  const placedFolderIds = new Set(placements.map((p) => p.folderId));
  const ifHasCourses = (folderId) => placedFolderIds.has(folderId) || folders.some((f) => f.parent_id === folderId && ifHasCourses(f.id));
  const shownFolders = folders.filter((f) => ifHasCourses(f.id));
  // [claude comment] the private folders the shown ones are nested in show too, holding only those (ifContainer) - so a private folder with public folders inside has a link
  const allFolders = shownFolders.length === 0 ? [] : await knex('courseFolder').where({ userId }).select('id', 'name', 'parentId', 'position', 'createdAt');
  const containers = [];
  for (const shown of shownFolders) {
    let parent = allFolders.find((f) => f.id === shown.parent_id);
    while (parent && !shownFolders.some((f) => f.id === parent.id) && !containers.some((f) => f.id === parent.id)) {
      containers.push(parent);
      const grandparentId = parent.parentId;
      parent = allFolders.find((f) => f.id === grandparentId);
    }
  }
  const byPosition = (a, b) => (a.position - b.position) || (new Date(a.createdAt) - new Date(b.createdAt));
  const ordered = allFolders.filter((f) => shownFolders.some((s) => s.id === f.id) || containers.some((c) => c.id === f.id)).sort(byPosition);
  return {
    folders: ordered.map((f) => {
      const shown = shownFolders.find((s) => s.id === f.id);
      return { id: f.id, name: f.name, parentId: f.parentId, ifPublic: shown ? shown.if_public : false, ifContainer: !shown };
    }),
    placements
  };
};

const allVisibleFolders = async () =>
  (await knex.raw(`
    WITH RECURSIVE visible AS (
      SELECT id, user_id FROM course_folder WHERE if_public
      UNION
      SELECT f.id, f.user_id FROM course_folder f JOIN visible ON f.parent_id = visible.id
    )
    SELECT DISTINCT visible.id, visible.user_id FROM visible
    JOIN course_placement ON course_placement.folder_id = visible.id AND course_placement.user_id = visible.user_id
    JOIN course ON course.id = course_placement.course_id AND course.if_public
    ORDER BY visible.id
  `)).rows.map((row) => ({ id: row.id, userId: row.user_id }));

export default {
  visibleFolderOf, contentsOf, visibleTreeOfUser, urlOfFolder,
  searchFolders, foldersOfUser, foldersOfCourse,
  allVisibleFolders
};
