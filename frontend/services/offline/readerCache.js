import api from '~/api';
import jwtToUserObject from '~/services/jwtToUserObject';
import storage from './storage';
import withOfflineFallback from './withOfflineFallback';
import tempIds from './tempIds';
import readerChanges from './readerChanges';

// [claude comment] the reader's (/books) copy of what the server last sent - the book list, the folders, and each book opened on this device with its marks - kept in its own database, so it doesn't depend on the courses' offline download; keys are 'getMyPdfs', 'getMyFolders' and 'getPdf:<pdfId>', stored per user
const dbName = 'memcode-reader';

let dbPromise = null;

const openDb = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('responses');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
};

const userKeyOf = (key) => {
  const user = jwtToUserObject(localStorage.getItem('jwt'));
  return user ? `${user.id}:${key}` : null;
};

const transact = (mode, useStore) =>
  openDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction('responses', mode);
    const request = useStore(transaction.objectStore('responses'));
    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  }));

// [claude comment] the book list and the folders also kept in memory, so the library can be drawn at once when it opens again
const inMemory = new Map();
const remember = (userKey, value) => {
  if (value !== undefined && /:getMy(Pdfs|Folders)$/.test(userKey)) inMemory.set(userKey, value);
};

const get = (key) => {
  const userKey = userKeyOf(key);
  return userKey ? transact('readonly', (store) => store.get(userKey)).then((value) => { remember(userKey, value); return value; }) : Promise.resolve(undefined);
};

const put = (key, value) => {
  const userKey = userKeyOf(key);
  if (userKey) remember(userKey, value);
  return userKey ? transact('readwrite', (store) => store.put(value, userKey)) : Promise.resolve();
};

// [claude comment] read and write in one transaction, so marks made at once can't overwrite each other - does nothing if the key isn't saved
const update = (key, change) => {
  const userKey = userKeyOf(key);
  return userKey ?
    transact('readwrite', (store) => {
      const request = store.get(userKey);
      request.onsuccess = () => {
        if (request.result !== undefined) {
          const changed = change(request.result);
          remember(userKey, changed);
          store.put(changed, userKey);
        }
      };
    }) :
    Promise.resolve();
};

// ___changes
const { changeGetPdf, changeGetMyPdfs, changeGetMyFolders } = readerChanges;

// [claude comment] a reader change made through offlineApi shows up in the saved copy at once, so the book (and the list) opens with it even before the server has it; result is what the server answered, or what was made up locally while it can't be reached
const applyChange = async (method, body, pdfId, result) => {
  try {
    // [claude comment] a deleted folder's books move into the folder it was in - read before the folder is gone
    const folders = method === 'deleteFolder' ? await get('getMyFolders') : null;
    const deletedFolder = folders ? folders.find((f) => f.id === body.folderId) : null;
    const listResult = method === 'deleteFolder' ? { parentId: deletedFolder && deletedFolder.parentId ? deletedFolder.parentId : null } : result;
    if (method === 'upload' || method === 'fromLink') {
      await put(`getPdf:${result.id}`, { pdf: result, highlights: [], bookmarks: [], flashcards: [] });
    }
    await Promise.all([
      pdfId !== undefined && pdfId !== null ? update(`getPdf:${pdfId}`, (payload) => changeGetPdf(payload, method, body, result)) : null,
      update('getMyPdfs', (pdfs) => changeGetMyPdfs(pdfs, method, body, listResult)),
      update('getMyFolders', (current) => changeGetMyFolders(current, method, body, result))
    ]);
  } catch (error) {
    console.error('Saving a reader change on this device:', error);
  }
};

// [claude comment] after a sync: the ids the server gave to books, folders and flashcards made offline replace the temporary ones, in the keys ('getPdf:-1791…') and inside what's saved
const replaceTempIds = (idMap) => {
  inMemory.clear();
  return transact('readwrite', (store) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const key = cursor.key;
      const newKey = tempIds.replaceTempIdsInString(key, idMap);
      const newValue = tempIds.replaceTempIds(cursor.value, idMap);
      if (newKey !== key) {
        store.delete(key);
        store.put(newValue, newKey);
      } else if (newValue !== cursor.value) {
        cursor.update(newValue);
      }
      cursor.continue();
    };
  }).catch(() => {});
};

// [claude comment] changes still waiting in the queue are missing from what the server sends - they're put on top, so a fresh copy never hides them
const withQueuedChanges = async (payload, changePayload) => {
  const changes = await storage.getQueuedChanges().catch(() => []);
  return changes
    .filter((change) => change.controller === 'PdfApi')
    .reduce((current, change) => changePayload(current, change.method, change.body, undefined), payload);
};

// ___reading
// [claude comment] the server's answer when it gives one (saved for next time), the saved copy when it can't be reached
const fetchOrRead = (key, apiCall, changePayload) =>
  withOfflineFallback(
    () => {},
    (dispatch) => apiCall(dispatch).then(async (payload) => {
      const current = await withQueuedChanges(payload, changePayload);
      put(key, current).catch(() => {});
      return current;
    }),
    () => get(key).catch(() => undefined)
  );

// [claude comment] a book added offline (a temporary id) is only on this device until it's uploaded
const getPdf = (pdfId) =>
  tempIds.isTempId(Number(pdfId)) ?
    withOfflineFallback(() => {}, null, () => get(`getPdf:${pdfId}`), { ifOnlyOffline: true }) :
    fetchOrRead(`getPdf:${pdfId}`, (dispatch) => api.get.PdfApi.getPdf(dispatch, { pdfId }), changeGetPdf);

// [claude comment] what's saved on this device, without asking the server - undefined when nothing is
const getSaved = (key) => get(key).catch(() => undefined);

const getSavedInMemory = (key) => inMemory.get(userKeyOf(key));

const getMyPdfs = () =>
  fetchOrRead('getMyPdfs', (dispatch) => api.get.PdfApi.getMyPdfs(dispatch, {}), changeGetMyPdfs);

const getMyFolders = () =>
  fetchOrRead('getMyFolders', (dispatch) => api.get.PdfApi.getMyFolders(dispatch, {}), changeGetMyFolders);

export default { applyChange, replaceTempIds, getPdf, getMyPdfs, getMyFolders, getSaved, getSavedInMemory };
