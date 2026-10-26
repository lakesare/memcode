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

export default { childrenOf, pathOf, treeOf, folderToShow };
