import folderTree from './folderTree';

import css from './index.scss';

// [claude comment] the rows of folder tabs of the user page and of /books: a top row with "All" and the "⋯" menu on the right, a row more for each open folder that holds folders; clicking the open folder's tab opens its menu; items are dropped onto the tabs while dragged
class FolderTabs extends React.Component {
  static propTypes = {
    folders: PropTypes.array.isRequired,
    // [claude comment] (folder) => bool - see folderTree.js
    ifPinned: PropTypes.func.isRequired,
    // [claude comment] 'everything', 'unsorted' (no folder, the "All" tab) or a folder id
    selected: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    onSelect: PropTypes.func.isRequired,
    // [claude comment] (folderId) => what a tab shows: the items in the folder and in the folders nested in it; ownCountOf(folderId) - only those in the folder itself (null for "All")
    countOf: PropTypes.func.isRequired,
    ownCountOf: PropTypes.func.isRequired,
    // [claude comment] while an item is dragged: the folder it is in (null for "All"); undefined when nothing is dragged
    draggedFromFolderId: PropTypes.number,
    ifDragging: PropTypes.bool.isRequired,
    // [claude comment] (folderId) => the dragged item was dropped onto that folder's tab (null for "All")
    onDrop: PropTypes.func.isRequired,
    // [claude comment] what is in the folders, for texts: 'course' or 'book'
    itemName: PropTypes.string.isRequired,
    onCreateFolder: PropTypes.func.isRequired,
    onRenameFolder: PropTypes.func.isRequired,
    onMoveFolder: PropTypes.func.isRequired,
    onDeleteFolder: PropTypes.func.isRequired,
    // [claude comment] (close) => menu items of the "⋯" menu after "New folder"; (folder, close) => menu items of a folder's menu before the common ones; (folder) => something shown before a tab's name
    renderGeneralMenuItems: PropTypes.func,
    renderFolderMenuItems: PropTypes.func,
    renderMark: PropTypes.func,
    // [claude comment] false while ownCountOf can still grow (the user page before its server copy arrives) - an open folder that looks empty then isn't swapped for its nested folder yet
    ifCountsComplete: PropTypes.bool
  }

  static defaultProps = {
    renderGeneralMenuItems: () => null,
    renderFolderMenuItems: () => null,
    renderMark: () => null,
    ifCountsComplete: true
  }

  state = {
    // [claude comment] { parentId, name } - parentId null for a top-level folder
    newFolder: null,
    folderRename: null,
    // [claude comment] null | { kind: 'general' } (the "⋯") | { kind: 'folder', folderId, ifConfirmingDelete } (under that folder's tab)
    menu: null,
    dropFolderId: null,
    // [claude comment] while dragging: the folder whose nested folders are shown after holding the item over its tab, so it can be dropped into one of them
    peekFolderId: null
  }

  componentDidMount = () => {
    this.avoidEmptySelection();
    document.addEventListener('pointerdown', this.onDocumentPointerDown);
    document.addEventListener('dragstart', this.closeMenu);
    document.addEventListener('dragend', this.onDocumentDragEnd);
  }

  componentWillUnmount = () => {
    document.removeEventListener('pointerdown', this.onDocumentPointerDown);
    document.removeEventListener('dragstart', this.closeMenu);
    document.removeEventListener('dragend', this.onDocumentDragEnd);
    clearTimeout(this.peekTimeout);
  }

  onDocumentPointerDown = (event) => {
    if (this.state.menu && !event.target.closest('.folder-menu, .folder-menu-button, .folder-tab.-menu-tab')) this.closeMenu();
  }

  onDocumentDragEnd = () => {
    clearTimeout(this.peekTimeout);
    this.setState({ dropFolderId: null, peekFolderId: null });
  }

  // [claude comment] "All" shows only while something is in no folder - and during a drag, so things can be dragged back out of folders
  ifShowingAll = () =>
    this.props.folders.length === 0 || this.props.ownCountOf(null) > 0 || this.props.ifDragging

  componentDidUpdate = () => {
    this.avoidEmptySelection();
  }

  // [claude comment] "All" emptied while open (its last item moved into a folder) - the leftmost folder opens instead; an open folder with nothing of its own but nested folders opens its first nested folder (as clicking its tab does)
  avoidEmptySelection = () => {
    const selected = this.props.selected;
    if (selected === 'unsorted' && !this.ifShowingAll()) {
      const first = this.childrenOf(null)[0];
      if (first) this.props.onSelect(folderTree.folderToShow(this.props.folders, first.id, this.props.ownCountOf, this.props.ifPinned));
    } else if (typeof selected === 'number' && this.props.ifCountsComplete && !this.props.ifDragging && this.ifEmptyWithFolders(selected)) {
      this.props.onSelect(folderTree.folderToShow(this.props.folders, selected, this.props.ownCountOf, this.props.ifPinned));
    }
  }

  closeMenu = () => {
    if (this.state.menu) this.setState({ menu: null });
  }

  childrenOf = (parentId) => folderTree.childrenOf(this.props.folders, parentId, this.props.ifPinned)

  pathOf = (folderId) => folderTree.pathOf(this.props.folders, folderId)

  ifEmptyWithFolders = (folderId) =>
    this.childrenOf(folderId).length > 0 && this.props.ownCountOf(folderId) === 0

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

  // ___dropping
  // [claude comment] folderId is 'unsorted' for "All"
  ifDraggedFrom = (folderId) =>
    this.props.ifDragging && this.props.draggedFromFolderId === (folderId === 'unsorted' ? null : folderId)

  dropClassOf = (folderId) =>
    this.state.dropFolderId !== folderId ? '' : (this.ifDraggedFrom(folderId) ? '-same-folder' : '-drop-target')

  dropProps = (folderId) => ({
    onDragOver: (event) => {
      if (!this.props.ifDragging) return;
      // [claude comment] the folder the dragged item is already in takes no drop - its tab says so instead
      if (!this.ifDraggedFrom(folderId)) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }
      if (this.state.dropFolderId !== folderId) {
        this.setState({ dropFolderId: folderId });
        clearTimeout(this.peekTimeout);
        if (folderId !== 'unsorted' && this.childrenOf(folderId).length > 0) this.peekTimeout = setTimeout(() => this.setState({ peekFolderId: folderId }), 500);
      }
    },
    onDragLeave: () => {
      if (this.state.dropFolderId === folderId) this.setState({ dropFolderId: null });
    },
    onDrop: (event) => {
      event.preventDefault();
      clearTimeout(this.peekTimeout);
      this.setState({ dropFolderId: null, peekFolderId: null });
      if (!this.ifDraggedFrom(folderId)) this.props.onDrop(folderId === 'unsorted' ? null : folderId);
    }
  })

  renderSameFolderHint = (folderId) =>
    this.state.dropFolderId === folderId && this.ifDraggedFrom(folderId) &&
    <span className="same-folder-hint" role="status">Same folder {this.props.itemName} is already in</span>

  // ___menus
  renderGeneralMenu = () =>
    <div className="folder-menu" role="menu">
      <button type="button" role="menuitem" onClick={() => this.setState({ menu: null, newFolder: { parentId: null, name: '' } })}>New folder</button>
      {this.props.renderGeneralMenuItems(this.closeMenu)}
    </div>

  renderFolderMenu = (folder) => {
    const parent = folder.parentId ? this.props.folders.find((f) => f.id === folder.parentId) : null;
    const movableFolders = this.childrenOf(parent ? parent.id : null).filter((f) => !this.props.ifPinned(f));
    const items = `${this.props.itemName}s`;
    return <div className="folder-menu" role="menu">
      {
        this.state.menu.ifConfirmingDelete ?
          <>
            <span className="question">Delete "{folder.name}"? {parent ? `What's inside moves to "${parent.name}".` : `Its ${items} go to the folder "All".`}</span>
            <button type="button" role="menuitem" className="danger-text" onClick={() => { this.setState({ menu: null }); this.props.onDeleteFolder(folder.id); }}>Delete folder</button>
            <button type="button" role="menuitem" onClick={() => this.setState({ menu: null })}>Cancel</button>
          </> :
          <>
            {this.props.renderFolderMenuItems(folder, this.closeMenu)}
            {
              !this.props.ifPinned(folder) &&
              <button type="button" role="menuitem" onClick={() => this.setState({ menu: null, newFolder: { parentId: folder.id, name: '' } })}>New folder inside</button>
            }
            <button type="button" role="menuitem" onClick={() => this.setState({ menu: null, folderRename: { folderId: folder.id, name: folder.name } })}>Rename</button>
            {
              !this.props.ifPinned(folder) && movableFolders.length > 1 &&
              <span className="move-row">
                <button type="button" role="menuitem" disabled={movableFolders[0].id === folder.id} onClick={() => this.props.onMoveFolder(folder.id, -1)}>← Move left</button>
                <button type="button" role="menuitem" disabled={movableFolders[movableFolders.length - 1].id === folder.id} onClick={() => this.props.onMoveFolder(folder.id, 1)}>Move right →</button>
              </span>
            }
            <button type="button" role="menuitem" className="danger-text" onClick={() => this.setState({ menu: { kind: 'folder', folderId: folder.id, ifConfirmingDelete: true } })}>Delete</button>
          </>
      }
    </div>;
  }

  // ___tabs
  // [claude comment] a click on a menu tab toggles the folder's menu; otherwise the folder opens - and a folder with nothing of its own opens its first nested folder instead
  onTabClick = (folder, ifMenuTab, ifMenuOpen) => {
    if (ifMenuTab) {
      this.setState({ menu: ifMenuOpen ? null : { kind: 'folder', folderId: folder.id } });
    } else {
      this.setState({ menu: null });
      this.props.onSelect(folderTree.folderToShow(this.props.folders, folder.id, this.props.ownCountOf, this.props.ifPinned));
    }
  }

  renderFolderTab = (f) => {
    const selected = this.props.selected;
    if (this.state.folderRename && this.state.folderRename.folderId === f.id) {
      return <input
        autoComplete="off"
        key={f.id}
        id={`folder-rename-${f.id}`}
        className="folder-input"
        value={this.state.folderRename.name}
        onChange={(event) => this.setState({ folderRename: { folderId: f.id, name: event.target.value } })}
        onKeyDown={this.onEnterEscape(this.saveFolderRename, () => this.setState({ folderRename: null }))}
        onBlur={this.saveFolderRename}
        aria-label="Folder name"
        autoFocus
      />;
    } else {
      const ifOnPath = this.pathOf(selected).includes(f);
      // [claude comment] the tab that opens this folder's menu: the open folder's, or that of an empty folder above it (which can't be opened, see onTabClick)
      const ifMenuTab = selected === f.id || (ifOnPath && this.ifEmptyWithFolders(f.id));
      const ifMenuOpen = ifMenuTab && !!this.state.menu && this.state.menu.kind === 'folder' && this.state.menu.folderId === f.id;
      return <span key={f.id} className={`folder-tab-holder ${this.props.ifPinned(f) ? '-pinned' : ''}`}>
        <button
          type="button"
          role="tab"
          aria-selected={selected === f.id}
          aria-haspopup={ifMenuTab ? 'menu' : undefined}
          aria-expanded={ifMenuTab ? ifMenuOpen : undefined}
          className={`folder-tab ${this.props.ifPinned(f) ? '-pinned' : ''} ${selected === f.id ? '-active' : ''} ${selected !== f.id && ifOnPath ? '-open' : ''} ${ifMenuTab ? '-menu-tab' : ''} ${this.dropClassOf(f.id)}`}
          onClick={() => this.onTabClick(f, ifMenuTab, ifMenuOpen)}
          {...this.dropProps(f.id)}
        >
          {this.props.renderMark(f)}
          {f.name}
          <span className="count">
            {this.props.countOf(f.id)}
            {ifMenuTab && <span className="menu-arrow" aria-hidden="true">▾</span>}
          </span>
          {this.renderSameFolderHint(f.id)}
        </button>
        {ifMenuOpen && this.renderFolderMenu(f)}
      </span>;
    }
  }

  renderNewFolderInput = (parentId) =>
    this.state.newFolder && this.state.newFolder.parentId === parentId &&
    <input
      autoComplete="off"
      id="new-folder-name"
      className="folder-input"
      placeholder="Folder name"
      value={this.state.newFolder.name}
      onChange={(event) => this.setState({ newFolder: { parentId, name: event.target.value } })}
      onKeyDown={this.onEnterEscape(this.createFolder, () => this.setState({ newFolder: null }))}
      onBlur={this.createFolder}
      aria-label="New folder name"
      autoFocus
    />

  // [claude comment] a row of tabs under the top one for every open folder that has folders nested in it
  renderNestedRows = () =>
    this.pathOf(this.state.peekFolderId ? this.state.peekFolderId : this.props.selected)
      .filter((f) => this.childrenOf(f.id).length > 0 || (this.state.newFolder && this.state.newFolder.parentId === f.id))
      .map((f) =>
        <div key={f.id} className="folder-tabs -nested" role="tablist" aria-label={`Folders in ${f.name}`}>
          {this.childrenOf(f.id).map(this.renderFolderTab)}
          {this.renderNewFolderInput(f.id)}
        </div>
      )

  render = () => {
    const selected = this.props.selected;
    const topRow = this.childrenOf(null);
    return <div className={css.folderTabs}>
      <div className="folder-tabs" role="tablist">
        {topRow.filter((f) => !this.props.ifPinned(f)).map(this.renderFolderTab)}
        {this.renderNewFolderInput(null)}
        {topRow.filter(this.props.ifPinned).map(this.renderFolderTab)}
        {
          this.ifShowingAll() &&
          <button
            type="button"
            role="tab"
            aria-selected={selected === 'unsorted'}
            className={`folder-tab -all ${selected === 'unsorted' ? '-active' : ''} ${this.dropClassOf('unsorted')}`}
            onClick={() => { this.setState({ menu: null }); this.props.onSelect('unsorted'); }}
            {...this.dropProps('unsorted')}
          >
            All<span className="count">{this.props.ownCountOf(null)}</span>
            {this.renderSameFolderHint('unsorted')}
          </button>
        }
        <span className={`folder-menu-holder ${!this.ifShowingAll() && !topRow.some(this.props.ifPinned) ? '-on-the-right' : ''}`}>
          <button
            type="button"
            className="folder-menu-button"
            onClick={() => this.setState((state) => ({ menu: state.menu && state.menu.kind === 'general' ? null : { kind: 'general' } }))}
            aria-label="Folder options"
            aria-expanded={!!this.state.menu && this.state.menu.kind === 'general'}
          >⋯</button>
          {this.state.menu && this.state.menu.kind === 'general' && this.renderGeneralMenu()}
        </span>
      </div>
      {this.renderNestedRows()}
    </div>;
  }
}

export default FolderTabs;
