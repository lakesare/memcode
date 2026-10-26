import knex from '#~/db/knex.js';
import { mustBeAuthenticated } from '#~/services/auth.js';

// [claude comment] the top-level folder the courses made by "Add as flashcard" in the reader go into - shown on the right, next to "All", like "Articles" on /books
const BOOKS_FOLDER_NAME = 'Books';
const ifBooksFolder = (folder) => !folder.parentId && folder.name.trim().toLowerCase() === BOOKS_FOLDER_NAME.toLowerCase();

const mustOwnFolder = async (folderId, currentUser) => {
  await mustBeAuthenticated(currentUser);
  const folder = await knex('courseFolder').where({ id: folderId }).first();
  if (!folder || folder.userId !== currentUser.id) {
    const error = new Error('Folder not found');
    error.status = 404;
    throw error;
  }
  return folder;
};

// [claude comment] puts a course made from a book into the "Books" folder, making the folder if there's none yet
const placeInBooksFolder = async (trx, userId, courseId) => {
  const folders = await trx('courseFolder').where({ userId });
  let folder = folders.find(ifBooksFolder);
  if (!folder) {
    const topLevel = folders.filter((f) => !f.parentId);
    const maxPosition = topLevel.length ? Math.max(...topLevel.map((f) => f.position)) : -1;
    folder = (await trx('courseFolder').insert({ userId, name: BOOKS_FOLDER_NAME, position: maxPosition + 1 }).returning('*'))[0];
  }
  await trx('coursePlacement')
    .insert({ userId, courseId, folderId: folder.id })
    .onConflict(['userId', 'courseId']).merge();
};

// [claude comment] answers { folders, placements: [{ courseId, folderId }] } - a course with no placement is in "All"
const getMyCourseFolders = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const folders = await knex('courseFolder').where({ userId: request.currentUser.id }).orderBy(['position', 'createdAt']);
  const placements = await knex('coursePlacement').where({ userId: request.currentUser.id }).select('courseId', 'folderId');
  response.success({ folders, placements });
};

// [claude comment] body: { name, parentId } - parentId nests the new folder in that one, it goes last among its siblings
const createFolder = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const name = (request.body['name'] || '').trim();
  if (!name) return response.validation(['Folder name is required']);
  const parentId = request.body['parentId'] ? (await mustOwnFolder(request.body['parentId'], request.currentUser)).id : null;
  const siblings = knex('courseFolder').where({ userId: request.currentUser.id });
  const last = await (parentId ? siblings.where({ parentId }) : siblings.whereNull('parentId')).max('position as maxPosition').first();
  const position = last && last.maxPosition !== null ? last.maxPosition + 1 : 0;
  const folder = (await knex('courseFolder').insert({ userId: request.currentUser.id, name, parentId, position }).returning('*'))[0];
  response.success(folder);
};

const renameFolder = async (request, response) => {
  const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
  const name = (request.body['name'] || '').trim();
  if (!name) return response.validation(['Folder name is required']);
  const updated = (await knex('courseFolder').where({ id: folder.id }).update({ name }).returning('*'))[0];
  response.success(updated);
};

// [claude comment] the courses and folders inside move up into the folder it was in (or to "All" and the top level)
const deleteFolder = async (request, response) => {
  const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
  await knex.transaction(async (trx) => {
    await trx('coursePlacement').where({ folderId: folder.id }).update({ folderId: folder.parentId });
    await trx('courseFolder').where({ parentId: folder.id }).update({ parentId: folder.parentId });
    await trx('courseFolder').where({ id: folder.id }).del();
  });
  response.success({});
};

// [claude comment] direction -1 swaps the folder with its left neighbour among the folders in the same row, 1 with its right one, skipping "Books"; positions are renumbered 0..n-1 on the way
const moveFolder = async (request, response) => {
  const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
  const direction = request.body['direction'] === -1 ? -1 : 1;
  const siblings = knex('courseFolder').where({ userId: request.currentUser.id });
  const folders = await (folder.parentId ? siblings.where({ parentId: folder.parentId }) : siblings.whereNull('parentId')).orderBy(['position', 'createdAt']);
  const ids = folders.map((f) => f.id);
  const index = ids.indexOf(folder.id);
  let otherIndex = index + direction;
  while (otherIndex >= 0 && otherIndex < ids.length && ifBooksFolder(folders[otherIndex])) otherIndex += direction;
  if (!ifBooksFolder(folder) && otherIndex >= 0 && otherIndex < ids.length) {
    [ids[index], ids[otherIndex]] = [ids[otherIndex], ids[index]];
  }
  await knex.transaction(async (trx) => {
    for (const [position, id] of ids.entries()) {
      await trx('courseFolder').where({ id }).update({ position });
    }
  });
  response.success({ folderIds: ids });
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
  getMyCourseFolders, createFolder, renameFolder, deleteFolder, moveFolder, placeCourses
};
