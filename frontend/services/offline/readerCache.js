import api from '~/api';
import jwtToUserObject from '~/services/jwtToUserObject';
import storage from './storage';
import withOfflineFallback from './withOfflineFallback';
import tempIds from './tempIds';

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

const get = (key) => {
  const userKey = userKeyOf(key);
  return userKey ? transact('readonly', (store) => store.get(userKey)) : Promise.resolve(undefined);
};

const put = (key, value) => {
  const userKey = userKeyOf(key);
  return userKey ? transact('readwrite', (store) => store.put(value, userKey)) : Promise.resolve();
};

// [claude comment] read and write in one transaction, so marks made at once can't overwrite each other - does nothing if the key isn't saved
const update = (key, change) => {
  const userKey = userKeyOf(key);
  return userKey ?
    transact('readwrite', (store) => {
      const request = store.get(userKey);
      request.onsuccess = () => {
        if (request.result !== undefined) store.put(change(request.result), userKey);
      };
    }) :
    Promise.resolve();
};

// ___changes
const pdfFields = ['title', 'currentPage', 'currentY', 'nOfPages', 'viewedPage', 'pageColors', 'currentAnchor'];

const pickPdfFields = (body) => {
  const picked = {};
  pdfFields.forEach((field) => { if (body[field] !== undefined) picked[field] = body[field]; });
  return picked;
};

const withAnchors = (marks, anchored) => {
  const anchorById = new Map((anchored || []).map(({ id, anchor }) => [id, anchor]));
  return marks.map((mark) => (anchorById.has(mark.id) ? { ...mark, anchor: anchorById.get(mark.id) } : mark));
};

// [claude comment] what PdfApi does on the server with these bodies, done to a getPdf payload ({ pdf, highlights, bookmarks, flashcards }, plus removedBookmarks kept here for "Undo") - a change about another book leaves it as it is
const changeGetPdf = (payload, method, body, result) => {
  const ifThisPdf = body.pdfId === undefined || body.pdfId === payload.pdf.id;
  if (!ifThisPdf) return payload;
  const removedBookmarks = payload.removedBookmarks ? payload.removedBookmarks : [];
  switch (method) {
    case 'createHighlight':
      return { ...payload, highlights: [...payload.highlights.filter((h) => h.id !== body.id), { ...body, bookmarkId: body.bookmarkId ? body.bookmarkId : null, anchor: body.anchor ? body.anchor : null }] };
    case 'deleteHighlight':
      return { ...payload, highlights: payload.highlights.filter((h) => h.id !== body.highlightId) };
    case 'createBookmark': {
      const bookmark = { id: body.id, pdfId: body.pdfId, page: body.page, y: body.y, anchor: body.anchor ? body.anchor : null, regionTop: null, regionBottom: null, archivedAt: null };
      const highlightIds = body.highlightIds ? body.highlightIds : [];
      return {
        ...payload,
        bookmarks: [...payload.bookmarks.filter((b) => b.id !== body.id), bookmark],
        highlights: payload.highlights.map((h) => (highlightIds.includes(h.id) ? { ...h, bookmarkId: body.id } : h))
      };
    }
    case 'removeBookmark':
      return {
        ...payload,
        bookmarks: payload.bookmarks.filter((b) => b.id !== body.bookmarkId),
        removedBookmarks: [...removedBookmarks, ...payload.bookmarks.filter((b) => b.id === body.bookmarkId)]
      };
    case 'restoreBookmark':
      return {
        ...payload,
        bookmarks: [...payload.bookmarks, ...removedBookmarks.filter((b) => b.id === body.bookmarkId)],
        removedBookmarks: removedBookmarks.filter((b) => b.id !== body.bookmarkId)
      };
    case 'deleteBookmark':
      return {
        ...payload,
        bookmarks: payload.bookmarks.filter((b) => b.id !== body.bookmarkId),
        highlights: payload.highlights.map((h) => (h.bookmarkId === body.bookmarkId ? { ...h, bookmarkId: null } : h))
      };
    case 'setBookmarkRegion':
      return {
        ...payload,
        bookmarks: payload.bookmarks.map((b) => (b.id === body.bookmarkId ?
          { ...b, regionTop: body.regionTop === null ? null : body.regionTop, regionBottom: body.regionTop === null ? null : body.regionBottom, ...(body.anchor ? { anchor: body.anchor } : {}) } :
          b
        ))
      };
    case 'updatePdf':
      return { ...payload, pdf: { ...payload.pdf, ...pickPdfFields(body) } };
    case 'addBookFlashcard':
      return result ? { ...payload, flashcards: [...payload.flashcards, result.flashcard], pdf: { ...payload.pdf, courseId: result.course.id } } : payload;
    case 'setAnchors':
      return {
        ...payload,
        highlights: withAnchors(payload.highlights, body.highlights),
        bookmarks: withAnchors(payload.bookmarks, body.bookmarks),
        pdf: { ...payload.pdf, ...(body.currentAnchor ? { currentAnchor: body.currentAnchor } : {}), ...(body.pageColors ? { pageColors: body.pageColors } : {}) }
      };
    default:
      return payload;
  }
};

const topPositionIn = (pdfs, folderId, exceptPdfId) => {
  const positions = pdfs.filter((p) => p.id !== exceptPdfId && (p.folderId ? p.folderId : null) === folderId).map((p) => p.position);
  return positions.length ? Math.max(...positions) + 1 : 0;
};

// [claude comment] the book list (getMyPdfs) - result is the book made locally for 'upload' and 'fromLink'
const changeGetMyPdfs = (pdfs, method, body, result) => {
  switch (method) {
    case 'updatePdf':
      return pdfs.map((pdf) => (pdf.id === body.pdfId ?
        { ...pdf, ...pickPdfFields(body), ...(body.title !== undefined || body.namedFormat !== undefined ? { namedFormat: body.namedFormat ? body.namedFormat : 'manual' } : {}) } :
        pdf
      ));
    case 'movePdf': {
      const folderId = body.folderId ? body.folderId : null;
      return pdfs.map((pdf) => (pdf.id === body.pdfId ? { ...pdf, folderId, position: topPositionIn(pdfs, folderId, pdf.id) } : pdf));
    }
    case 'setPdfPosition':
      return pdfs.map((pdf) => (pdf.id === body.pdfId ? { ...pdf, position: body.position } : pdf));
    case 'deletePdf':
      return pdfs.filter((pdf) => pdf.id !== body.pdfId);
    case 'deleteFolder':
      return pdfs.map((pdf) => (pdf.folderId === body.folderId ? { ...pdf, folderId: result && result.parentId ? result.parentId : null } : pdf));
    case 'createBookmark':
      return pdfs.map((pdf) => (pdf.id === body.pdfId ? { ...pdf, nOfBookmarks: (pdf.nOfBookmarks ? pdf.nOfBookmarks : 0) + 1 } : pdf));
    case 'addBookFlashcard':
      return pdfs.map((pdf) => (pdf.id === body.pdfId ? { ...pdf, nOfFlashcards: (pdf.nOfFlashcards ? pdf.nOfFlashcards : 0) + 1, ...(result ? { courseId: result.course.id } : {}) } : pdf));
    case 'upload':
    case 'fromLink':
      return result ? [...pdfs.filter((pdf) => pdf.id !== result.id), { ...result, position: topPositionIn(pdfs, result.folderId ? result.folderId : null, result.id) }] : pdfs;
    default:
      return pdfs;
  }
};

const siblingsOf = (folders, folder) =>
  folders.filter((f) => (f.parentId ? f.parentId : null) === (folder.parentId ? folder.parentId : null));

// [claude comment] the folders (getMyFolders), in the order of their tabs - result is the folder made locally for 'createFolder'
const changeGetMyFolders = (folders, method, body, result) => {
  switch (method) {
    case 'createFolder':
      return result ? [...folders.filter((f) => f.id !== result.id), result] : folders;
    case 'renameFolder':
      return folders.map((f) => (f.id === body.folderId ? { ...f, name: body.name } : f));
    case 'moveFolder': {
      const folder = folders.find((f) => f.id === body.folderId);
      if (!folder) return folders;
      const ifArticles = (f) => !f.parentId && f.name.trim().toLowerCase() === 'articles';
      const siblings = siblingsOf(folders, folder).filter((f) => !ifArticles(f));
      const other = siblings[siblings.indexOf(folder) + (body.direction === -1 ? -1 : 1)];
      if (!other) return folders;
      const moved = [...folders];
      const index = moved.indexOf(folder);
      const otherIndex = moved.indexOf(other);
      [moved[index], moved[otherIndex]] = [moved[otherIndex], moved[index]];
      return moved;
    }
    case 'deleteFolder': {
      const folder = folders.find((f) => f.id === body.folderId);
      const parentId = folder && folder.parentId ? folder.parentId : null;
      return folders.filter((f) => f.id !== body.folderId).map((f) => (f.parentId === body.folderId ? { ...f, parentId } : f));
    }
    default:
      return folders;
  }
};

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
const replaceTempIds = (idMap) =>
  transact('readwrite', (store) => {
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

const getMyPdfs = () =>
  fetchOrRead('getMyPdfs', (dispatch) => api.get.PdfApi.getMyPdfs(dispatch, {}), changeGetMyPdfs);

const getMyFolders = () =>
  fetchOrRead('getMyFolders', (dispatch) => api.get.PdfApi.getMyFolders(dispatch, {}), changeGetMyFolders);

export default { applyChange, replaceTempIds, getPdf, getMyPdfs, getMyFolders };
