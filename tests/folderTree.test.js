import test from 'node:test';
import assert from 'node:assert/strict';

import folderTree from '../frontend/components/FolderTabs/folderTree.js';

const ifPinned = folderTree.ifTopLevelNamed('Books');

// [claude comment] Books is pinned (top level, kept on the right); University holds CGM and LP, CGM holds Graphs
const folders = [
  { id: 1, name: 'University', parentId: null },
  { id: 2, name: 'Books', parentId: null },
  { id: 3, name: 'German', parentId: null },
  { id: 4, name: 'CGM', parentId: 1 },
  { id: 5, name: 'LP', parentId: 1 },
  { id: 6, name: 'Graphs', parentId: 4 },
  { id: 7, name: 'Life', parentId: null }
];
const idsOf = (list) => list.map((f) => f.id);

test('ifTopLevelNamed - matches the name in any case and spacing, only in the top row', () => {
  assert.equal(ifPinned({ name: ' books ', parentId: null }), true);
  assert.equal(ifPinned({ name: 'Books', parentId: 1 }), false);
  assert.equal(ifPinned({ name: 'Bookshelf', parentId: null }), false);
});

test('childrenOf - the folders of one row, pinned ones last', () => {
  assert.deepEqual(idsOf(folderTree.childrenOf(folders, null, ifPinned)), [1, 3, 7, 2]);
  assert.deepEqual(idsOf(folderTree.childrenOf(folders, 1, ifPinned)), [4, 5]);
  assert.deepEqual(idsOf(folderTree.childrenOf(folders, 5, ifPinned)), []);
});

test('pathOf - from the top row down to the folder', () => {
  assert.deepEqual(idsOf(folderTree.pathOf(folders, 6)), [1, 4, 6]);
  assert.deepEqual(idsOf(folderTree.pathOf(folders, 3)), [3]);
  assert.deepEqual(folderTree.pathOf(folders, 404), []);
});

test('treeOf - the folder, then the folders nested in it, depth first in the order of the tabs', () => {
  assert.deepEqual(folderTree.treeOf(folders, 1, ifPinned), [1, 4, 6, 5]);
  assert.deepEqual(folderTree.treeOf(folders, 7, ifPinned), [7]);
});

test('folderToShow - a folder with nothing of its own opens its first nested folder that has something', () => {
  const counts = { 1: 0, 4: 0, 6: 3, 5: 2, 3: 1 };
  const ownCountOf = (id) => (counts[id] ? counts[id] : 0);
  assert.equal(folderTree.folderToShow(folders, 1, ownCountOf, ifPinned), 6);
  assert.equal(folderTree.folderToShow(folders, 3, ownCountOf, ifPinned), 3);
  // [claude comment] an empty folder with no nested folders stays itself
  assert.equal(folderTree.folderToShow(folders, 7, ownCountOf, ifPinned), 7);
});

test('swapWithNeighbour - swaps with the neighbour in its own row', () => {
  assert.deepEqual(idsOf(folderTree.swapWithNeighbour(folders, 3, -1, ifPinned)), [3, 2, 1, 4, 5, 6, 7]);
  assert.deepEqual(idsOf(folderTree.swapWithNeighbour(folders, 4, 1, ifPinned)), [1, 2, 3, 5, 4, 6, 7]);
});

test('swapWithNeighbour - skips the pinned folder, which never moves', () => {
  // [claude comment] German's left neighbour in the array is Books, but Books isn't in the row of movable folders
  assert.deepEqual(idsOf(folderTree.swapWithNeighbour(folders, 3, -1, ifPinned)).indexOf(2), 1);
  assert.equal(folderTree.swapWithNeighbour(folders, 2, 1, ifPinned), folders);
});

test('swapWithNeighbour - at the end of its row, or for a missing folder, nothing changes', () => {
  assert.equal(folderTree.swapWithNeighbour(folders, 1, -1, ifPinned), folders);
  assert.equal(folderTree.swapWithNeighbour(folders, 7, 1, ifPinned), folders);
  assert.equal(folderTree.swapWithNeighbour(folders, 5, 1, ifPinned), folders);
  assert.equal(folderTree.swapWithNeighbour(folders, 404, 1, ifPinned), folders);
});

test('withoutFolder - the folders nested in it move up into the folder it was in', () => {
  const { folders: left, parentId } = folderTree.withoutFolder(folders, 4);
  assert.equal(parentId, 1);
  assert.equal(left.some((f) => f.id === 4), false);
  assert.equal(left.find((f) => f.id === 6).parentId, 1);
  assert.equal(left.find((f) => f.id === 5).parentId, 1);
});

test('withoutFolder - a top-level folder\'s nested folders go to the top row', () => {
  const { folders: left, parentId } = folderTree.withoutFolder(folders, 1);
  assert.equal(parentId, null);
  assert.equal(left.find((f) => f.id === 4).parentId, null);
  assert.equal(left.find((f) => f.id === 5).parentId, null);
  assert.equal(left.find((f) => f.id === 6).parentId, 4);
});
