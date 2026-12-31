import knex from '#~/db/knex.js';
import { mustBeAuthenticated } from '#~/services/auth.js';

// [claude comment] the folders of the courses on the user page (courseFolder, pinned "Books") and of /books (pdfFolder, no pinned folder) - nested by parentId, ordered by position among the folders of one row; the pinned top-level folder is shown on the right and keeps out of the moving; moveContentsUp(trx, folder) moves what's in a deleted folder into the folder it was in
const folderApi = ({ table, pinnedName, moveContentsUp }) => {
  const ifPinned = (folder) => !!pinnedName && !folder.parentId && folder.name.trim().toLowerCase() === pinnedName.toLowerCase();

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

  // [claude comment] body: { folderId, parentId, beforeFolderId } - the folder, with what's in it and the folders nested in it, goes into the row in parentId (null for the top row), before beforeFolderId or at the end; the pinned folder neither moves nor holds folders, and a folder can't go into itself or a folder nested in it
  const nestFolder = async (request, response) => {
    const userId = request.currentUser && request.currentUser.id;
    const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
    const parent = request.body['parentId'] ? await mustOwnFolder(request.body['parentId'], request.currentUser) : null;
    if (ifPinned(folder) || (parent && ifPinned(parent))) return response.validation([`The folder "${pinnedName}" stays in the top row and holds no folders`]);
    for (let ancestor = parent; ancestor; ancestor = ancestor.parentId ? await knex(table).where({ id: ancestor.parentId }).first() : null) {
      if (ancestor.id === folder.id) return response.validation(['A folder can\'t go into itself or a folder nested in it']);
    }
    const parentId = parent ? parent.id : null;
    const row = knex(table).where({ userId });
    const ids = (await (parentId ? row.where({ parentId }) : row.whereNull('parentId')).orderBy(['position', 'createdAt']))
      .map((f) => f.id)
      .filter((id) => id !== folder.id);
    const beforeIndex = ids.indexOf(parseInt(request.body['beforeFolderId']));
    ids.splice(beforeIndex === -1 ? ids.length : beforeIndex, 0, folder.id);
    await knex.transaction(async (trx) => {
      await trx(table).where({ id: folder.id }).update({ parentId });
      for (const [position, id] of ids.entries()) {
        await trx(table).where({ id }).update({ position });
      }
    });
    response.success({});
  };

  return { mustOwnFolder, pinnedFolderIdOf, findOrCreateFolder, getMyFolders, createFolder, renameFolder, deleteFolder, moveFolder, nestFolder };
};

export default folderApi;
