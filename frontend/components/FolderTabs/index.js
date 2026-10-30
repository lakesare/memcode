import folderTree from './folderTree';
import phoneMedia from '~/services/phoneMedia';
import Icon from '~/components/Icon';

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
    // [claude comment] (folderId) => what a tab shows: the items in the folder and in the folders nested in it; ownCountOf(folderId) - only those in the folder itself (null for "All"); in the picker both can answer null, for no count
    countOf: PropTypes.func.isRequired,
    ownCountOf: PropTypes.func.isRequired,
    // [claude comment] while an item is dragged: the folder it is in (null for "All"); undefined when nothing is dragged
    draggedFromFolderId: PropTypes.number,
    ifDragging: PropTypes.bool.isRequired,
    // [claude comment] (folderId) => the dragged item was dropped onto that folder's tab (null for "All")
    onDrop: PropTypes.func.isRequired,
    // [claude comment] (folderId, parentId, beforeFolderId) => a folder tab was dropped: into another folder (the middle of its tab), next to one (its left or right edge), or onto "All" (parentId null, the top row) - folders can be dragged only when it's given
    onNestFolder: PropTypes.func,
    // [claude comment] what is in the folders, for texts: 'course' or 'book'
    itemName: PropTypes.string.isRequired,
    onCreateFolder: PropTypes.func.isRequired,
    onRenameFolder: PropTypes.func.isRequired,
    onMoveFolder: PropTypes.func.isRequired,
    onDeleteFolder: PropTypes.func.isRequired,
    // [claude comment] (close) => menu items of the "⋯" menu after "New folder"; (folder, close) => menu items of a folder's menu before the common ones; (folder) => something shown before a tab's name
    renderGeneralMenuItems: PropTypes.func,
    renderFolderMenuItems: PropTypes.func,
    // [claude comment] (folder, close) => menu items right after "New folder inside", for making an item in the folder
    renderNewItemsInside: PropTypes.func,
    renderMark: PropTypes.func,
    renderMarkAfter: PropTypes.func,
    // [claude comment] how many items there are in all - given when the picker on a phone offers to show every item (selected 'everything')
    everythingCount: PropTypes.number,
    // [claude comment] false while ownCountOf can still grow (the user page before its server copy arrives) - an open folder that looks empty then isn't swapped for its nested folder yet
    ifCountsComplete: PropTypes.bool,
    // [claude comment] someone else's public folders - only opened, no menus
    ifReadOnly: PropTypes.bool,
    // [claude comment] the name of the tab of the items in no folder
    allName: PropTypes.string,
    // [claude comment] the folder picker of a phone on every screen - for choosing a folder (in ImportCoursesModal)
    ifPicker: PropTypes.bool,
    // [claude comment] "All" is offered even while nothing is in no folder - for choosing where a course goes (TabEditCourseDetails)
    ifAllAlwaysShown: PropTypes.bool
  }

  static defaultProps = {
    renderGeneralMenuItems: () => null,
    renderFolderMenuItems: () => null,
    renderNewItemsInside: () => null,
    renderMark: () => null,
    renderMarkAfter: () => null,
    ifCountsComplete: true,
    ifReadOnly: false,
    allName: 'All',
    ifPicker: false,
    ifAllAlwaysShown: false
  }

  state = {
    // [claude comment] { parentId, name } - parentId null for a top-level folder
    newFolder: null,
    folderRename: null,
    // [claude comment] null | { kind: 'general' } (the "⋯") | { kind: 'folder', folderId, ifConfirmingDelete } (under that folder's tab)
    menu: null,
    dropFolderId: null,
    // [claude comment] while dragging: the folder whose nested folders are shown after holding the item over its tab, so it can be dropped into one of them
    peekFolderId: null,
    // [claude comment] the folder whose tab is being dragged, and where over the tab under it: 'before', 'into' or 'after'
    draggedFolderId: null,
    dropZone: null,
    // [claude comment] on a phone the tabs are a folder picker, with the open folder's options in the "⋯" menu
    ifPhone: phoneMedia.ifPhone()
  }

  componentDidMount = () => {
    this.avoidEmptySelection();
    document.addEventListener('pointerdown', this.onDocumentPointerDown);
    document.addEventListener('dragstart', this.closeMenu);
    document.addEventListener('dragend', this.onDocumentDragEnd);
    this.unsubscribePhoneMedia = phoneMedia.subscribe(() => this.setState({ ifPhone: phoneMedia.ifPhone(), menu: null }));
  }

  componentWillUnmount = () => {
    this.unsubscribePhoneMedia();
    document.removeEventListener('pointerdown', this.onDocumentPointerDown);
    document.removeEventListener('dragstart', this.closeMenu);
    document.removeEventListener('dragend', this.onDocumentDragEnd);
    clearTimeout(this.peekTimeout);
  }

  onDocumentPointerDown = (event) => {
    if (this.state.menu && !event.target.closest('.folder-menu, .folder-menu-button, .folder-tab.-menu-tab, .folder-picker-button')) this.closeMenu();
  }

  onDocumentDragEnd = () => {
    clearTimeout(this.peekTimeout);
    this.setState({ dropFolderId: null, peekFolderId: null, draggedFolderId: null, dropZone: null });
  }

  // [claude comment] "All" shows only while something is in no folder - and during a drag, so things can be dragged back out of folders
  ifShowingAll = () =>
    this.props.ifAllAlwaysShown || this.props.folders.length === 0 || this.props.ownCountOf(null) > 0 || this.props.ifDragging || this.state.draggedFolderId !== null

  componentDidUpdate = () => {
    this.avoidEmptySelection();
  }

  // [claude comment] "All" emptied while open (its last item moved into a folder) - the leftmost folder opens instead; an open folder with nothing of its own but nested folders opens its first nested folder (as clicking its tab does) - not on a phone, where the nested folders show under it
  avoidEmptySelection = () => {
    const selected = this.props.selected;
    if (selected === 'unsorted' && !this.ifShowingAll()) {
      const first = this.childrenOf(null)[0];
      if (first) this.props.onSelect(folderTree.folderToShow(this.props.folders, first.id, this.props.ownCountOf, this.props.ifPinned));
    } else if (typeof selected === 'number' && !this.state.ifPhone && !this.props.ifPicker && this.props.ifCountsComplete && !this.props.ifDragging && this.ifEmptyWithFolders(selected)) {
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

  // [claude comment] the left quarter of a tab puts the dragged folder before it, the right quarter after it, the middle into it; "All" moves it to the end of the top row
  dropZoneOf = (event, folderId) => {
    if (folderId === 'unsorted') return 'into';
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    return x < 0.25 ? 'before' : (x > 0.75 ? 'after' : 'into');
  }

  // [claude comment] { parentId, beforeFolderId } for the dragged folder dropped there, or null where it can't go (or would stay where it is)
  folderDropOf = (folderId, zone) => {
    const folders = this.props.folders;
    const dragged = folders.find((f) => f.id === this.state.draggedFolderId);
    const target = folderId === 'unsorted' ? null : folders.find((f) => f.id === folderId);
    let drop;
    if (!target) {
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

  dropClassOf = (folderId) =>
    this.state.dropFolderId !== folderId ? '' :
    this.state.draggedFolderId !== null ?
      (this.folderDropOf(folderId, this.state.dropZone) ? { before: '-drop-before', into: '-drop-target', after: '-drop-after' }[this.state.dropZone] : '') :
    (this.ifDraggedFrom(folderId) ? '-same-folder' : '-drop-target')

  dropProps = (folderId) => ({
    onDragOver: (event) => {
      if (!this.props.ifDragging && this.state.draggedFolderId === null) return;
      const zone = this.state.draggedFolderId !== null ? this.dropZoneOf(event, folderId) : null;
      if (zone !== this.state.dropZone) this.setState({ dropZone: zone });
      // [claude comment] the folder the dragged item is already in takes no drop - its tab says so instead
      if (this.state.draggedFolderId !== null ? this.folderDropOf(folderId, zone) : !this.ifDraggedFrom(folderId)) {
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
      const draggedFolderId = this.state.draggedFolderId;
      const drop = draggedFolderId !== null ? this.folderDropOf(folderId, this.dropZoneOf(event, folderId)) : null;
      this.setState({ dropFolderId: null, peekFolderId: null, draggedFolderId: null, dropZone: null });
      if (draggedFolderId !== null) {
        if (drop) this.props.onNestFolder(draggedFolderId, drop.parentId, drop.beforeFolderId);
      } else if (!this.ifDraggedFrom(folderId)) {
        this.props.onDrop(folderId === 'unsorted' ? null : folderId);
      }
    }
  })

  // [claude comment] a folder tab is dragged onto another folder's tab to go into it - the pinned folder stays where it is
  dragProps = (folder) =>
    this.props.onNestFolder && !this.props.ifReadOnly && !this.props.ifPinned(folder) ? {
      draggable: true,
      onDragStart: (event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', folder.name);
        this.setState({ draggedFolderId: folder.id, menu: null });
      }
    } : {}

  renderSameFolderHint = (folderId) =>
    this.state.draggedFolderId === null && this.state.dropFolderId === folderId && this.ifDraggedFrom(folderId) &&
    <span className="same-folder-hint" role="status">Same folder {this.props.itemName} is already in</span>

  // ___menus
  // [claude comment] on a phone the open folder's options come after the general ones
  renderGeneralMenu = () => {
    const folder = this.state.ifPhone ? this.selectedFolder() : null;
    return <div className="folder-menu" role="menu">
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

  renderFolderMenu = (folder) =>
    <div className="folder-menu" role="menu">{this.renderFolderOptions(folder)}</div>

  renderFolderOptions = (folder) => {
    const parent = folder.parentId ? this.props.folders.find((f) => f.id === folder.parentId) : null;
    const movableFolders = this.childrenOf(parent ? parent.id : null).filter((f) => !this.props.ifPinned(f));
    const items = `${this.props.itemName}s`;
    return <>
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
            {this.props.renderNewItemsInside(folder, this.closeMenu)}
            <button type="button" role="menuitem" onClick={() => this.setState({ menu: null, folderRename: { folderId: folder.id, name: folder.name } })}>Rename folder</button>
            {
              // [claude comment] where folder tabs can be dragged, they are moved by dragging instead
              !this.props.ifPinned(folder) && movableFolders.length > 1 && (this.state.ifPhone || !this.props.onNestFolder) &&
              <span className="move-row">
                <button type="button" role="menuitem" disabled={movableFolders[0].id === folder.id} onClick={() => this.props.onMoveFolder(folder.id, -1)}>{this.state.ifPhone ? '↑ move up' : '← move left'}</button>
                <button type="button" role="menuitem" disabled={movableFolders[movableFolders.length - 1].id === folder.id} onClick={() => this.props.onMoveFolder(folder.id, 1)}>{this.state.ifPhone ? 'move down ↓' : 'move right →'}</button>
              </span>
            }
            <button type="button" role="menuitem" className="danger-text" onClick={() => this.setState((state) => ({ menu: { ...state.menu, ifConfirmingDelete: true } }))}>Delete folder</button>
          </>
      }
    </>;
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
      const ifMenuTab = !this.props.ifReadOnly && (selected === f.id || (ifOnPath && this.ifEmptyWithFolders(f.id)));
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
          {...this.dragProps(f)}
        >
          {f.name}
          {this.props.renderMark(f)}
          {this.props.renderMarkAfter(f)}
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

  // ___picker (on a phone)
  selectedFolder = () =>
    typeof this.props.selected === 'number' ? this.props.folders.find((f) => f.id === this.props.selected) : null

  renderGeneralMenuHolder = (className) =>
    !this.props.ifReadOnly &&
    <span className={`folder-menu-holder ${className}`}>
      <button
        type="button"
        className="folder-menu-button"
        onClick={() => this.setState((state) => ({ menu: state.menu && state.menu.kind === 'general' ? null : { kind: 'general' } }))}
        aria-label="Folder options"
        aria-expanded={!!this.state.menu && this.state.menu.kind === 'general'}
      >⋯</button>
      {this.state.menu && this.state.menu.kind === 'general' && this.renderGeneralMenu()}
    </span>

  renderPickerItem = (key, name, count, depth, mark, markAfter) =>
    <button
      key={key}
      type="button"
      role="option"
      aria-selected={this.props.selected === key}
      className={`picker-item ${depth > 0 ? '-nested' : ''} ${this.props.selected === key ? '-active' : ''}`}
      style={{ paddingLeft: 12 + (depth * 18) }}
      onClick={() => { this.setState({ menu: null }); this.props.onSelect(key); }}
    >
      <span className="name">{name}{mark}{markAfter}</span>
      {count !== null && <span className="count">{count}</span>}
    </button>

  // [claude comment] every folder, the nested ones indented under the folder they are in
  renderPickerFolders = (parentId, depth) =>
    this.childrenOf(parentId).flatMap((f) => [
      this.renderPickerItem(f.id, f.name, this.props.countOf(f.id), depth, this.props.renderMark(f), this.props.renderMarkAfter(f)),
      ...this.renderPickerFolders(f.id, depth + 1)
    ])

  renderPickerInput = () =>
    this.state.folderRename ?
      <input
        autoComplete="off"
        className="folder-input"
        value={this.state.folderRename.name}
        onChange={(event) => this.setState({ folderRename: { folderId: this.state.folderRename.folderId, name: event.target.value } })}
        onKeyDown={this.onEnterEscape(this.saveFolderRename, () => this.setState({ folderRename: null }))}
        onBlur={this.saveFolderRename}
        aria-label="Folder name"
        autoFocus
      /> :
      this.renderNewFolderInput(this.state.newFolder.parentId)

  renderPicker = () => {
    const selected = this.props.selected;
    const folder = this.selectedFolder();
    const ifOpen = !!this.state.menu && this.state.menu.kind === 'picker';
    const everything = `Every ${this.props.itemName}`;
    return <div className={`${css.folderTabs} -phone`}>
      <div className="folder-tabs -picker">
        {
          this.state.folderRename || this.state.newFolder ?
            this.renderPickerInput() :
            <span className="folder-tab-holder picker-holder">
              <button
                type="button"
                className="folder-picker-button"
                aria-haspopup="listbox"
                aria-expanded={ifOpen}
                onClick={() => this.setState({ menu: ifOpen ? null : { kind: 'picker' } })}
              >
                <span className="name">
                  {folder ? folder.name : (selected === 'unsorted' ? this.props.allName : everything)}
                  {folder && this.props.renderMarkAfter(folder)}
                </span>
                <Icon name="expand_more" className="chevron"/>
              </button>
              {
                ifOpen &&
                <div className="folder-menu picker-list" role="listbox">
                  {this.renderPickerFolders(null, 0)}
                  {this.ifShowingAll() && this.renderPickerItem('unsorted', this.props.allName, this.props.ownCountOf(null), 0, null)}
                  {this.props.everythingCount !== undefined && this.renderPickerItem('everything', everything, this.props.everythingCount, 0, null)}
                </div>
              }
            </span>
        }
        {this.renderGeneralMenuHolder('-on-the-right')}
      </div>
    </div>;
  }

  render = () => {
    if (this.state.ifPhone || this.props.ifPicker) return this.renderPicker();
    const selected = this.props.selected;
    const topRow = this.childrenOf(null);
    return <div className={css.folderTabs}>
      <div className="folder-tabs -top" role="tablist">
        <div className="left-tabs">
          {topRow.filter((f) => !this.props.ifPinned(f)).map(this.renderFolderTab)}
          {this.renderNewFolderInput(null)}
        </div>
        <div className="right-tabs">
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
              {this.props.allName}<span className="count">{this.props.ownCountOf(null)}</span>
              {this.renderSameFolderHint('unsorted')}
            </button>
          }
          {this.renderGeneralMenuHolder(!this.ifShowingAll() && !topRow.some(this.props.ifPinned) ? '-on-the-right' : '')}
        </div>
      </div>
      {this.renderNestedRows()}
    </div>;
  }
}

export default FolderTabs;
