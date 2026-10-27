import knex from '#~/db/knex.js';
import { mustBeAuthenticated } from '#~/services/auth.js';

// [claude comment] the folders of the courses on the user page (courseFolder, pinned "Books") and of /books (pdfFolder, pinned "Articles") - nested by parentId, ordered by position among the folders of one row; the pinned top-level folder is shown on the right and keeps out of the moving; moveContentsUp(trx, folder) moves what's in a deleted folder into the folder it was in
const folderApi = ({ table, pinnedName, moveContentsUp }) => {
  const ifPinned = (folder) => !folder.parentId && folder.name.trim().toLowerCase() === pinnedName.toLowerCase();

  const mustOwnFolder = async (folderId, currentUser) => {
    await mustBeAuthenticated(currentUser);
    const folder = await knex(table).where({ id: folderId }).first();
    if (!folder || folder.userId !== currentUser.id) {
      const error = new Error('Folder not found');
      error.status = 404;
      throw error;
    }
    return folder;
  };

  // [claude comment] last among the folders in that row (parentId null for the top row)
  const nextPositionIn = async (db, userId, parentId) => {
    const row = db(table).where({ userId });
    const last = await (parentId ? row.where({ parentId }) : row.whereNull('parentId')).max('position as maxPosition').first();
    return last && last.maxPosition !== null ? last.maxPosition + 1 : 0;
  };

  // [claude comment] db is knex or a transaction; the folder is made the first time
  const pinnedFolderIdOf = async (db, userId) => {
    const existing = (await db(table).where({ userId }).whereNull('parentId').orderBy('id')).find(ifPinned);
    if (existing) {
      return existing.id;
    } else {
      return (await db(table).insert({ userId, name: pinnedName, position: await nextPositionIn(db, userId, null) }).returning('*'))[0].id;
    }
  };

  const findOrCreateFolder = async (db, userId, name, parentId) => {
    const row = db(table).where({ userId, name });
    const existing = await (parentId ? row.where({ parentId }) : row.whereNull('parentId')).orderBy('id').first();
    if (existing && !ifPinned(existing)) {
      return existing.id;
    } else {
      return (await db(table).insert({ userId, name, parentId, position: await nextPositionIn(db, userId, parentId) }).returning('*'))[0].id;
    }
  };

  const getMyFolders = (userId) =>
    knex(table).where({ userId }).orderBy(['position', 'createdAt']);

  // [claude comment] body: { name, parentId } - parentId nests the new folder in that one
  const createFolder = async (request, response) => {
    await mustBeAuthenticated(request.currentUser);
    const name = (request.body['name'] || '').trim();
    if (!name) return response.validation(['Folder name is required']);
    const parentId = request.body['parentId'] ? (await mustOwnFolder(request.body['parentId'], request.currentUser)).id : null;
    const position = await nextPositionIn(knex, request.currentUser.id, parentId);
    const folder = (await knex(table).insert({ userId: request.currentUser.id, name, parentId, position }).returning('*'))[0];
    response.success(folder);
  };

  const renameFolder = async (request, response) => {
    const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
    const name = (request.body['name'] || '').trim();
    if (!name) return response.validation(['Folder name is required']);
    const updated = (await knex(table).where({ id: folder.id }).update({ name }).returning('*'))[0];
    response.success(updated);
  };

  // [claude comment] what's inside, and the folders nested in it, move up into the folder it was in (or to "All" and the top row)
  const deleteFolder = async (request, response) => {
    const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
    await knex.transaction(async (trx) => {
      await moveContentsUp(trx, folder);
      await trx(table).where({ parentId: folder.id }).update({ parentId: folder.parentId });
      await trx(table).where({ id: folder.id }).del();
    });
    response.success({});
  };

  // [claude comment] direction -1 swaps the folder with its left neighbour in its row, 1 with its right one, skipping the pinned folder; positions are renumbered 0..n-1 on the way
  const moveFolder = async (request, response) => {
    const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
    const direction = request.body['direction'] === -1 ? -1 : 1;
    const row = knex(table).where({ userId: request.currentUser.id });
    const folders = await (folder.parentId ? row.where({ parentId: folder.parentId }) : row.whereNull('parentId')).orderBy(['position', 'createdAt']);
    const ids = folders.map((f) => f.id);
    const index = ids.indexOf(folder.id);
    let otherIndex = index + direction;
    while (otherIndex >= 0 && otherIndex < ids.length && ifPinned(folders[otherIndex])) otherIndex += direction;
    if (!ifPinned(folder) && otherIndex >= 0 && otherIndex < ids.length) {
      [ids[index], ids[otherIndex]] = [ids[otherIndex], ids[index]];
    }
    await knex.transaction(async (trx) => {
      for (const [position, id] of ids.entries()) {
        await trx(table).where({ id }).update({ position });
      }
    });
    response.success({});
  };

  return { mustOwnFolder, pinnedFolderIdOf, findOrCreateFolder, getMyFolders, createFolder, renameFolder, deleteFolder, moveFolder };
};

export default folderApi;
