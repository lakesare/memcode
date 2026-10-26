import knex from '#~/db/knex.js';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import awsS3 from '#~/services/awsS3.js';
import { mustBeAuthenticated } from '#~/services/auth.js';
import bookCluesOf from '#~/services/bookClues.js';
import nameBooks, { bookNameFormatOf } from '#~/services/nameBooks.js';
import suggestFlashcards from '#~/services/suggestFlashcards.js';
import { placeInBooksFolder } from '#~/api/CourseFolderApi/index.js';
import createPuil from '#~/api/ProblemUserIsLearningApi/services/createPuil.js';
import { mustOwnPdf, mustOwnBookmark } from './mustOwnPdf.js';

const getMyPdfs = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);

  const pdfs = await knex('pdf')
    .where({ userId: request.currentUser.id })
    .select('pdf.*')
    .select(knex.raw(`(SELECT count(*)::int FROM pdf_bookmark b WHERE b.pdf_id = pdf.id AND b.archived_at IS NULL) AS n_of_bookmarks`))
    .select(knex.raw(`(SELECT count(*)::int FROM pdf_flashcard f WHERE f.pdf_id = pdf.id) AS n_of_flashcards`))
    .orderBy([{ column: 'position', order: 'desc' }, { column: 'id', order: 'desc' }]);

  response.success(pdfs);
};

const getPdf = async (request, response) => {
  const pdf = await mustOwnPdf(request.body['pdfId'], request.currentUser);

  const highlights = await knex('pdfHighlight').where({ pdfId: pdf.id }).orderBy('createdAt');
  const bookmarks = await knex('pdfBookmark').where({ pdfId: pdf.id }).whereNull('archivedAt').orderBy(['page', 'y']);
  const flashcards = await knex('pdfFlashcard').where({ pdfId: pdf.id }).orderBy('createdAt');

  response.success({ pdf, highlights, bookmarks, flashcards });
};

const updatePdf = async (request, response) => {
  const pdf = await mustOwnPdf(request.body['pdfId'], request.currentUser);
  const changes = {};
  ['title', 'currentPage', 'currentY', 'nOfPages', 'viewedPage'].forEach((key) => {
    if (request.body[key] !== undefined) changes[key] = request.body[key];
  });
  if (request.body['pageColors'] !== undefined) changes.pageColors = JSON.stringify(request.body['pageColors']);
  if (request.body['currentAnchor'] !== undefined) changes.currentAnchor = JSON.stringify(request.body['currentAnchor']);
  // [claude comment] a title set by hand is the user's choice, so it's never offered for renaming again; one from "Book name format" carries its format
  if (request.body['title'] !== undefined || request.body['namedFormat'] !== undefined) changes.namedFormat = request.body['namedFormat'] ? String(request.body['namedFormat']).slice(0, 300) : 'manual';
  if (request.body['opened']) changes.lastOpenedAt = new Date();

  const updated = (await knex('pdf').where({ id: pdf.id }).update(changes).returning('*'))[0];
  response.success(updated);
};

const deletePdf = async (request, response) => {
  const pdf = await mustOwnPdf(request.body['pdfId'], request.currentUser);
  await knex('pdf').where({ id: pdf.id }).del();
  await awsS3.send(new DeleteObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: pdf.s3Key }));
  response.success({});
};

const createHighlight = async (request, response) => {
  const { id, pdfId, page, color, width, points } = request.body;
  await mustOwnPdf(pdfId, request.currentUser);
  const bookmark = request.body['bookmarkId'] ? await knex('pdfBookmark').where({ id: request.body['bookmarkId'], pdfId }).first() : null;
  const highlight = (await knex('pdfHighlight')
    .insert({ id, pdfId, page, color, width, points: JSON.stringify(points), bookmarkId: bookmark ? bookmark.id : null, anchor: request.body['anchor'] ? JSON.stringify(request.body['anchor']) : null })
    .onConflict('id').ignore()
    .returning('*')
  )[0];
  response.success(highlight || {});
};

const deleteHighlight = async (request, response) => {
  const highlight = await knex('pdfHighlight').where({ id: request.body['highlightId'] }).first();
  if (highlight) {
    await mustOwnPdf(highlight.pdfId, request.currentUser);
    await knex('pdfHighlight').where({ id: highlight.id }).del();
  }
  response.success({});
};

const createBookmark = async (request, response) => {
  const { id, pdfId, page, y, highlightIds } = request.body;
  await mustOwnPdf(pdfId, request.currentUser);
  const bookmark = (await knex('pdfBookmark')
    .insert({ id, pdfId, page, y, anchor: request.body['anchor'] ? JSON.stringify(request.body['anchor']) : null })
    .onConflict('id').ignore()
    .returning('*')
  )[0];
  if (highlightIds && highlightIds.length > 0) {
    await knex('pdfHighlight').where({ pdfId }).whereIn('id', highlightIds).update({ bookmarkId: id });
  }
  response.success(bookmark || {});
};

// [claude comment] "again" - see it tomorrow, "good" - stretch the interval, "understood" - the bookmark comes out of the book
const removeBookmark = async (request, response) => {
  const bookmark = await mustOwnBookmark(request.body['bookmarkId'], request.currentUser);
  await knex('pdfBookmark').where({ id: bookmark.id }).update({ archivedAt: new Date() });
  response.success({});
};

// [claude comment] for undoing "Remove bookmark"
const restoreBookmark = async (request, response) => {
  const bookmark = await mustOwnBookmark(request.body['bookmarkId'], request.currentUser);
  await knex('pdfBookmark').where({ id: bookmark.id }).update({ archivedAt: null });
  response.success({});
};

// [claude comment] for undoing making a bookmark - gone completely, its strokes become plain strokes again
const deleteBookmark = async (request, response) => {
  const bookmark = await knex('pdfBookmark').where({ id: request.body['bookmarkId'] }).first();
  if (bookmark) {
    await mustOwnPdf(bookmark.pdfId, request.currentUser);
    await knex('pdfBookmark').where({ id: bookmark.id }).del();
  }
  response.success({});
};

const setBookmarkRegion = async (request, response) => {
  const bookmark = await mustOwnBookmark(request.body['bookmarkId'], request.currentUser);
  // [claude comment] null clears the stretched band (when undoing the first stretch)
  if (request.body['regionTop'] === null) {
    await knex('pdfBookmark').where({ id: bookmark.id }).update({ regionTop: null, regionBottom: null, ...(request.body['anchor'] ? { anchor: JSON.stringify(request.body['anchor']) } : {}) });
    response.success({});
    return;
  }
  const regionTop = Number(request.body['regionTop']);
  const regionBottom = Number(request.body['regionBottom']);
  if (!(regionTop >= 0 && regionBottom <= 1 && regionTop < regionBottom)) {
    response.validation(['The bookmarked part must lie within the page']);
  } else {
    await knex('pdfBookmark').where({ id: bookmark.id }).update({ regionTop, regionBottom, ...(request.body['anchor'] ? { anchor: JSON.stringify(request.body['anchor']) } : {}) });
    response.success({});
  }
};

// [claude comment] body: { pdfId, highlights: [{ id, anchor }], bookmarks: [{ id, anchor }], currentAnchor, pageColors } - an epub's marks tied to its text, saved once when they were made before marks were stored that way
const setAnchors = async (request, response) => {
  const pdf = await mustOwnPdf(request.body['pdfId'], request.currentUser);
  await knex.transaction(async (trx) => {
    for (const { id, anchor } of request.body['highlights'] || []) {
      await trx('pdfHighlight').where({ id, pdfId: pdf.id }).update({ anchor: JSON.stringify(anchor) });
    }
    for (const { id, anchor } of request.body['bookmarks'] || []) {
      await trx('pdfBookmark').where({ id, pdfId: pdf.id }).update({ anchor: JSON.stringify(anchor) });
    }
    const changes = {};
    if (request.body['currentAnchor']) changes.currentAnchor = JSON.stringify(request.body['currentAnchor']);
    if (request.body['pageColors']) changes.pageColors = JSON.stringify(request.body['pageColors']);
    if (Object.keys(changes).length) await trx('pdf').where({ id: pdf.id }).update(changes);
  });
  response.success({});
};

// ___titles
const getBookNameFormat = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  response.success({ format: await bookNameFormatOf(request.currentUser.id) });
};

const setBookNameFormat = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const format = String(request.body['format'] || '').trim().slice(0, 300);
  if (!format) {
    response.validation(['Please choose a format']);
  } else {
    await knex('user').where({ id: request.currentUser.id }).update({ bookNameFormat: format });
    response.success({ format });
  }
};

const BOOKS_PER_CLUES_REQUEST = 8;

// [claude comment] body: { pdfIds }, reads what a few of those books (ones not read before) say about themselves, small pieces straight from S3, and saves it; answers { nOfLeft } so the client asks again until it's 0
const collectBookClues = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const unread = () => knex('pdf').whereIn('id', request.body['pdfIds'] || []).where({ userId: request.currentUser.id }).whereNull('clues');
  const pdfs = await unread().limit(BOOKS_PER_CLUES_REQUEST);
  await Promise.all(pdfs.map(async (pdf) => {
    const clues = await bookCluesOf(pdf).catch((error) => { console.error(`Clues of pdf ${pdf.id}:`, error.message); return ''; });
    await knex('pdf').where({ id: pdf.id }).update({ clues });
  }));
  const [{ count }] = await unread().count();
  response.success({ nOfLeft: Number(count) });
};

// [claude comment] body: { format, pdfIds, ifSearching }, every book is named from its title and saved clues; with ifSearching the model may also search the web; answers { books: [{ id, title, ifSure, ifComplete }] }

const suggestBookTitles = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const format = String(request.body['format'] || '').slice(0, 300);
  const ifSearching = request.body['ifSearching'] === true || request.body['ifSearching'] === 'true';
  const pdfs = await knex('pdf').whereIn('id', (request.body['pdfIds'] || []).slice(0, 200)).where({ userId: request.currentUser.id }).select('id', 'title', 'clues');
  const input = pdfs.map((pdf) => ({ id: pdf.id, title: pdf.title, ...(pdf.clues ? { clues: pdf.clues } : {}) }));
  response.success({ books: input.length === 0 ? [] : await nameBooks(input, format, ifSearching) });
};

// ___flashcards
// [claude comment] body: { pdfId, marked, passage }, answers { flashcards: [problem] } - 3 different cards for what the marked words mean in that passage
const suggestBookFlashcards = async (request, response) => {
  const pdf = await mustOwnPdf(request.body['pdfId'], request.currentUser);
  const marked = String(request.body['marked'] || '').trim().slice(0, 300);
  const passage = String(request.body['passage'] || '').trim().slice(0, 2000);
  if (!marked) {
    response.validation(['Nothing is marked']);
  } else {
    response.success({ flashcards: await suggestFlashcards({ bookTitle: pdf.title, marked, passage }) });
  }
};

const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// [claude comment] the course's description links back to the book, which opens in the reader
const courseDescriptionOf = (pdf) => `<p>Flashcards from <a href="/books/${pdf.id}">${escapeHtml(pdf.title)}</a>.</p>`;

// [claude comment] the book's own course, made (and added to the courses being learned) the first time a flashcard is added from it; a book course made before it got the link gets it now, unless its description was written by hand
const courseOfPdf = async (trx, pdf) => {
  const existing = pdf.courseId && await trx('course').where({ id: pdf.courseId, userId: pdf.userId }).first();
  if (existing) {
    if (!existing.description) await trx('course').where({ id: existing.id }).update({ description: courseDescriptionOf(pdf) });
    return existing;
  } else {
    const course = (await trx('course')
      .insert({ title: pdf.title.length >= 2 ? pdf.title : `${pdf.title} (book)`, description: courseDescriptionOf(pdf), ifPublic: false, userId: pdf.userId })
      .returning('*'))[0];
    await trx('courseUserIsLearning').insert({ courseId: course.id, userId: pdf.userId, active: true });
    await trx('pdf').where({ id: pdf.id }).update({ courseId: course.id });
    await placeInBooksFolder(trx, pdf.userId, course.id);
    return course;
  }
};

// [claude comment] body: { pdfId, problem: { type, content }, place: { marked, page, y, anchor } }, answers { course: { id, title }, flashcard } - place is where in the book the card came from, for "All flashcards"
const addBookFlashcard = async (request, response) => {
  const pdf = await mustOwnPdf(request.body['pdfId'], request.currentUser);
  const problem = request.body['problem'] || {};
  if (!['inlinedAnswers', 'separateAnswer'].includes(problem.type) || !problem.content) {
    response.validation(['This flashcard is not in a format memcode knows']);
  } else {
    const result = await knex.transaction(async (trx) => {
      const course = await courseOfPdf(trx, pdf);
      const maxPosition = await trx('problem').where({ courseId: course.id }).max('position as maxPosition').first();
      const created = (await trx('problem')
        .insert({ type: problem.type, content: problem.content, courseId: course.id, position: (maxPosition && maxPosition.maxPosition ? maxPosition.maxPosition : 0) + 1 })
        .returning('*'))[0];
      const place = request.body['place'] || {};
      const flashcard = (await trx('pdfFlashcard')
        .insert({
          pdfId: pdf.id, problemId: created.id, marked: String(place.marked || '').slice(0, 300),
          page: Number(place.page) || 1, y: Number(place.y) || 0, anchor: place.anchor ? JSON.stringify(place.anchor) : null
        })
        .returning('*'))[0];
      return { course: { id: course.id, title: course.title }, flashcard };
    });
    // [claude comment] picking a suggested flashcard means having learned it, so it goes straight into the reviews
    await createPuil(result.flashcard.problemId, request.currentUser.id, { ifIgnored: false });
    response.success(result);
  }
};

// ___folders
const mustOwnFolder = async (folderId, currentUser) => {
  await mustBeAuthenticated(currentUser);
  const folder = await knex('pdfFolder').where({ id: folderId }).first();
  if (!folder || folder.userId !== currentUser.id) {
    const error = new Error('Folder not found');
    error.status = 404;
    throw error;
  }
  return folder;
};

const getMyFolders = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const folders = await knex('pdfFolder').where({ userId: request.currentUser.id }).orderBy(['position', 'createdAt']);
  response.success(folders);
};

// [claude comment] body: { name, parentId } - parentId nests the new folder in that one, it goes last among its siblings
const createFolder = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const name = (request.body['name'] || '').trim();
  if (!name) return response.validation(['Folder name is required']);
  const parentId = request.body['parentId'] ? (await mustOwnFolder(request.body['parentId'], request.currentUser)).id : null;
  const siblings = knex('pdfFolder').where({ userId: request.currentUser.id });
  const last = await (parentId ? siblings.where({ parentId }) : siblings.whereNull('parentId')).max('position as maxPosition').first();
  const position = last && last.maxPosition !== null ? last.maxPosition + 1 : 0;
  const folder = (await knex('pdfFolder').insert({ userId: request.currentUser.id, name, parentId, position }).returning('*'))[0];
  response.success(folder);
};

const renameFolder = async (request, response) => {
  const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
  const name = (request.body['name'] || '').trim();
  if (!name) return response.validation(['Folder name is required']);
  const updated = (await knex('pdfFolder').where({ id: folder.id }).update({ name }).returning('*'))[0];
  response.success(updated);
};

// [claude comment] the books and folders inside move up into the folder it was in (or to "All" and the top level)
const deleteFolder = async (request, response) => {
  const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
  await knex.transaction(async (trx) => {
    await trx('pdf').where({ folderId: folder.id }).update({ folderId: folder.parentId });
    await trx('pdfFolder').where({ parentId: folder.id }).update({ parentId: folder.parentId });
    await trx('pdfFolder').where({ id: folder.id }).del();
  });
  response.success({});
};


// [claude comment] direction -1 swaps the folder with its left neighbour among the folders in the same row, 1 with its right one; positions are renumbered 0..n-1 on the way
const moveFolder = async (request, response) => {
  const folder = await mustOwnFolder(request.body['folderId'], request.currentUser);
  const direction = request.body['direction'] === -1 ? -1 : 1;
  const siblings = knex('pdfFolder').where({ userId: request.currentUser.id });
  const folders = await (folder.parentId ? siblings.where({ parentId: folder.parentId }) : siblings.whereNull('parentId')).orderBy(['position', 'createdAt']);
  const ids = folders.map((f) => f.id);
  const index = ids.indexOf(folder.id);
  // [claude comment] the "Articles" folder is shown on its own on the right, so moving skips over it
  const ifArticles = (f) => !f.parentId && f.name.trim().toLowerCase() === 'articles';
  let otherIndex = index + direction;
  while (otherIndex >= 0 && otherIndex < ids.length && ifArticles(folders[otherIndex])) otherIndex += direction;
  if (!ifArticles(folder) && otherIndex >= 0 && otherIndex < ids.length) {
    [ids[index], ids[otherIndex]] = [ids[otherIndex], ids[index]];
  }
  await knex.transaction(async (trx) => {
    for (const [position, id] of ids.entries()) {
      await trx('pdfFolder').where({ id }).update({ position });
    }
  });
  response.success({ folderIds: ids });
};

// [claude comment] body: { pdfId, position } - the client picks a position between the two books it was dropped between
const setPdfPosition = async (request, response) => {
  const pdf = await mustOwnPdf(request.body['pdfId'], request.currentUser);
  const position = Number(request.body['position']);
  if (!Number.isFinite(position)) {
    response.validation(['Position must be a number']);
  } else {
    await knex('pdf').where({ id: pdf.id }).update({ position });
    response.success({ position });
  }
};

// [claude comment] a book moved into a folder goes on top of that folder's books
const movePdf = async (request, response) => {
  const pdf = await mustOwnPdf(request.body['pdfId'], request.currentUser);
  const folderId = request.body['folderId'] || null;
  if (folderId) await mustOwnFolder(folderId, request.currentUser);
  const inFolder = knex('pdf').where({ userId: request.currentUser.id }).whereNot({ id: pdf.id });
  const top = await (folderId ? inFolder.where({ folderId }) : inFolder.whereNull('folderId')).max('position as maxPosition').first();
  const position = top && top.maxPosition !== null ? top.maxPosition + 1 : pdf.position;
  const updated = (await knex('pdf').where({ id: pdf.id }).update({ folderId, position }).returning('*'))[0];
  response.success(updated);
};

export default {
  getMyFolders, createFolder, renameFolder, deleteFolder, moveFolder, movePdf, setPdfPosition,
  getMyPdfs, getPdf, updatePdf, deletePdf,
  createHighlight, deleteHighlight,
  createBookmark, removeBookmark, restoreBookmark, deleteBookmark, setBookmarkRegion, setAnchors,
  collectBookClues, suggestBookTitles, getBookNameFormat, setBookNameFormat,
  suggestBookFlashcards, addBookFlashcard
};
