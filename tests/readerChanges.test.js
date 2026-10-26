import test from 'node:test';
import assert from 'node:assert/strict';

import readerChanges from '../frontend/services/offline/readerChanges.js';

const { changeGetPdf, changeGetMyPdfs, changeGetMyFolders } = readerChanges;

// [claude comment] a getPdf payload as the server sends it: book 7 with one stroke that belongs to bookmark b1
const bookPayload = () => ({
  pdf: { id: 7, title: 'Gut', currentPage: 1, currentY: 0, viewedPage: 1, courseId: null },
  highlights: [{ id: 'h1', pdfId: 7, page: 3, bookmarkId: 'b1', anchor: null }],
  bookmarks: [{ id: 'b1', pdfId: 7, page: 3, y: 0.2, anchor: null, regionTop: null, regionBottom: null, archivedAt: null }],
  flashcards: []
});

test('getPdf - a stroke is added once, also when the same change is applied twice', () => {
  const highlight = { id: 'h2', pdfId: 7, page: 4, color: 'red', width: 0.01, points: [[0, 0]] };
  const once = changeGetPdf(bookPayload(), 'createHighlight', highlight);
  const twice = changeGetPdf(once, 'createHighlight', highlight);
  assert.deepEqual(twice.highlights.map((h) => h.id), ['h1', 'h2']);
  assert.equal(twice.highlights[1].bookmarkId, null);
});

test('getPdf - a change about another book leaves the payload as it is', () => {
  const payload = bookPayload();
  assert.equal(changeGetPdf(payload, 'createHighlight', { id: 'h9', pdfId: 8, page: 1 }), payload);
  assert.equal(changeGetPdf(payload, 'updatePdf', { pdfId: 8, viewedPage: 50 }), payload);
});

test('getPdf - a new bookmark takes over its strokes, deleting it gives them back', () => {
  const withStroke = changeGetPdf(bookPayload(), 'createHighlight', { id: 'h2', pdfId: 7, page: 5 });
  const bookmarked = changeGetPdf(withStroke, 'createBookmark', { id: 'b2', pdfId: 7, page: 5, y: 0.4, highlightIds: ['h2'] });
  assert.equal(bookmarked.bookmarks.find((b) => b.id === 'b2').archivedAt, null);
  assert.equal(bookmarked.highlights.find((h) => h.id === 'h2').bookmarkId, 'b2');

  const deleted = changeGetPdf(bookmarked, 'deleteBookmark', { bookmarkId: 'b2' });
  assert.equal(deleted.bookmarks.some((b) => b.id === 'b2'), false);
  assert.equal(deleted.highlights.find((h) => h.id === 'h2').bookmarkId, null);
});

test('getPdf - a removed bookmark comes back with "Undo"', () => {
  const removed = changeGetPdf(bookPayload(), 'removeBookmark', { bookmarkId: 'b1' });
  assert.deepEqual(removed.bookmarks, []);
  const restored = changeGetPdf(removed, 'restoreBookmark', { bookmarkId: 'b1' });
  assert.deepEqual(restored.bookmarks.map((b) => b.id), ['b1']);
  assert.deepEqual(restored.removedBookmarks, []);
});

test('getPdf - a stretched bookmark band, and clearing it with regionTop null', () => {
  const stretched = changeGetPdf(bookPayload(), 'setBookmarkRegion', { bookmarkId: 'b1', regionTop: 0.1, regionBottom: 0.5 });
  assert.deepEqual([stretched.bookmarks[0].regionTop, stretched.bookmarks[0].regionBottom], [0.1, 0.5]);
  const cleared = changeGetPdf(stretched, 'setBookmarkRegion', { bookmarkId: 'b1', regionTop: null, regionBottom: 0.5 });
  assert.deepEqual([cleared.bookmarks[0].regionTop, cleared.bookmarks[0].regionBottom], [null, null]);
});

test('getPdf - updatePdf takes only the fields the server saves', () => {
  const updated = changeGetPdf(bookPayload(), 'updatePdf', { pdfId: 7, viewedPage: 12, opened: true, s3Key: 'nope' });
  assert.equal(updated.pdf.viewedPage, 12);
  assert.equal(updated.pdf.opened, undefined);
  assert.equal(updated.pdf.s3Key, undefined);
});

test('getPdf - a flashcard added offline shows in the book, and the book gets its course', () => {
  const body = { pdfId: 7, place: { marked: 'gut' } };
  assert.equal(changeGetPdf(bookPayload(), 'addBookFlashcard', body, undefined).flashcards.length, 0);
  const result = { course: { id: -5, title: 'Gut' }, flashcard: { id: -6, pdfId: 7, problemId: -7, marked: 'gut' } };
  const added = changeGetPdf(bookPayload(), 'addBookFlashcard', body, result);
  assert.deepEqual(added.flashcards.map((f) => f.id), [-6]);
  assert.equal(added.pdf.courseId, -5);
});

test('getPdf - setAnchors ties the marks and the reading position to the text', () => {
  const anchor = { c: 2, s: 10, e: 20 };
  const anchored = changeGetPdf(bookPayload(), 'setAnchors', { pdfId: 7, highlights: [{ id: 'h1', anchor }], bookmarks: [], currentAnchor: { c: 1, o: 0 } });
  assert.deepEqual(anchored.highlights[0].anchor, anchor);
  assert.equal(anchored.bookmarks[0].anchor, null);
  assert.deepEqual(anchored.pdf.currentAnchor, { c: 1, o: 0 });
});

// [claude comment] the book list: 1 and 2 in folder 10, 3 in no folder
const books = () => [
  { id: 1, folderId: 10, position: 5, title: 'A', namedFormat: null },
  { id: 2, folderId: 10, position: 9, title: 'B', namedFormat: null },
  { id: 3, folderId: null, position: 4, title: 'C', namedFormat: null }
];

test('getMyPdfs - a book moved into a folder lands on top of its books', () => {
  const moved = changeGetMyPdfs(books(), 'movePdf', { pdfId: 3, folderId: 10 });
  assert.deepEqual(moved.find((p) => p.id === 3), { id: 3, folderId: 10, position: 10, title: 'C', namedFormat: null });
});

test('getMyPdfs - a book moved into an empty folder keeps its position, as on the server', () => {
  const moved = changeGetMyPdfs(books(), 'movePdf', { pdfId: 1, folderId: 20 });
  assert.equal(moved.find((p) => p.id === 1).folderId, 20);
  assert.equal(moved.find((p) => p.id === 1).position, 5);
});

test('getMyPdfs - renaming by hand marks the title as manual, a book name format keeps its format', () => {
  assert.equal(changeGetMyPdfs(books(), 'updatePdf', { pdfId: 1, title: 'New' })[0].namedFormat, 'manual');
  assert.equal(changeGetMyPdfs(books(), 'updatePdf', { pdfId: 1, title: 'New', namedFormat: 'Title (Author)' })[0].namedFormat, 'Title (Author)');
  assert.equal(changeGetMyPdfs(books(), 'updatePdf', { pdfId: 1, viewedPage: 3 })[0].namedFormat, null);
});

test('getMyPdfs - deleting a book, and a book added offline', () => {
  assert.deepEqual(changeGetMyPdfs(books(), 'deletePdf', { pdfId: 2 }).map((p) => p.id), [1, 3]);
  const added = changeGetMyPdfs(books(), 'upload', { file: null }, { id: -1, folderId: null, position: 0, title: 'Offline' });
  assert.deepEqual(added.map((p) => p.id), [1, 2, 3, -1]);
  assert.equal(added.find((p) => p.id === -1).position, 5);
});

test('getMyPdfs - the books of a deleted folder go where the folder was', () => {
  const moved = changeGetMyPdfs(books(), 'deleteFolder', { folderId: 10 }, { parentId: 30 });
  assert.deepEqual(moved.map((p) => p.folderId), [30, 30, null]);
});

// [claude comment] Articles is pinned, so moving folders skips it
const libraryFolders = () => [
  { id: 10, name: 'Reading', parentId: null },
  { id: 11, name: 'Articles', parentId: null },
  { id: 12, name: 'Done', parentId: null },
  { id: 13, name: 'Novels', parentId: 10 }
];

test('getMyFolders - creating, renaming, moving past Articles and deleting folders', () => {
  const created = changeGetMyFolders(libraryFolders(), 'createFolder', { name: 'New' }, { id: -1, name: 'New', parentId: null });
  assert.deepEqual(created.map((f) => f.id), [10, 11, 12, 13, -1]);

  assert.equal(changeGetMyFolders(libraryFolders(), 'renameFolder', { folderId: 12, name: 'Read' })[2].name, 'Read');

  const moved = changeGetMyFolders(libraryFolders(), 'moveFolder', { folderId: 12, direction: -1 });
  assert.deepEqual(moved.map((f) => f.id), [12, 11, 10, 13]);

  const deleted = changeGetMyFolders(libraryFolders(), 'deleteFolder', { folderId: 10 });
  assert.deepEqual(deleted.map((f) => [f.id, f.parentId]), [[11, null], [12, null], [13, null]]);
});
