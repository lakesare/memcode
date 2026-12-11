import folderTree from '~/components/FolderTabs/folderTree';
import Icon from '~/components/Icon';

import css from './index.scss';

// [claude comment] the folders of the user page, and of /books on a phone: the path to the open folder as a row of pills, each pill opening a list of the folders at its level, and the "⋯" menu (with the open folder's options) on the right; items are dropped onto the pills and list rows while dragged
class FolderPath extends React.Component {
  static propTypes = {
    folders: PropTypes.array.isRequired,
    // [claude comment] (folder) => bool - see folderTree.js
    ifPinned: PropTypes.func.isRequired,
    // [claude comment] 'everything', 'unsorted' (no folder, "All"), 'unsorted-<id>' (in the sidebar, the items lying in a folder next to its subfolders) or a folder id
    selected: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    onSelect: PropTypes.func.isRequired,
    // [claude comment] (folderId) => the number a folder shows, for the items in it and in the folders nested in it; ownCountOf(folderId) - only those in the folder itself (null for "All")
    countOf: PropTypes.func.isRequired,
    // [claude comment] the number of "All", when it isn't ownCountOf(null) - null for none
    allCount: PropTypes.number,
    // [claude comment] the numbers are flashcards due for review, shown in the review colour
    ifCountsAreDue: PropTypes.bool,
    ownCountOf: PropTypes.func.isRequired,
    // [claude comment] while an item is dragged: the folder it is in (null for "All"); undefined when nothing is dragged
    draggedFromFolderId: PropTypes.number,
    ifDragging: PropTypes.bool.isRequired,
    // [claude comment] (folderId) => the dragged item was dropped onto that folder (null for "All")
    onDrop: PropTypes.func.isRequired,
    // [claude comment] (folderId, parentId, beforeFolderId) => a folder's list row was dropped: into another folder (the middle of its row or its pill), next to one (the top or bottom edge of its row), or onto "All" (parentId null, the top level)
    onNestFolder: PropTypes.func.isRequired,
    // [claude comment] what is in the folders, for texts: 'course' or 'book'
    itemName: PropTypes.string.isRequired,
    onCreateFolder: PropTypes.func.isRequired,
    onRenameFolder: PropTypes.func.isRequired,
    // [claude comment] (folderId, direction) => swaps the folder with the one above (-1) or below (1) it - the menu offers it only when it's given
    onMoveFolder: PropTypes.func,
    onDeleteFolder: PropTypes.func.isRequired,
    // [claude comment] (close) => menu items of the "⋯" menu after "New folder"; (folder, close) => the open folder's menu items before the common ones; (folder, close) => menu items right after "New folder inside"
    renderGeneralMenuItems: PropTypes.func.isRequired,
    renderFolderMenuItems: PropTypes.func.isRequired,
    renderNewItemsInside: PropTypes.func.isRequired,
    renderMark: PropTypes.func.isRequired,
    renderMarkAfter: PropTypes.func.isRequired,
    // [claude comment] given when the top-level list offers every item (selected 'everything')
    everythingCount: PropTypes.number,
    // [claude comment] the name of every item together, e.g. "All courses"
    everythingName: PropTypes.string,
    // [claude comment] given when the top level is a folder of its own ('everything'), e.g. "All" - its pill starts the path, it holds the items in no folder (so the lists don't offer them separately), and dropping onto it takes an item out of its folder
    rootName: PropTypes.string,
    // [claude comment] someone else's public folders - only opened, no menus
    ifReadOnly: PropTypes.bool.isRequired,
    // [claude comment] the name of the items in no folder
    allName: PropTypes.string.isRequired,
    layout: PropTypes.oneOf(['path', 'sidebar']),
    // [claude comment] (folder) => bool - top-level folders listed apart, after the others (with the pinned one); the sidebar shows them with renderSeparateFolder instead, without the folders nested in them
    ifSeparate: PropTypes.func,
    renderSeparateFolder: PropTypes.func
  }

  static defaultProps = {
    layout: 'path',
    ifSeparate: () => false
  }

  state = {
    // [claude comment] { parentId, name } - parentId null for a top-level folder
    newFolder: null,
    folderRename: null,
    // [claude comment] null | { kind: 'general', ifConfirmingDelete } (the "⋯") | { kind: 'list', parentId, anchor, ifOpenedByDrag } (the folders in parentId, under the pill named anchor)
    menu: null,
    // [claude comment] the folders of the open list shown with the folders nested in them
    expandedIds: [],
    // [claude comment] while dragging: the pill or list row under the pointer - 'pill-<anchor>' or 'row-<folderId>'
    dropKey: null,
    // [claude comment] the folder whose list row is being dragged, and where over the row under it: 'before', 'into' or 'after'
    draggedFolderId: null,
    dropZone: null
  }

  componentDidMount = () => {
    this.avoidEmptySelection();
    document.addEventListener('pointerdown', this.onDocumentPointerDown);
    document.addEventListener('dragstart', this.onDocumentDragStart);
    document.addEventListener('dragend', this.onDocumentDragEnd);
  }

  componentDidUpdate = () => {
    this.avoidEmptySelection();
  }

  componentWillUnmount = () => {
    document.removeEventListener('pointerdown', this.onDocumentPointerDown);
    document.removeEventListener('dragstart', this.onDocumentDragStart);
    document.removeEventListener('dragend', this.onDocumentDragEnd);
    clearTimeout(this.holdTimeout);
  }

  onDocumentPointerDown = (event) => {
    if (this.state.menu && !event.target.closest('.path-menu, .menu-button, .pill, .row-actions')) this.closeMenu();
  }

  // [claude comment] a folder dragged by its list row keeps the list open
  onDocumentDragStart = (event) => {
    if (!(event.target instanceof Element && event.target.closest('.folder-list'))) this.closeMenu();
  }

  onDocumentDragEnd = () => {
    clearTimeout(this.holdTimeout);
    this.setState((state) => ({ dropKey: null, draggedFolderId: null, dropZone: null, menu: state.menu && state.menu.ifOpenedByDrag ? null : state.menu }));
  }

  // [claude comment] "All" shows only while something is in no folder - and during a drag, so things can be dragged back out of folders
  ifShowingAll = () =>
    this.props.folders.length === 0 || this.props.ownCountOf(null) > 0 || this.ifDraggingAnything()

  ifDraggingAnything = () => this.props.ifDragging || this.state.draggedFolderId !== null

  // [claude comment] "All" emptied while open (its last item moved into a folder) - the first folder opens instead
  avoidEmptySelection = () => {
    const selected = this.props.selected;
    if (selected === 'unsorted' && !this.ifShowingAll()) {
      const topLevel = this.childrenOf(null);
      const main = topLevel.find((f) => !this.ifApart(f));
      const first = main ? main : topLevel[0];
      if (this.props.rootName) {
        this.props.onSelect('everything');
      } else if (first) {
        this.props.onSelect(first.id);
      }
    } else if (folderTree.ifUnsortedKey(selected) && selected !== 'unsorted' && !this.ifShowingUnsortedIn(folderTree.folderIdOfUnsortedKey(selected))) {
      this.props.onSelect(folderTree.folderIdOfUnsortedKey(selected));
    }
  }

  ifShowingUnsortedIn = (folderId) => this.childrenOf(folderId).length > 0 && this.props.ownCountOf(folderId) > 0

  folderIdOfKey = (key) => (folderTree.ifUnsortedKey(key) ? folderTree.folderIdOfUnsortedKey(key) : key)

  ifSidebar = () => this.props.layout === 'sidebar'

  ifExpanded = (folderId) => this.ifSidebar() || this.state.expandedIds.includes(folderId)

  closeMenu = () => {
    if (this.state.menu) this.setState({ menu: null });
  }

  childrenOf = (parentId) => folderTree.childrenOf(this.props.folders, parentId, this.props.ifPinned)

  allCount = () => (this.props.allCount !== undefined ? this.props.allCount : this.props.ownCountOf(null))

  pathOf = (folderId) => folderTree.pathOf(this.props.folders, folderId)

  selectedPathIds = () => this.pathOf(this.props.selected).map((f) => f.id)

  everythingName = () => (this.props.everythingName ? this.props.everythingName : `Every ${this.props.itemName}`)

  selectedFolder = () =>
    typeof this.props.selected === 'number' ? this.props.folders.find((f) => f.id === this.props.selected) : null

  select = (key) => {
    this.setState({ menu: null });
    this.props.onSelect(key);
  }

  onEnterEscape = (onEnter, onEscape) => (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onEnter();
    } else if (event.key === 'Escape') {
      onEscape();
    }
  }

  createFolder = () => {
    if (!this.state.newFolder) return;
    const { parentId } = this.state.newFolder;
    const name = this.state.newFolder.name.trim();
    this.setState({ newFolder: null });
    if (name) this.props.onCreateFolder(name, parentId);
  }

  saveFolderRename = () => {
    if (!this.state.folderRename) return;
    const { folderId, name } = this.state.folderRename;
    this.setState({ folderRename: null });
    const trimmed = name.trim();
    if (trimmed) this.props.onRenameFolder(folderId, trimmed);
  }

  // ___lists
  ifListOpen = (anchor) =>
    !!this.state.menu && this.state.menu.kind === 'list' && this.state.menu.anchor === anchor

  // [claude comment] the list opens with the folders down to the open one expanded ('root' is the top level's own row)
  openList = (parentId, anchor, ifOpenedByDrag) =>
    this.setState({ menu: { kind: 'list', parentId, anchor, ifOpenedByDrag }, expandedIds: ['root', ...this.selectedPathIds()] })

  toggleList = (parentId, anchor) => {
    if (this.ifListOpen(anchor)) {
      this.setState({ menu: null });
    } else {
      this.openList(parentId, anchor, false);
    }
  }

  // [claude comment] holding a dragged item over a pill opens its list - not a dragged folder, whose own list row would go
  openListOnHold = (parentId, anchor) => () => {
    if (this.state.draggedFolderId === null && !this.ifListOpen(anchor)) this.openList(parentId, anchor, true);
  }

  toggleExpanded = (folderId) =>
    this.setState((state) => ({
      expandedIds: state.expandedIds.includes(folderId) ? state.expandedIds.filter((id) => id !== folderId) : [...state.expandedIds, folderId]
    }))

  expandOnHold = (folderId) => () =>
    this.setState((state) => (state.expandedIds.includes(folderId) ? null : { expandedIds: [...state.expandedIds, folderId] }))

  // ___dropping
  // [claude comment] folderId is 'unsorted' for "All"
  ifDraggedFrom = (folderId) =>
    this.props.ifDragging && this.props.draggedFromFolderId === this.folderIdOfKey(folderId)

  // [claude comment] the top quarter of a list row puts the dragged folder before it, the bottom quarter after it, the middle into it; a pill takes it only into its folder, "All" to the end of the top level
  dropZoneOf = (event, folderId, ifRow) => {
    if (folderTree.ifUnsortedKey(folderId) || !ifRow) return 'into';
    const rect = event.currentTarget.getBoundingClientRect();
    const y = (event.clientY - rect.top) / rect.height;
    return y < 0.25 ? 'before' : (y > 0.75 ? 'after' : 'into');
  }

  // [claude comment] { parentId, beforeFolderId } for the dragged folder dropped there, or null where it can't go (or would stay where it is)
  folderDropOf = (folderId, zone) => {
    const folders = this.props.folders;
    const dragged = folders.find((f) => f.id === this.state.draggedFolderId);
    const target = folderId === 'unsorted' ? null : folders.find((f) => f.id === folderId);
    let drop;
    if (target === undefined) {
      drop = null;
    } else if (!target) {
      drop = dragged.parentId ? { parentId: null, beforeFolderId: null } : null;
    } else if (target.id === dragged.id || (zone !== 'into' && this.props.ifPinned(target))) {
      drop = null;
    } else if (zone === 'into') {
      drop = dragged.parentId === target.id ? null : { parentId: target.id, beforeFolderId: null };
    } else {
      const parentId = target.parentId ? target.parentId : null;
      const row = this.childrenOf(parentId).filter((f) => f.id !== dragged.id);
      const next = row[row.indexOf(target) + 1];
      drop = { parentId, beforeFolderId: zone === 'before' ? target.id : (next ? next.id : null) };
    }
    return drop && folderTree.ifCanPlace(folders, dragged.id, drop.parentId, this.props.ifPinned) ? drop : null;
  }

  dropClassOf = (dropKey, folderId) =>
    this.state.dropKey !== dropKey ? '' :
    this.state.draggedFolderId !== null ?
      (this.folderDropOf(folderId, this.state.dropZone) ? { before: '-drop-before', into: '-drop-target', after: '-drop-after' }[this.state.dropZone] : '') :
    (this.ifDraggedFrom(folderId) ? '-same-folder' : '-drop-target')

  // [claude comment] onHold - called once the dragged thing has been held over it for half a second; folderId null for something that takes no drop
  dropProps = (folderId, dropKey, ifRow, onHold) => ({
    onDragOver: (event) => {
      if (!this.ifDraggingAnything()) return;
      if (folderId !== null) {
        const zone = this.state.draggedFolderId !== null ? this.dropZoneOf(event, folderId, ifRow) : null;
        if (zone !== this.state.dropZone) this.setState({ dropZone: zone });
        // [claude comment] the folder the dragged item is already in takes no drop - its pill says so instead
        if (this.state.draggedFolderId !== null ? this.folderDropOf(folderId, zone) : !this.ifDraggedFrom(folderId)) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
        }
      }
      if (this.state.dropKey !== dropKey) {
        this.setState({ dropKey });
        clearTimeout(this.holdTimeout);
        if (onHold) this.holdTimeout = setTimeout(onHold, 500);
      }
    },
    onDragLeave: () => {
      if (this.state.dropKey === dropKey) this.setState({ dropKey: null });
    },
    onDrop: (event) => {
      if (folderId === null) return;
      event.preventDefault();
      clearTimeout(this.holdTimeout);
      const draggedFolderId = this.state.draggedFolderId;
      const drop = draggedFolderId !== null ? this.folderDropOf(folderId, this.dropZoneOf(event, folderId, ifRow)) : null;
      this.setState((state) => ({ dropKey: null, draggedFolderId: null, dropZone: null, menu: state.menu && state.menu.ifOpenedByDrag ? null : state.menu }));
      if (draggedFolderId !== null) {
        if (drop) this.props.onNestFolder(draggedFolderId, drop.parentId, drop.beforeFolderId);
      } else if (!this.ifDraggedFrom(folderId)) {
        this.props.onDrop(this.folderIdOfKey(folderId));
      }
    }
  })

  // [claude comment] a folder is dragged by its list row onto another row or a pill - the pinned folder stays where it is
  dragProps = (folder) =>
    !this.props.ifReadOnly && !this.props.ifPinned(folder) ? {
      draggable: true,
      onDragStart: (event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', folder.name);
        this.setState({ draggedFolderId: folder.id });
      }
    } : {}

  renderSameFolderHint = (dropKey, folderId) =>
    this.state.draggedFolderId === null && this.state.dropKey === dropKey && this.ifDraggedFrom(folderId) &&
    <span className="same-folder-hint" role="status">Same folder {this.props.itemName} is already in</span>

  renderCount = (count) =>
    count !== null && <span className={`count ${this.props.ifCountsAreDue ? '-due' : ''}`}>{count}</span>

  // ___menu
  // [claude comment] the open folder's options come after the general ones
  renderGeneralMenu = () => {
    const folder = this.ifSidebar() ? null : this.selectedFolder();
    return <div className="path-menu" role="menu">
      {
        folder && this.state.menu.ifConfirmingDelete ?
          this.renderFolderOptions(folder) :
          <>
            <button type="button" role="menuitem" onClick={() => this.setState({ menu: null, newFolder: { parentId: null, name: '' } })}>New folder</button>
            {this.props.renderGeneralMenuItems(this.closeMenu)}
            {
              folder &&
              <>
                <span className="separator"/>
                <span className="menu-heading">{folder.name}</span>
                {this.renderFolderOptions(folder)}
              </>
            }
          </>
      }
    </div>;
  }

  renderFolderOptions = (folder) => {
    const parent = folder.parentId ? this.props.folders.find((f) => f.id === folder.parentId) : null;
    const movableFolders = this.childrenOf(parent ? parent.id : null).filter((f) => !this.props.ifPinned(f));
    return <>
      {
        this.state.menu.ifConfirmingDelete ?
          <>
            <span className="question">Delete "{folder.name}"? {parent ? `What's inside moves to "${parent.name}".` : `Its ${this.props.itemName}s go to "${this.props.allName}".`}</span>
            <button type="button" role="menuitem" className="danger-text" onClick={() => { this.setState({ menu: null }); this.props.onDeleteFolder(folder.id); }}>Delete folder</button>
            <button type="button" role="menuitem" onClick={() => this.setState({ menu: null })}>Cancel</button>
          </> :
          <>
            {this.props.renderFolderMenuItems(folder, this.closeMenu)}
            {
              !this.props.ifPinned(folder) && !this.ifSidebar() &&
              <button type="button" role="menuitem" onClick={() => this.setState({ menu: null, newFolder: { parentId: folder.id, name: '' } })}>New folder inside</button>
            }
            {this.props.renderNewItemsInside(folder, this.closeMenu)}
            <button type="button" role="menuitem" onClick={() => this.setState({ menu: null, folderRename: { folderId: folder.id, name: folder.name } })}>Rename folder</button>
            {
              this.props.onMoveFolder && !this.props.ifPinned(folder) && !this.ifSidebar() && movableFolders.length > 1 &&
              <span className="move-row">
                <button type="button" role="menuitem" disabled={movableFolders[0].id === folder.id} onClick={() => this.props.onMoveFolder(folder.id, -1)}>↑ move up</button>
                <button type="button" role="menuitem" disabled={movableFolders[movableFolders.length - 1].id === folder.id} onClick={() => this.props.onMoveFolder(folder.id, 1)}>move down ↓</button>
              </span>
            }
            <button type="button" role="menuitem" className="danger-text" onClick={() => this.setState((state) => ({ menu: { ...state.menu, ifConfirmingDelete: true } }))}>Delete folder</button>
          </>
      }
    </>;
  }

  renderMenuHolder = () =>
    !this.props.ifReadOnly &&
    <span className="menu-holder">
      <button
        type="button"
        className="menu-button"
        onClick={() => this.setState((state) => ({ menu: state.menu && state.menu.kind === 'general' ? null : { kind: 'general' } }))}
        aria-label="Folder options"
        aria-expanded={!!this.state.menu && this.state.menu.kind === 'general'}
      >⋯</button>
      {this.state.menu && this.state.menu.kind === 'general' && this.renderGeneralMenu()}
    </span>

  // ___list of the folders at a pill's level
  renderListRow = (folder, depth) => {
    const selected = this.props.selected;
    const ifHasChildren = this.childrenOf(folder.id).length > 0;
    const ifExpanded = this.ifExpanded(folder.id);
    const dropKey = `row-${folder.id}`;
    if (this.state.folderRename && this.state.folderRename.folderId === folder.id) {
      return <div key={folder.id} className="list-row -input" style={{ paddingLeft: depth * 24 }}>{this.renderFolderRenameInput(folder)}</div>;
    }
    return <div
      key={folder.id}
      className={`list-row ${selected === folder.id ? '-active' : ''} ${this.selectedPathIds().includes(folder.id) ? '-on-path' : ''} ${this.ifRowMenuOpen(folder) ? '-menu-open' : ''}`}
      style={{ paddingLeft: depth * 24 }}
    >
      {
        ifHasChildren && !this.ifSidebar() &&
        <button
          type="button"
          className={`expander ${ifExpanded ? '-expanded' : ''}`}
          onClick={() => this.toggleExpanded(folder.id)}
          aria-expanded={ifExpanded}
          aria-label={`Folders in ${folder.name}`}
        ><Icon name="expand_more"/></button>
      }
      <button
        type="button"
        role="option"
        aria-selected={selected === folder.id}
        className={`row-name ${this.dropClassOf(dropKey, folder.id)}`}
        onClick={() => this.select(folder.id)}
        {...this.dropProps(folder.id, dropKey, true, ifHasChildren && !ifExpanded ? this.expandOnHold(folder.id) : undefined)}
        {...this.dragProps(folder)}
      >
        <span className="name">{folder.name}</span>
        {this.props.renderMark(folder)}
        {this.props.renderMarkAfter(folder)}
        {this.renderSameFolderHint(dropKey, folder.id)}
        {this.renderCount(this.ifSidebar() && ifHasChildren ? null : this.props.countOf(folder.id))}
      </button>
      {this.ifSidebar() && !this.props.ifReadOnly && this.renderRowActions(folder)}
    </div>;
  }

  ifRowMenuOpen = (folder) => !!this.state.menu && this.state.menu.kind === 'row' && this.state.menu.folderId === folder.id

  renderRowActions = (folder) =>
    <>
      <span className="row-actions">
        {
          !this.props.ifPinned(folder) &&
          <button
            type="button"
            className="row-action"
            onClick={() => this.setState({ menu: null, newFolder: { parentId: folder.id, name: '' } })}
            aria-label={`New folder in ${folder.name}`}
            title="New folder inside"
          ><Icon name="add"/></button>
        }
        <button
          type="button"
          className="row-action"
          onClick={() => this.setState((state) => ({ menu: this.ifRowMenuOpen(folder) ? null : { kind: 'row', folderId: folder.id } }))}
          aria-label={`Options for ${folder.name}`}
          aria-expanded={this.ifRowMenuOpen(folder)}
        >⋯</button>
      </span>
      {
        this.ifRowMenuOpen(folder) &&
        <div className="path-menu" role="menu">
          {this.renderFolderOptions(folder)}
        </div>
      }
    </>

  // [claude comment] the folders in parentId, each followed by the folders nested in it while it is expanded; pinned folders after a line
  ifApart = (folder) => this.props.ifPinned(folder) || this.props.ifSeparate(folder)

  renderListRows = (parentId, depth) => {
    const children = this.childrenOf(parentId);
    const main = parentId === null ? children.filter((f) => !this.ifApart(f)) : children;
    const separate = this.ifSidebar() ? [] : children.filter((f) => !this.props.ifPinned(f) && this.props.ifSeparate(f));
    const apart = parentId === null ? [...children.filter(this.props.ifPinned), ...separate] : [];
    const ifUnsortedHere = this.ifSidebar() && (parentId === null ? !this.props.rootName && this.ifShowingAll() : this.ifShowingUnsortedIn(parentId));
    const unsortedKey = folderTree.unsortedKeyOf(parentId);
    const rowsOf = (f) => [
      this.renderListRow(f, depth),
      ...(this.ifExpanded(f.id) && !(this.ifSidebar() && this.props.ifSeparate(f)) ? this.renderListRows(f.id, depth + 1) : [])
    ];
    const ifAddingHere = this.ifSidebar() && parentId === null && !this.props.ifReadOnly && !(this.state.newFolder && this.state.newFolder.parentId === null);
    const rows = [
      ...main.flatMap(rowsOf),
      ...(ifUnsortedHere ? [this.renderListItem(unsortedKey, this.props.allName, parentId === null ? this.allCount() : this.props.ownCountOf(parentId), depth)] : []),
      ...(ifAddingHere ? [<button key="add-folder" type="button" className="add-folder" onClick={() => this.setState({ menu: null, newFolder: { parentId: null, name: '' } })}><Icon name="add"/>New folder</button>] : []),
      ...((main.length > 0 || ifUnsortedHere) && apart.length > 0 ? [<span key="separator-apart" className="separator"/>] : []),
      ...apart.flatMap(rowsOf)
    ];
    if (this.ifSidebar() && this.state.newFolder && this.state.newFolder.parentId === parentId) {
      const nextIndex = rows.findIndex((row) => row.key === unsortedKey || row.key === 'separator-apart');
      rows.splice(nextIndex === -1 ? rows.length : nextIndex, 0, <div key="new-folder" className="list-row -input" style={{ paddingLeft: depth * 24 }}>{this.renderNewFolderInput()}</div>);
    }
    return rows;
  }

  renderListItem = (key, name, count, depth) => {
    const ifUnsorted = folderTree.ifUnsortedKey(key);
    const dropKey = `row-${key}`;
    return <div key={key} className={`list-row ${this.props.selected === key ? '-active' : ''}`} style={depth ? { paddingLeft: depth * 24 } : undefined}>
      <button
        type="button"
        role="option"
        aria-selected={this.props.selected === key}
        className={`row-name ${ifUnsorted ? this.dropClassOf(dropKey, key) : ''}`}
        onClick={() => this.select(key)}
        {...(ifUnsorted ? this.dropProps(key, dropKey, true) : {})}
      >
        <span className="name">{name}</span>
        {ifUnsorted && this.renderSameFolderHint(dropKey, key)}
        {this.renderCount(count)}
      </button>
    </div>;
  }

  // [claude comment] the row of the top level, as a folder holding the top-level folders
  renderRootRow = () => {
    const ifExpanded = this.ifExpanded('root');
    return <div key="root" className={`list-row -on-path ${this.props.selected === 'everything' ? '-active' : ''}`}>
      {
        !this.ifSidebar() &&
        <button
          type="button"
          className={`expander ${ifExpanded ? '-expanded' : ''}`}
          onClick={() => this.toggleExpanded('root')}
          aria-expanded={ifExpanded}
          aria-label={`Folders in ${this.props.rootName}`}
        ><Icon name="expand_more"/></button>
      }
      <button
        type="button"
        role="option"
        aria-selected={this.props.selected === 'everything'}
        className={`row-name ${this.dropClassOf('row-root', 'unsorted')}`}
        onClick={() => this.select('everything')}
        {...this.dropProps('unsorted', 'row-root', true, ifExpanded ? undefined : this.expandOnHold('root'))}
      >
        <span className="name">{this.props.rootName}</span>
        {this.renderSameFolderHint('row-root', 'unsorted')}
        {this.renderCount(this.props.countOf(null))}
      </button>
    </div>;
  }

  // [claude comment] the top level also offers "All" and every item, after a line
  renderList = () => {
    const { parentId } = this.state.menu;
    if (parentId === 'root') {
      return <div className="path-menu folder-list" role="listbox">
        {this.renderRootRow()}
        {this.state.expandedIds.includes('root') && this.renderListRows(null, 1)}
      </div>;
    }
    const ifShowingAll = parentId === null && !this.props.rootName && this.ifShowingAll();
    const ifShowingEverything = parentId === null && !this.props.rootName && this.props.everythingCount !== undefined && !this.ifDraggingAnything();
    return <div className="path-menu folder-list" role="listbox">
      {this.renderListRows(parentId, 0)}
      {(ifShowingAll || ifShowingEverything) && this.childrenOf(parentId).length > 0 && <span className="separator"/>}
      {ifShowingAll && this.renderListItem('unsorted', this.props.allName, this.allCount())}
      {ifShowingEverything && this.renderListItem('everything', this.everythingName(), null)}
    </div>;
  }

  // ___path
  // [claude comment] a pill opens the list of the folders in parentId (null for the top level), anchored under it
  renderPill = ({ anchor, parentId, folderId, ifActive, className, children }) => {
    const dropKey = `pill-${anchor}`;
    const ifOpen = this.ifListOpen(anchor);
    return <span key={anchor} className="pill-holder">
      <button
        type="button"
        className={`pill ${className ? className : ''} ${ifActive ? '-active' : ''} ${ifOpen ? '-open' : ''} ${folderId !== null ? this.dropClassOf(dropKey, folderId) : ''}`}
        aria-haspopup="listbox"
        aria-expanded={ifOpen}
        onClick={() => this.toggleList(parentId, anchor)}
        {...this.dropProps(folderId, dropKey, false, this.openListOnHold(parentId, anchor))}
      >
        {children}
        <Icon name="expand_more" className="caret"/>
        {folderId !== null && this.renderSameFolderHint(dropKey, folderId)}
      </button>
      {ifOpen && this.renderList()}
    </span>;
  }

  renderFolderRenameInput = (folder) =>
    <input
      autoComplete="off"
      key={folder.id}
      id={`folder-rename-${folder.id}`}
      className="folder-input"
      value={this.state.folderRename.name}
      onChange={(event) => this.setState({ folderRename: { folderId: folder.id, name: event.target.value } })}
      onKeyDown={this.onEnterEscape(this.saveFolderRename, () => this.setState({ folderRename: null }))}
      onBlur={this.saveFolderRename}
      aria-label="Folder name"
      autoFocus
    />

  renderFolderPill = (folder, ifActive) => {
    if (this.state.folderRename && this.state.folderRename.folderId === folder.id) {
      return this.renderFolderRenameInput(folder);
    } else {
      return this.renderPill({
        anchor: folder.id,
        parentId: folder.parentId ? folder.parentId : null,
        folderId: folder.id,
        ifActive,
        children: <>
          <span className="name">{folder.name}</span>
          {this.props.renderMark(folder)}
          {this.props.renderMarkAfter(folder)}
          {this.renderCount(this.props.countOf(folder.id))}
        </>
      });
    }
  }

  // [claude comment] the top level's pill opens the list of the top level, as a folder holding the top-level folders
  renderRootPill = () =>
    this.renderPill({
      anchor: 'root',
      parentId: 'root',
      folderId: 'unsorted',
      ifActive: this.props.selected === 'everything' && !this.state.newFolder,
      children: <><span className="name">{this.props.rootName}</span>{this.renderCount(this.props.countOf(null))}</>
    })

  // [claude comment] the folders down to folderId (null for none - "All" or every item for those), after the top level's pill when there is one; then a pill for the folders nested in it when it is the open one
  renderPills = (folderId) => {
    const ifOpenOne = folderId === this.props.selected;
    const path = this.pathOf(folderId);
    const nested = typeof folderId === 'number' && ifOpenOne && !this.state.newFolder ? this.childrenOf(folderId) : [];
    const pills = [
      ...(this.props.rootName ? [this.renderRootPill()] : []),
      ...(
        folderId === 'unsorted' ?
          [this.renderPill({ anchor: 'unsorted', parentId: null, folderId: this.props.rootName ? null : 'unsorted', ifActive: true, children: <><span className="name">{this.props.allName}</span>{this.renderCount(this.allCount())}</> })] :
        folderId === 'everything' ?
          (this.props.rootName ? [] : [this.renderPill({ anchor: 'everything', parentId: null, folderId: null, ifActive: true, children: <span className="name">{this.everythingName()}</span> })]) :
          path.map((f, i) => this.renderFolderPill(f, ifOpenOne && i === path.length - 1))
      )
    ];
    if (nested.length > 0) {
      pills.push(this.renderPill({ anchor: 'nested', parentId: folderId, folderId: null, className: '-nested', children: `${nested.length} ${nested.length === 1 ? 'folder' : 'folders'}` }));
    }
    return pills.map((pill, i) =>
      <React.Fragment key={pill.key}>
        {i > 0 && <span className="path-separator" aria-hidden="true">·</span>}
        {pill}
      </React.Fragment>
    );
  }

  renderNewFolderInput = () =>
    <input
      autoComplete="off"
      id="new-folder-name"
      className="folder-input"
      placeholder="Folder name"
      value={this.state.newFolder.name}
      onChange={(event) => this.setState({ newFolder: { parentId: this.state.newFolder.parentId, name: event.target.value } })}
      onKeyDown={this.onEnterEscape(this.createFolder, () => this.setState({ newFolder: null }))}
      onBlur={this.createFolder}
      aria-label="New folder name"
      autoFocus
    />

  // [claude comment] while a folder is being named, the path leads to the folder it goes into; without folders there is no path, only the "⋯"
  renderSidebar = () =>
    <div className={`${css.folderPath} -sidebar ${this.ifDraggingAnything() ? '-dragging' : ''}`}>
      <nav className="folder-path -sidebar" aria-label="Folders">
        <div className="folder-list" role="listbox">
          {this.props.rootName && this.renderRootRow()}
          {this.renderListRows(null, 0)}
        </div>
        {this.childrenOf(null).filter((f) => !this.props.ifPinned(f) && this.props.ifSeparate(f)).map((folder) => {
          const rows = this.ifOpenInside(folder) ? this.renderListRows(folder.id, 0) : [];
          return <React.Fragment key={folder.id}>
            {this.renderSeparateFolder(folder)}
            {rows.length > 0 && <div className="folder-list -in-separate" role="listbox">{rows}</div>}
          </React.Fragment>;
        })}
      </nav>
    </div>

  ifOpenInside = (folder) => this.pathOf(this.folderIdOfKey(this.props.selected)).some((f) => f.id === folder.id)

  renderSeparateFolder = (folder) =>
    <button
      key={folder.id}
      type="button"
      className={`separate-folder ${this.props.selected === folder.id ? '-active' : ''} ${this.dropClassOf(`row-${folder.id}`, folder.id)}`}
      onClick={() => this.select(folder.id)}
      aria-label={folder.name}
      {...this.dropProps(folder.id, `row-${folder.id}`, false)}
    >
      {this.props.renderSeparateFolder ? this.props.renderSeparateFolder(folder) : folder.name}
    </button>

  render = () => {
    if (this.ifSidebar()) return this.renderSidebar();
    const newFolder = this.state.newFolder;
    return <div className={`${css.folderPath} ${this.ifDraggingAnything() ? '-dragging' : ''}`}>
      <nav className="folder-path" aria-label="Folders">
        {newFolder ? (newFolder.parentId !== null || this.props.rootName) && this.renderPills(newFolder.parentId) : this.props.folders.length > 0 && this.renderPills(this.props.selected)}
        {newFolder && (newFolder.parentId !== null || this.props.rootName) && <span className="path-separator" aria-hidden="true">·</span>}
        {newFolder && this.renderNewFolderInput()}
        {this.renderMenuHolder()}
      </nav>
    </div>;
  }
}

export default FolderPath;
