// [claude comment] folders are { id, name, parentId } (parentId null for the top row); a "pinned" folder ("Books" on the user page, "Articles" on /books) sits on the right of the top row, can't be moved and holds no folders

// [claude comment] the folders in one row of tabs - nested in parentId (null for the top row), pinned ones last
const childrenOf = (folders, parentId, ifPinned) => {
  const children = folders.filter((f) => (f.parentId ? f.parentId : null) === parentId);
  return [...children.filter((f) => !ifPinned(f)), ...children.filter(ifPinned)];
};

// [claude comment] the folders from the top row down to this one
const pathOf = (folders, folderId) => {
  const path = [];
  let folder = folders.find((f) => f.id === folderId);
  while (folder && !path.includes(folder)) {
    path.unshift(folder);
    folder = folder.parentId ? folders.find((f) => f.id === folder.parentId) : null;
  }
  return path;
};

// [claude comment] the folder and every folder nested in it, in the order of the tabs
const treeOf = (folders, folderId, ifPinned) =>
  [folderId, ...childrenOf(folders, folderId, ifPinned).flatMap((f) => treeOf(folders, f.id, ifPinned))];

// [claude comment] the folder itself, or - when it has nothing of its own (ownCountOf) but has nested folders - its first nested folder, down to one that has something
const folderToShow = (folders, folderId, ownCountOf, ifPinned) => {
  let target = folderId;
  while (childrenOf(folders, target, ifPinned).length > 0 && ownCountOf(target) === 0) target = childrenOf(folders, target, ifPinned)[0].id;
  return target;
};

// [claude comment] the pinned top-level folder named so ("Books" on the user page, "Articles" on /books)
const ifTopLevelNamed = (name) => (folder) =>
  !folder.parentId && folder.name.trim().toLowerCase() === name.toLowerCase();

// [claude comment] the folders with this one swapped with its neighbour in its row (direction -1 left, 1 right), skipping pinned folders - as moveFolder on the server does
const swapWithNeighbour = (folders, folderId, direction, ifPinned) => {
  const folder = folders.find((f) => f.id === folderId);
  if (!folder || ifPinned(folder)) return folders;
  const row = childrenOf(folders, folder.parentId ? folder.parentId : null, ifPinned).filter((f) => !ifPinned(f));
  const other = row[row.indexOf(folder) + direction];
  if (!other) return folders;
  const swapped = [...folders];
  const index = swapped.indexOf(folder);
  const otherIndex = swapped.indexOf(other);
  [swapped[index], swapped[otherIndex]] = [swapped[otherIndex], swapped[index]];
  return swapped;
};

// [claude comment] the folders without this one, the ones nested in it moved up into the folder it was in - as deleteFolder on the server does; parentId is that folder (null for the top row), where what was inside goes too
const withoutFolder = (folders, folderId) => {
  const folder = folders.find((f) => f.id === folderId);
  const parentId = folder && folder.parentId ? folder.parentId : null;
  return {
    folders: folders.filter((f) => f.id !== folderId).map((f) => (f.parentId === folderId ? { ...f, parentId } : f)),
    parentId
  };
};

export default { childrenOf, pathOf, treeOf, folderToShow, ifTopLevelNamed, swapWithNeighbour, withoutFolder };
