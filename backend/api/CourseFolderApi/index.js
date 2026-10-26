import knex from '#~/db/knex.js';
import { mustBeAuthenticated } from '#~/services/auth.js';
import folderApi from '#~/services/folderApi.js';

// [claude comment] "Books" holds the courses made by "Add as flashcard" in the reader - shown on the right, next to "All", like "Articles" on /books
const folders = folderApi({
  table: 'courseFolder',
  pinnedName: 'Books',
  moveContentsUp: (trx, folder) => trx('coursePlacement').where({ folderId: folder.id }).update({ folderId: folder.parentId })
});

// [claude comment] puts a course made from a book into the "Books" folder, making the folder if there's none yet
const placeInBooksFolder = async (trx, userId, courseId) => {
  const folderId = await folders.pinnedFolderIdOf(trx, userId);
  await trx('coursePlacement')
    .insert({ userId, courseId, folderId })
    .onConflict(['userId', 'courseId']).merge();
};

// [claude comment] answers { folders, placements: [{ courseId, folderId }] } - a course with no placement is in "All"
const getMyCourseFolders = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const placements = await knex('coursePlacement').where({ userId: request.currentUser.id }).select('courseId', 'folderId');
  response.success({ folders: await folders.getMyFolders(request.currentUser.id), placements });
};

// [claude comment] body: { placements: [{ courseId, folderId }] } - folderId null puts the course into "All"
const placeCourses = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const userId = request.currentUser.id;
  const placements = (request.body['placements'] || []).slice(0, 2000).map((p) => ({
    userId,
    courseId: parseInt(p.courseId),
    folderId: p.folderId ? parseInt(p.folderId) : null
  }));
  if (placements.some((p) => !Number.isInteger(p.courseId))) {
    return response.validation(['Every course needs a course id']);
  }
  const folderIds = [...new Set(placements.map((p) => p.folderId).filter(Boolean))];
  const ownFolders = folderIds.length ? await knex('courseFolder').where({ userId }).whereIn('id', folderIds) : [];
  if (ownFolders.length !== folderIds.length) return response.validation(['Folder not found']);
  if (placements.length) {
    await knex('coursePlacement').insert(placements).onConflict(['userId', 'courseId']).merge();
  }
  response.success({});
};

export { placeInBooksFolder };
export default {
  getMyCourseFolders, placeCourses,
  createFolder: folders.createFolder, renameFolder: folders.renameFolder, deleteFolder: folders.deleteFolder, moveFolder: folders.moveFolder
};
