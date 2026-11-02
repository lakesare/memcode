import folderTree from '../../components/FolderTabs/folderTree.js';

// [claude comment] what PdfApi does on the server, done to the reader's saved copy (services/offline/readerCache.js) - so a change made offline shows at once, and a fresh copy from the server gets the changes still waiting in the queue; free of IndexedDB and the api, so tests/readerChanges.test.js can run it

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

// [claude comment] as movePdf on the server: on top of the folder's books, or where it was when the folder has none
const topPositionIn = (pdfs, folderId, pdf) => {
  const positions = pdfs.filter((p) => p.id !== pdf.id && (p.folderId ? p.folderId : null) === folderId).map((p) => p.position);
  return positions.length ? Math.max(...positions) + 1 : pdf.position;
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
      return pdfs.map((pdf) => (pdf.id === body.pdfId ? { ...pdf, folderId, position: topPositionIn(pdfs, folderId, pdf) } : pdf));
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
      return result ? [...pdfs.filter((pdf) => pdf.id !== result.id), { ...result, position: topPositionIn(pdfs, result.folderId ? result.folderId : null, result) }] : pdfs;
    default:
      return pdfs;
  }
};

// [claude comment] the folders (getMyFolders), in the order of their tabs - result is the folder made locally for 'createFolder'
const changeGetMyFolders = (folders, method, body, result) => {
  switch (method) {
    case 'createFolder':
      return result ? [...folders.filter((f) => f.id !== result.id), result] : folders;
    case 'renameFolder':
      return folders.map((f) => (f.id === body.folderId ? { ...f, name: body.name } : f));
    case 'moveFolder':
      return folderTree.swapWithNeighbour(folders, body.folderId, body.direction === -1 ? -1 : 1, folderTree.ifTopLevelNamed('Articles'));
    case 'nestFolder':
      return folderTree.nestedInto(folders, body.folderId, body.parentId ? body.parentId : null, body.beforeFolderId ? body.beforeFolderId : null);
    case 'deleteFolder':
      return folderTree.withoutFolder(folders, body.folderId).folders;
    default:
      return folders;
  }
};

export default { changeGetPdf, changeGetMyPdfs, changeGetMyFolders };
