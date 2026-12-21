import { Link } from 'react-router';
import Main from '~/appComponents/Main';
import offlineApi from '~/services/offline/offlineApi';
import readerCache from '~/services/offline/readerCache';
import withRouter from '~/services/withRouter';
import { uploadPdf, forgetPdfBytes, addLink, putPdfBytes } from '~/services/pdf/loadPdf';
import BookmarksModal from './BookmarksModal';
import PdfFlashcardList from '~/components/PdfFlashcards/PdfFlashcardList';
import BookNameFormatModal from './BookNameFormatModal';
import FolderPath from '~/components/FolderPath';
import SettingsDuck from '~/ducks/SettingsDuck';
import folderTree from '~/components/FolderTabs/folderTree';
import Icon from '~/components/Icon';

import css from './index.scss';


const ifPinned = folderTree.ifTopLevelNamed('Articles');

const spineColors = ['#4b4f7a', '#6d5f96', '#3f6f6a', '#7a5a52', '#5a6b8c', '#806a3e', '#5b4a6e', '#476b55'];

const wideScreenQuery = '(min-width: 700px)';

const folderInSearch = (search) => {
  const folder = new URLSearchParams(search).get('folder');
  return folder === 'all' || folder === 'everything' ? 'everything' : (folderTree.ifUnsortedKey(folder) ? folder : (Number(folder) ? Number(folder) : null));
};

const folderIdOfSelection = (selected) =>
  typeof selected === 'number' ? selected : (folderTree.ifUnsortedKey(selected) ? folderTree.folderIdOfUnsortedKey(selected) : null);

class Page_pdfs extends React.Component {
  static propTypes = {
    history: PropTypes.object.isRequired,
    location: PropTypes.object.isRequired,
    nOfQueuedChanges: PropTypes.number.isRequired,
    Settings: PropTypes.object.isRequired,
    SettingsActions: PropTypes.object.isRequired
  }

  state = {
    linkDraft: null,
    linkStatus: null,
    status: 'loading',
    pdfs: [],
    folders: [],
    // [claude comment] 'unsorted' (the books in no folder), 'unsorted-<id>' (the books lying in a folder next to its subfolders), 'everything' (by clicking the "Books" heading - the books in no folder, then a section for each folder) or a folder id - kept in the address as ?folder=unsorted / all / <id>, else starts on the focused folder, or the leftmost one
    selectedFolder: folderInSearch(this.props.location.search),
    // [claude comment] the book just come back from with the reader's "back" - its folder is opened and the book briefly highlighted
    highlightedPdfId: null,
    draggedPdfId: null,
    // [claude comment] where a dragged book would be dropped in the list: { pdfId, ifAfter } - a line is shown above or below that book
    dropRow: null,
    upload: null,
    uploadError: null,
    confirmDeleteId: null,
    renamingId: null,
    renameValue: '',
    bookmarksPdf: null,
    // [claude comment] { pdf, flashcards } - the words flashcards were made from in a book, opened from its "n flashcards"
    flashcardsOf: null,
    // [claude comment] the book whose "⋯" menu is open, and which part of the menu shows ('main' or 'move')
    menu: null,
    ifRenamingBooks: false,
    // [claude comment] on a narrow screen the folders unfold under the heading
    ifFoldersOpen: false,
    ifPageMenuOpen: false,
    ifConfirmingFolderDelete: false,
    folderContextMenu: null,
    // [claude comment] the shelf is open - done books show in the lists (in green) and count in the folders' numbers
    ifShowingDone: localStorage.getItem('booksShowingDone') === 'true',
    ifDraggedOverShelf: false,
    ifWideScreen: window.matchMedia(wideScreenQuery).matches
  }

  componentDidMount = () => {
    this.wideScreen = window.matchMedia(wideScreenQuery);
    this.wideScreen.addEventListener('change', this.onWideScreenChange);
    document.addEventListener('pointerdown', this.onDocumentPointerDown);
    // [claude comment] the memread extension says when a save of its has changed the library (browser-extension/memcodeLogin.js)
    window.addEventListener('memread-books-changed', this.load);
    this.fromBookId = this.props.location.state && this.props.location.state.fromBookId ? this.props.location.state.fromBookId : null;
    if (this.fromBookId) this.props.history.replace(`${this.props.location.pathname}${this.props.location.search}`);
    this.showSaved();
    this.load();
    if (new URLSearchParams(this.props.location.search).get('shared')) this.uploadSharedBooks();
  }

  // [claude comment] lights a book's row up for a moment - taken off first, so the animation starts again for a book that is still lit
  highlightPdf = (pdfId, scrollBlock) => {
    this.highlightScrollBlock = scrollBlock;
    this.setState({ highlightedPdfId: null }, () => requestAnimationFrame(() => !this.unmounted && this.setState({ highlightedPdfId: pdfId })));
  }

  componentDidUpdate = (prevProps, prevState) => {
    if (this.state.folderContextMenu) this.placeFolderContextMenu();
    if (this.state.selectedFolder !== null && this.state.selectedFolder !== folderInSearch(this.props.location.search)) {
      const params = new URLSearchParams(this.props.location.search);
      params.set('folder', this.state.selectedFolder === 'everything' ? 'all' : this.state.selectedFolder);
      this.props.history.replace(`${this.props.location.pathname}?${params}`);
    }
    // [claude comment] what was done offline has reached the server - the list is read again, with the ids and titles the server gave to books added offline
    if (prevProps.nOfQueuedChanges > 0 && this.props.nOfQueuedChanges === 0) this.load();
    if (this.state.highlightedPdfId && this.state.highlightedPdfId !== prevState.highlightedPdfId) {
      const row = document.querySelector(`[data-pdf-id="${this.state.highlightedPdfId}"]`);
      if (row) row.scrollIntoView({ block: this.highlightScrollBlock ? this.highlightScrollBlock : 'center' });
      this.highlightScrollBlock = null;
      clearTimeout(this.highlightTimeout);
      this.highlightTimeout = setTimeout(() => this.setState({ highlightedPdfId: null }), 2400);
    }
  }

  componentWillUnmount = () => {
    this.unmounted = true;
    this.wideScreen.removeEventListener('change', this.onWideScreenChange);
    document.removeEventListener('pointerdown', this.onDocumentPointerDown);
    window.removeEventListener('memread-books-changed', this.load);
    clearTimeout(this.highlightTimeout);
    clearTimeout(this.savingTimeout);
    clearTimeout(this.copiedTimeout);
  }

  onWideScreenChange = (event) => this.setState({ ifWideScreen: event.matches })

  onDocumentPointerDown = (event) => {
    if (this.state.menu && !event.target.closest('.book-menu, .menu-button')) this.setState({ menu: null });
    if (this.state.ifPageMenuOpen && !event.target.closest('.page-menu-holder')) this.closePageMenu();
    if (this.state.folderContextMenu && !event.target.closest('.folder-context-menu')) this.closeFolderContextMenu();
  }

  closePageMenu = () => this.setState({ ifPageMenuOpen: false, ifConfirmingFolderDelete: false })

  closeFolderContextMenu = () => this.setState({ folderContextMenu: null })

  // [claude comment] the name field opens in the folder list - on a narrow screen the list unfolds first
  inFolderList = (action) =>
    this.setState(
      (state) => ({ ifPageMenuOpen: false, ifConfirmingFolderDelete: false, folderContextMenu: null, ifFoldersOpen: state.ifWideScreen ? state.ifFoldersOpen : true }),
      () => this.folderPath && action(this.folderPath)
    )

  startNewFolder = (parentId) => this.inFolderList((folderPath) => folderPath.startNewFolder(parentId))

  startFolderRename = (folder) => this.inFolderList((folderPath) => folderPath.startFolderRename(folder))

  toggleShowingDone = () =>
    this.setState((state) => ({ ifShowingDone: !state.ifShowingDone }), () => localStorage.setItem('booksShowingDone', String(this.state.ifShowingDone)))

  // [claude comment] "New folder", then the options of the open folder
  renderPageMenuItems = () => {
    const folder = typeof this.state.selectedFolder === 'number' ? this.state.folders.find((f) => f.id === this.state.selectedFolder) : null;
    if (folder && this.state.ifConfirmingFolderDelete) {
      return this.renderFolderDeleteQuestion(folder, this.closePageMenu);
    } else {
      return <>
        <button type="button" role="menuitem" onClick={() => this.startNewFolder(null)}><Icon name="create_new_folder"/>New folder</button>
        {
          folder &&
          <>
            <span className="separator"/>
            <span className="menu-heading">{folder.name}</span>
            {this.renderFolderOptions(folder, () => this.setState({ ifConfirmingFolderDelete: true }))}
          </>
        }
      </>;
    }
  }

  renderFolderOptions = (folder, askToDelete) =>
    <>
      {!ifPinned(folder) && <button type="button" role="menuitem" onClick={() => this.startNewFolder(folder.id)}><Icon name="create_new_folder"/>New subfolder</button>}
      {this.renderFocusMenuItem(folder)}
      <button type="button" role="menuitem" onClick={() => this.startFolderRename(folder)}><Icon name="edit"/>Rename</button>
      <button type="button" role="menuitem" className="danger-text" onClick={askToDelete}><Icon name="delete"/>Delete</button>
    </>

  renderFolderDeleteQuestion = (folder, close) => {
    const parent = folder.parentId ? this.state.folders.find((f) => f.id === folder.parentId) : null;
    return <>
      <span className="question">Delete "{folder.name}"? {parent ? `What's inside moves to "${parent.name}".` : 'Its books go to "Unsorted".'}</span>
      <button type="button" role="menuitem" className="danger-text" onClick={() => { close(); this.deleteFolder(folder.id); }}><Icon name="delete"/>Delete</button>
      <button type="button" role="menuitem" onClick={close}>Cancel</button>
    </>;
  }

  openFolderContextMenu = (folder, event) =>
    this.setState({ folderContextMenu: { folderId: folder.id, x: event.clientX, y: event.clientY }, ifPageMenuOpen: false, ifConfirmingFolderDelete: false, menu: null })

  placeFolderContextMenu = () => {
    const menu = this.folderContextMenuEl;
    if (!menu) return;
    const { x, y } = this.state.folderContextMenu;
    const ifFitsBelow = y + menu.offsetHeight + 8 <= window.innerHeight;
    const ifFitsRight = x + menu.offsetWidth + 8 <= window.innerWidth;
    menu.style.top = ifFitsBelow ? `${y}px` : '';
    menu.style.bottom = ifFitsBelow ? '' : `${window.innerHeight - y}px`;
    menu.style.left = ifFitsRight ? `${x}px` : '';
    menu.style.right = ifFitsRight ? '' : `${window.innerWidth - x}px`;
  }

  renderFolderContextMenu = () => {
    const { folderId, ifConfirmingDelete } = this.state.folderContextMenu;
    const folder = this.state.folders.find((f) => f.id === folderId);
    if (!folder) return null;
    return <div className="page-menu folder-context-menu" role="menu" ref={(menu) => { this.folderContextMenuEl = menu; }}>
      {
        ifConfirmingDelete ?
          this.renderFolderDeleteQuestion(folder, this.closeFolderContextMenu) :
          this.renderFolderOptions(folder, () => this.setState((state) => ({ folderContextMenu: { ...state.folderContextMenu, ifConfirmingDelete: true } })))
      }
    </div>;
  }

  load = () =>
    Promise.all([readerCache.getMyPdfs(), readerCache.getMyFolders()])
      .then(([pdfs, folders]) => {
        clearTimeout(this.savingTimeout);
        if (!this.unmounted && pdfs.some((pdf) => !pdf.s3Key)) this.savingTimeout = setTimeout(this.load, 2000);
        return [pdfs, folders];
      })
      .then(([pdfs, folders]) => this.setState((state) => this.loadedState(state, pdfs, folders)))
      .catch(() => this.setState((state) => (state.status === 'success' ? null : { status: 'failure' })))

  // [claude comment] the library as last saved on this device, shown at once while the server's answer is on its way - from memory before the first paint when the library was open before
  showSaved = () => {
    const pdfs = readerCache.getSavedInMemory('getMyPdfs');
    const folders = readerCache.getSavedInMemory('getMyFolders');
    if (pdfs && folders) {
      this.setState((state) => this.loadedState(state, pdfs, folders));
    } else {
      Promise.all([readerCache.getSaved('getMyPdfs'), readerCache.getSaved('getMyFolders')])
        .then(([savedPdfs, savedFolders]) => {
          if (savedPdfs && savedFolders && !this.unmounted && this.state.status === 'loading') this.setState((state) => this.loadedState(state, savedPdfs, savedFolders));
        });
    }
  }

  loadedState = (state, pdfs, folders) => {
    // [claude comment] the library opens on the focused folder, or the leftmost one
    const focusedFolder = folders.find((f) => f.id === this.props.Settings.focusedBookFolderId);
    const defaultFolder = focusedFolder ? focusedFolder : folders.find((f) => !f.parentId && !ifPinned(f));
    const ifSelectedExists = state.selectedFolder === 'everything' || state.selectedFolder === 'unsorted' || folders.some((f) => f.id === folderIdOfSelection(state.selectedFolder));
    const fromBook = this.fromBookId ? pdfs.find((p) => p.id === this.fromBookId) : null;
    this.fromBookId = null;
    if (fromBook) {
      return {
        status: 'success', pdfs, folders, highlightedPdfId: fromBook.id,
        selectedFolder: fromBook.folderId && folders.some((f) => f.id === fromBook.folderId) ? fromBook.folderId : 'unsorted'
      };
    } else {
      return {
        status: 'success',
        pdfs,
        folders,
        selectedFolder: ifSelectedExists ? state.selectedFolder : (defaultFolder ? defaultFolder.id : 'everything')
      };
    }
  }

  // [claude comment] the folder new books go into - none for "Unsorted" and the every-book view
  currentFolderId = () => folderIdOfSelection(this.state.selectedFolder)

  onFileChosen = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    this.uploadFiles(files);
  }

  // [claude comment] books shared from another app were put in this cache by the service worker
  // [claude comment] links shared from another app wait in the same cache, as small json files
  uploadSharedBooks = async () => {
    this.props.history.replace('/books');
    if (!('caches' in window)) return;
    const cache = await caches.open('shared-books');
    const allRequests = await cache.keys();
    const linkRequests = allRequests.filter((request) => request.url.includes('/shared-links/'));
    const requests = allRequests.filter((request) => !request.url.includes('/shared-links/'));
    const links = await Promise.all(linkRequests.map(async (request) => (await (await cache.match(request)).json()).url));
    await Promise.all(linkRequests.map((request) => cache.delete(request)));
    for (const url of links) await this.addLinkFrom(url);
    const files = await Promise.all(requests.map(async (request) => {
      const response = await cache.match(request);
      const blob = await response.blob();
      return new File([blob], decodeURIComponent(response.headers.get('X-File-Name') || 'Shared book.pdf'), { type: blob.type });
    }));
    await Promise.all(requests.map((request) => cache.delete(request)));
    if (files.length > 0) this.uploadFiles(files);
  }

  addLinkFrom = async (url) => {
    if (!url || !url.trim()) return;
    this.setState({ linkStatus: 'adding', uploadError: null });
    try {
      const pdf = await addLink(url.trim()).catch((error) => {
        if (error instanceof TypeError) {
          // [claude comment] offline - the link waits in the queue, the server reads the page once it's reachable
          const articlesFolder = this.state.folders.find(ifPinned);
          return offlineApi.PdfFileApi.fromLink(false, { url: url.trim(), folderId: articlesFolder ? articlesFolder.id : null }).then(() => ({ ifQueued: true, folderId: articlesFolder ? articlesFolder.id : null }));
        } else {
          throw error;
        }
      });
      if (pdf.ifQueued) {
        await this.load();
        this.setState({ linkDraft: null, linkStatus: null, selectedFolder: pdf.folderId ? pdf.folderId : 'unsorted' });
        return;
      } else if (pdf.folderId) {
        this.setState({ linkDraft: null, linkStatus: null, selectedFolder: pdf.folderId });
      } else {
        // [claude comment] a link to a pdf or epub file is a book, and goes into the open folder as an uploaded one does
        const folderId = this.currentFolderId();
        if (folderId) await offlineApi.PdfApi.movePdf(false, { pdfId: pdf.id, folderId }, { pdfId: pdf.id });
        this.setState({ linkDraft: null, linkStatus: null });
      }
      this.load();
    } catch (error) {
      this.setState({ linkStatus: null, uploadError: `${url.trim()}: ${error.message}` });
    }
  }

  renderLinkForm = () => {
    if (this.state.linkDraft === null) return null;
    const ifAdding = this.state.linkStatus === 'adding';
    return <form className="link-form" onSubmit={(event) => { event.preventDefault(); this.addLinkFrom(this.state.linkDraft); }}>
      <input
        autoComplete="off"
        id="add-link-url"
        type="url"
        placeholder="https://… an article, a blog post, a Substack post"
        value={this.state.linkDraft}
        onChange={(event) => this.setState({ linkDraft: event.target.value })}
        onKeyDown={(event) => event.key === 'Escape' && this.setState({ linkDraft: null })}
        disabled={ifAdding}
        aria-label="Link to add"
        autoFocus
      />
      <button type="button" className="cancel" onClick={() => this.setState({ linkDraft: null })} disabled={ifAdding}>Cancel</button>
      <button type="submit" disabled={ifAdding || !this.state.linkDraft.trim()}>{ifAdding ? 'Adding…' : 'Add'}</button>
    </form>;
  }

  uploadFiles = async (files) => {
    const folderId = this.currentFolderId();
    for (const file of files) {
      this.setState({ upload: { name: file.name, loaded: 0, total: file.size }, uploadError: null });
      try {
        const pdf = await uploadPdf(file, (loaded, total) => this.setState({ upload: { name: file.name, loaded, total } }))
          .catch((error) => (error instanceof TypeError ? this.uploadOffline(file) : Promise.reject(error)));
        if (folderId) await offlineApi.PdfApi.movePdf(false, { pdfId: pdf.id, folderId }, { pdfId: pdf.id });
      } catch (error) {
        this.setState({ uploadError: `${file.name}: ${error.message}` });
      }
    }
    this.setState({ upload: null });
    this.load();
  }

  // [claude comment] the server can't be reached - the book is kept on this device (readable from there) and uploaded from the queue later
  uploadOffline = async (file) => {
    const pdf = await offlineApi.PdfFileApi.upload(false, { file });
    await putPdfBytes(pdf.id, file).catch(() => {});
    return pdf;
  }

  openFlashcards = (pdf) => {
    readerCache.getPdf(pdf.id)
      .then(({ flashcards }) => !this.unmounted && this.setState({ flashcardsOf: { pdf, flashcards } }))
      .catch(() => this.setState({ uploadError: `${pdf.title}: couldn't load its flashcards - check your connection.` }));
  }

  // ___books
  deletePdf = (pdfId) => {
    const pdf = this.state.pdfs.find((p) => p.id === pdfId);
    this.setState((state) => ({ pdfs: state.pdfs.filter((p) => p.id !== pdfId), confirmDeleteId: null }));
    if (pdf) forgetPdfBytes(pdf);
    offlineApi.PdfApi.deletePdf(false, { pdfId }, { pdfId }).catch(this.load);
  }

  startRename = (pdf) => {
    this.setState({ renamingId: pdf.id, renameValue: pdf.title, confirmDeleteId: null, menu: null });
  }

  renamePdf = (pdfId, title, namedFormat) => {
    this.setState((state) => ({ pdfs: state.pdfs.map((p) => (p.id === pdfId ? { ...p, title, namedFormat } : p)) }));
    offlineApi.PdfApi.updatePdf(false, { pdfId, title, namedFormat }, { pdfId }).catch(this.load);
  }

  markNamed = (pdfId, namedFormat) => {
    this.setState((state) => ({ pdfs: state.pdfs.map((p) => (p.id === pdfId ? { ...p, namedFormat } : p)) }));
    offlineApi.PdfApi.updatePdf(false, { pdfId, namedFormat }, { pdfId }).catch(this.load);
  }

  saveRename = () => {
    const pdfId = this.state.renamingId;
    const title = this.state.renameValue.trim();
    const pdf = this.state.pdfs.find((p) => p.id === pdfId);
    this.setState({ renamingId: null });
    if (!pdf || !title || title === pdf.title) return;
    this.setState((state) => ({ pdfs: state.pdfs.map((p) => (p.id === pdfId ? { ...p, title, namedFormat: 'manual' } : p)) }));
    offlineApi.PdfApi.updatePdf(false, { pdfId, title }, { pdfId }).catch(this.load);
  }

  markDone = (pdfId, done) => {
    this.setState((state) => ({ menu: state.ifShowingDone ? state.menu : null, pdfs: state.pdfs.map((p) => (p.id === pdfId ? { ...p, doneAt: done ? new Date().toISOString() : null } : p)) }));
    offlineApi.PdfApi.updatePdf(false, { pdfId, done }, { pdfId }).catch(this.load);
  }

  // [claude comment] the done books of the open folder and the folders nested in it - every done book on the every-book view
  doneOfSelection = () => {
    const selected = this.state.selectedFolder;
    const folderIds = selected === 'everything' ? null : (typeof selected === 'number' ? folderTree.treeOf(this.state.folders, selected, ifPinned) : [folderIdOfSelection(selected)]);
    return this.state.pdfs.filter((p) => p.doneAt && (folderIds === null || folderIds.includes(this.folderIdOf(p))));
  }

  // [claude comment] it lands on top of the folder's books, as the server puts it there too
  movePdf = (pdfId, folderId) => {
    this.setState((state) => {
      const positions = state.pdfs.filter((p) => p.id !== pdfId && (p.folderId ? p.folderId : null) === folderId).map((p) => p.position);
      return {
        menu:  null,
        pdfs:  state.pdfs.map((p) => (p.id === pdfId ? { ...p, folderId, position: positions.length ? Math.max(...positions) + 1 : p.position } : p))
      };
    });
    offlineApi.PdfApi.movePdf(false, { pdfId, folderId }, { pdfId }).catch(this.load);
  }

  // ___folders
  childrenOf = (parentId) => folderTree.childrenOf(this.state.folders, parentId, ifPinned)

  createFolder = (name, parentId) => {
    offlineApi.PdfApi.createFolder(false, { name, parentId })
      .then((folder) => this.setState((state) => ({ folders: [...state.folders, folder] })))
      .catch(this.load);
  }

  renameFolder = (folderId, name) => {
    this.setState((state) => ({ folders: state.folders.map((f) => (f.id === folderId ? { ...f, name } : f)) }));
    offlineApi.PdfApi.renameFolder(false, { folderId, name }).catch(this.load);
  }

  // [claude comment] swaps the folder with its neighbour in its row of tabs
  moveFolder = (folderId, direction) => {
    this.setState((state) => ({ folders: folderTree.swapWithNeighbour(state.folders, folderId, direction, ifPinned) }));
    offlineApi.PdfApi.moveFolder(false, { folderId, direction }).catch(this.load);
  }

  nestFolder = (folderId, parentId, beforeFolderId) => {
    this.setState((state) => ({ folders: folderTree.nestedInto(state.folders, folderId, parentId, beforeFolderId) }));
    offlineApi.PdfApi.nestFolder(false, { folderId, parentId, beforeFolderId }).catch(this.load);
  }

  // [claude comment] the books and folders inside move up into the folder it was in (as deleteFolder on the server does)
  deleteFolder = (folderId) => {
    this.setState((state) => {
      const { folders, parentId } = folderTree.withoutFolder(state.folders, folderId);
      return {
        folders,
        pdfs: state.pdfs.map((p) => (p.folderId === folderId ? { ...p, folderId: parentId } : p)),
        selectedFolder: parentId ? parentId : 'unsorted'
      };
    });
    offlineApi.PdfApi.deleteFolder(false, { folderId }).catch(this.load);
  }

  onEnterEscape = (onEnter, onEscape) => (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onEnter();
    } else if (event.key === 'Escape') {
      onEscape();
    }
  }

  // ___dragging books into folders
  // [claude comment] a book dragged by its row onto a folder tab (or "All") goes into that folder
  onBookDragStart = (event, pdf) => {
    event.dataTransfer.setData('text/plain', String(pdf.id));
    event.dataTransfer.effectAllowed = 'move';
    this.setState({ draggedPdfId: pdf.id, menu: null });
  }

  onBookDragEnd = () => {
    this.setState({ draggedPdfId: null, dropRow: null, ifDraggedOverShelf: false });
  }

  folderIdOf = (pdf) => (pdf.folderId ? pdf.folderId : null)

  // [claude comment] the books of a folder (null for "Unsorted") - done ones only while the shelf is open - in their order (higher position first, as the server sorts them)
  pdfsIn = (folderId) =>
    this.state.pdfs
      .filter((p) => this.folderIdOf(p) === folderId && (this.state.ifShowingDone || !p.doneAt))
      .sort((a, b) => (b.position - a.position) || (b.id - a.id))

  // [claude comment] the books of a folder and then those of the folders nested in it, in the order of their tabs
  pdfsInTree = (folderId) =>
    folderTree.treeOf(this.state.folders, folderId, ifPinned).flatMap(this.pdfsIn)

  // [claude comment] the books of the open folder itself (null for "Unsorted" - the books in no folder), the ones that can be reordered
  visiblePdfs = () => this.pdfsIn(this.currentFolderId())

  // [claude comment] a section for each folder nested in it that has books, then its own books as "Unsorted"
  renderSections = (folderId) => {
    const children = this.childrenOf(folderId);
    const own = this.pdfsIn(folderId);
    return <>
      {children.length === 0 && own.length > 0 && <ul className="pdfs">{own.map(this.renderPdf)}</ul>}
      {children.filter((f) => this.pdfsInTree(f.id).length > 0).map((f) => this.renderSection(f.id, f.name, this.pdfsInTree(f.id)))}
      {children.length > 0 && own.length > 0 && this.renderSection(folderTree.unsortedKeyOf(folderId), 'Unsorted', own)}
    </>;
  }

  renderSection = (selectedFolder, name, pdfs) =>
    <section key={selectedFolder} className="nested-folder">
      <h2>
        <button type="button" onClick={() => this.setState({ selectedFolder })}>
          {name}
        </button>
      </h2>
      <ul className="pdfs">{pdfs.map(this.renderPdf)}</ul>
    </section>

  // [claude comment] books are reordered within one folder - the open one's own books, not those in the sections of the folders nested in it
  rowDropProps = (pdf) => ({
    onDragOver: (event) => {
      if (!this.state.draggedPdfId || this.state.draggedPdfId === pdf.id || !this.visiblePdfs().some((p) => p.id === pdf.id)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const rect = event.currentTarget.getBoundingClientRect();
      const ifAfter = event.clientY > rect.top + rect.height / 2;
      const dropRow = this.state.dropRow;
      if (!dropRow || dropRow.pdfId !== pdf.id || dropRow.ifAfter !== ifAfter) this.setState({ dropRow: { pdfId: pdf.id, ifAfter } });
    },
    onDrop: (event) => {
      event.preventDefault();
      const dropRow = this.state.dropRow;
      const draggedPdfId = this.state.draggedPdfId;
      this.setState({ draggedPdfId: null, dropRow: null });
      if (dropRow && draggedPdfId) this.reorderPdf(draggedPdfId, dropRow.pdfId, dropRow.ifAfter);
    }
  })

  // [claude comment] the dragged book gets a position halfway between the two books it was dropped between (or just above the first / below the last), so no other book has to change
  reorderPdf = (pdfId, targetPdfId, ifAfter) => {
    const others = this.visiblePdfs().filter((p) => p.id !== pdfId);
    const targetIndex = others.findIndex((p) => p.id === targetPdfId);
    if (targetIndex === -1) return;
    const index = ifAfter ? targetIndex + 1 : targetIndex;
    const above = others[index - 1];
    const below = others[index];
    const position = above && below ? (above.position + below.position) / 2 : (above ? above.position - 1 : below.position + 1);
    this.setState((state) => ({ pdfs: state.pdfs.map((p) => (p.id === pdfId ? { ...p, position } : p)) }));
    this.highlightPdf(pdfId, 'nearest');
    offlineApi.PdfApi.setPdfPosition(false, { pdfId, position }, { pdfId }).catch(this.load);
  }

  renderFolders = (layout) => {
    const dragged = this.state.draggedPdfId ? this.state.pdfs.find((p) => p.id === this.state.draggedPdfId) : null;
    return <FolderPath
      ref={(folderPath) => { this.folderPath = folderPath; }}
      layout={layout}
      folders={this.state.folders}
      ifPinned={ifPinned}
      selected={this.state.selectedFolder}
      onSelect={(selectedFolder) => this.setState({ selectedFolder, ifFoldersOpen: false })}
      countOf={(folderId) => this.pdfsInTree(folderId).length}
      ownCountOf={(folderId) => this.pdfsIn(folderId).length}
      ifDragging={!!dragged}
      draggedFromFolderId={dragged ? this.folderIdOf(dragged) : undefined}
      onDrop={(folderId) => { if (dragged) { this.setState({ draggedPdfId: null, dropRow: null }); this.movePdf(dragged.id, folderId); } }}
      itemName="book"
      allName="Unsorted"
      onCreateFolder={this.createFolder}
      onRenameFolder={this.renameFolder}
      onMoveFolder={this.moveFolder}
      onNestFolder={this.nestFolder}
      onDeleteFolder={this.deleteFolder}
      renderGeneralMenuItems={(close) =>
        this.state.pdfs.length > 0 &&
        <button type="button" role="menuitem" onClick={() => { close(); this.setState({ ifRenamingBooks: true }); }}>Rename all books</button>
      }
      renderFolderMenuItems={this.renderFocusMenuItem}
      onFolderContextMenu={this.openFolderContextMenu}
      collapseStorageKey="books.collapsedFolders"
      contextMenuFolderId={this.state.folderContextMenu ? this.state.folderContextMenu.folderId : undefined}
      renderNewItemsInside={() => null}
      renderMark={() => null}
      renderMarkAfter={(folder) => this.props.Settings.focusedBookFolderId === folder.id && <span className="focus-dot" aria-label="Focused"/>}
      ifReadOnly={false}
    />;
  }

  // [claude comment] the open folder's done books as a shelf - a spine for each, with its own colour and height; clicking it shows them in the lists, dropping a book onto it marks the book done
  renderShelf = () => {
    const done = this.doneOfSelection();
    const dragged = this.state.draggedPdfId ? this.state.pdfs.find((p) => p.id === this.state.draggedPdfId) : null;
    return <button
      type="button"
      className={`done-shelf ${this.state.ifShowingDone ? '-active' : ''} ${this.state.ifDraggedOverShelf ? '-drop-target' : ''}`}
      onClick={this.toggleShowingDone}
      aria-pressed={this.state.ifShowingDone}
      onDragOver={(event) => {
        if (!dragged || dragged.doneAt) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (!this.state.ifDraggedOverShelf) this.setState({ ifDraggedOverShelf: true });
      }}
      onDragLeave={() => this.setState({ ifDraggedOverShelf: false })}
      onDrop={(event) => {
        event.preventDefault();
        this.setState({ draggedPdfId: null, dropRow: null, ifDraggedOverShelf: false });
        if (dragged) this.markDone(dragged.id, true);
      }}
    >
      <span className="spines" aria-hidden="true">
        {done.slice(0, 40).map((pdf) =>
          <span key={pdf.id} className="spine" style={{ width: 5 + (pdf.id * 3) % 4, height: 14 + (pdf.id * 7) % 10, background: spineColors[pdf.id % spineColors.length] }}/>
        )}
      </span>
      <span className="shelf-board" aria-hidden="true"/>
      <span className="shelf-caption">Done{done.length > 0 && <span className="count">{done.length}</span>}</span>
    </button>;
  }

  renderFocusMenuItem = (folder) => {
    const ifFocused = this.props.Settings.focusedBookFolderId === folder.id;
    return <button type="button" role="menuitemcheckbox" aria-checked={ifFocused} className="toggle" onClick={() => this.props.SettingsActions.updateSetting('focusedBookFolderId', ifFocused ? null : folder.id)}>
      <span className="label"><Icon name="adjust"/>Focus</span>
      <span className={`focus-switch-dot ${ifFocused ? '-on' : ''}`} aria-hidden="true"/>
    </button>;
  }

  copySourceUrl = (pdf) => {
    navigator.clipboard.writeText(pdf.sourceUrl).then(() => {
      this.setState({ menu: { pdfId: pdf.id, view: 'main', ifCopied: true } });
      clearTimeout(this.copiedTimeout);
      this.copiedTimeout = setTimeout(() => this.setState((state) => (state.menu && state.menu.ifCopied && state.menu.pdfId === pdf.id ? { menu: null } : null)), 800);
    }, () => this.setState({ menu: null }));
  }

  renderMenu = (pdf) =>
    <div className="book-menu" role="menu">
      {
        this.state.menu.view === 'move' ?
          <>
            <button type="button" role="menuitem" className="back" onClick={() => this.setState({ menu: { pdfId: pdf.id, view: 'main' } })}>‹ Move to folder</button>
            {folderTree.treeOf(this.state.folders, null, ifPinned).slice(1).map((folderId) => {
              const path = folderTree.pathOf(this.state.folders, folderId);
              return <button type="button" role="menuitemradio" key={folderId} aria-checked={pdf.folderId === folderId} className={pdf.folderId === folderId ? '-current' : ''} onClick={() => this.movePdf(pdf.id, folderId)}>
                {path.map((f) => f.name).join(' / ')}
              </button>;
            })}
            <button type="button" role="menuitemradio" aria-checked={!pdf.folderId} className={!pdf.folderId ? '-current' : ''} onClick={() => this.movePdf(pdf.id, null)}>
              Unsorted
            </button>
          </> :
          <>
            <button type="button" role="menuitemcheckbox" aria-checked={!!pdf.doneAt} className="mark-done" onClick={() => this.markDone(pdf.id, !pdf.doneAt)}>
              <span className="done-check">{pdf.doneAt && <Icon name="check_circle"/>}</span>Done
            </button>
            <button type="button" role="menuitem" onClick={() => this.startRename(pdf)}><Icon name="edit"/>Rename</button>
            <button type="button" role="menuitem" onClick={() => this.setState({ menu: { pdfId: pdf.id, view: 'move' } })}><Icon name="drive_file_move"/>Move to folder</button>
            {pdf.sourceUrl && <button type="button" role="menuitem" onClick={() => this.copySourceUrl(pdf)}><Icon name="link"/>{this.state.menu.ifCopied ? 'Copied' : 'Copy URL'}</button>}
            <button type="button" role="menuitem" className="danger-text" onClick={() => this.setState({ confirmDeleteId: pdf.id, menu: null })}><Icon name="delete"/>Delete</button>
          </>
      }
    </div>

  renderPdf = (pdf) => {
    const progress = pdf.nOfPages ? Math.min(1, pdf.viewedPage / pdf.nOfPages) : 0;
    const ifRenaming = this.state.renamingId === pdf.id;
    const ifMenuOpen = !!(this.state.menu && this.state.menu.pdfId === pdf.id);
    const dropRow = this.state.dropRow;
    // [claude comment] while renaming, the row isn't a link, so tapping into the title field doesn't open the book; nor is a link added offline, which the server hasn't read yet
    const ifUnreadLink = pdf.ifLink && pdf.ifWaitingToUpload;
    const Open = ifRenaming || ifUnreadLink ? 'div' : Link;
    return <li
      key={pdf.id} data-pdf-id={pdf.id}
      className={`pdf ${pdf.doneAt ? '-done' : ''} ${ifMenuOpen ? '-menu-open' : ''} ${this.state.highlightedPdfId === pdf.id ? '-highlighted' : ''} ${this.state.draggedPdfId === pdf.id ? '-dragged' : ''} ${dropRow && dropRow.pdfId === pdf.id ? (dropRow.ifAfter ? '-drop-after' : '-drop-before') : ''}`}
      draggable={!ifRenaming}
      onDragStart={(event) => this.onBookDragStart(event, pdf)}
      onDragEnd={this.onBookDragEnd}
      {...this.rowDropProps(pdf)}
    >
      <Open {...(ifRenaming || ifUnreadLink ? {} : { to: `/books/${pdf.id}`, draggable: false })} className="open">
        <div className="cover" aria-hidden="true">
          <span className="initial">{pdf.title.trim().charAt(0).toUpperCase()}</span>
          {pdf.nOfBookmarks > 0 && <span className="cover-ribbon"/>}
        </div>
        <div className="info">
          {
            ifRenaming ?
              <input
                autoComplete="off"
                id={`rename-${pdf.id}`}
                className="rename-input"
                value={this.state.renameValue}
                onChange={(event) => this.setState({ renameValue: event.target.value })}
                onKeyDown={this.onEnterEscape(this.saveRename, () => this.setState({ renamingId: null }))}
                onBlur={this.saveRename}
                aria-label="Book title"
                autoFocus
              /> :
              <h3>{pdf.title}</h3>
          }
          {
            pdf.sourceUrl &&
            <span className="source" title={pdf.sourceUrl}>
              {pdf.sourceUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\?.*$/, '').replace(/\/$/, '')}
            </span>
          }
          <div className="stats">
            <span>
              {
                ifUnreadLink ? 'Waiting for a connection to read this page' :
                !pdf.s3Key ? 'Saving this page…' :
                pdf.nOfPages ? `p. ${pdf.viewedPage} of ${pdf.nOfPages}` : 'Not opened yet'
              }
              {pdf.ifWaitingToUpload && !ifUnreadLink && <span className="waiting"> · not uploaded yet</span>}
            </span>
            <span className="counts">
              {
                pdf.nOfBookmarks > 0 &&
                <button
                  type="button"
                  className="bookmarks"
                  onClick={(event) => { event.preventDefault(); event.stopPropagation(); this.setState({ bookmarksPdf: pdf }); }}
                >
                  {pdf.nOfBookmarks} {pdf.nOfBookmarks === 1 ? 'bookmark' : 'bookmarks'}
                </button>
              }
              {
                pdf.nOfFlashcards > 0 && pdf.courseId &&
                <button
                  type="button"
                  className="flashcards"
                  onClick={(event) => { event.preventDefault(); event.stopPropagation(); this.openFlashcards(pdf); }}
                >
                  {pdf.nOfFlashcards} {pdf.nOfFlashcards === 1 ? 'flashcard' : 'flashcards'}
                </button>
              }
            </span>
          </div>
          {pdf.nOfPages > 0 && <div className="progress"><div style={{ width: `${progress * 100}%` }}/></div>}
        </div>
      </Open>
      <div className="actions">
        {
          this.state.confirmDeleteId === pdf.id ?
            <span className="confirm">
              <button type="button" className="danger" onClick={() => this.deletePdf(pdf.id)}>Delete book</button>
              <button type="button" className="cancel" onClick={() => this.setState({ confirmDeleteId: null })}>Cancel</button>
            </span> :
            <span className="menu-holder">
              <button
                type="button"
                className="menu-button"
                onClick={() => this.setState({ menu: ifMenuOpen ? null : { pdfId: pdf.id, view: 'main' } })}
                aria-label={`Options for ${pdf.title}`}
                aria-expanded={ifMenuOpen}
              >⋯</button>
              {ifMenuOpen && this.renderMenu(pdf)}
            </span>
        }
      </div>
    </li>;
  }

  headingOf = (selected) => {
    const folder = typeof selected === 'number' ? this.state.folders.find((f) => f.id === selected) : null;
    if (folder) {
      return folder.name;
    } else if (folderTree.ifUnsortedKey(selected)) {
      return 'Unsorted';
    } else {
      return 'Books';
    }
  }

  renderHeadingFocusDot = () =>
    this.props.Settings.focusedBookFolderId === this.state.selectedFolder && <span className="focus-dot" aria-label="Focused"/>

  render = () => {
    const upload = this.state.upload;
    const selected = this.state.selectedFolder;
    const pdfs = this.visiblePdfs();
    const ifSidebar = this.state.ifWideScreen;
    return <Main className={css.main}>
      <div className={`container pdfs-page ${ifSidebar ? '-with-sidebar' : ''}`}>
        <div className="top">
          {
            ifSidebar ?
              <h1>{this.headingOf(selected)}{this.renderHeadingFocusDot()}</h1> :
              <h1>
                <button
                  type="button"
                  className={`folder-switch ${this.state.ifFoldersOpen ? '-open' : ''}`}
                  onClick={() => this.setState((state) => ({ ifFoldersOpen: !state.ifFoldersOpen }))}
                  aria-expanded={this.state.ifFoldersOpen}
                >
                  {this.headingOf(selected)}
                  {this.renderHeadingFocusDot()}
                  <Icon name="expand_more" className="caret"/>
                </button>
              </h1>
          }
          <div className="top-actions">
            <button type="button" className="add-link" onClick={() => this.setState((state) => ({ linkDraft: state.linkDraft === null ? '' : null }))}>+ Add via url</button>
            <label className={`upload ${upload ? '-busy' : ''}`}>
              <input id="pdf-upload" type="file" accept="application/pdf,.pdf,application/epub+zip,.epub" multiple onChange={this.onFileChosen} disabled={!!upload}/>
              {upload ? `Uploading… ${Math.round(100 * upload.loaded / (upload.total || 1))}%` : '+ Add book'}
            </label>
            <span className="page-menu-holder">
              <button
                type="button"
                className="page-menu-button"
                onClick={() => this.setState((state) => ({ ifPageMenuOpen: !state.ifPageMenuOpen, ifConfirmingFolderDelete: false }))}
                aria-label="More"
                aria-expanded={this.state.ifPageMenuOpen}
              ><Icon name="dots"/></button>
              {
                this.state.ifPageMenuOpen &&
                <div className="page-menu" role="menu">{this.renderPageMenuItems()}</div>
              }
            </span>
          </div>
        </div>
        {ifSidebar && <div className="folders-column">{this.state.status === 'success' && <>{this.renderFolders('sidebar')}{this.renderShelf()}</>}</div>}
        <div className="books-column">
          {this.state.status === 'success' && !ifSidebar && this.state.ifFoldersOpen && <div className="folders-drawer">{this.renderFolders('sidebar')}{this.renderShelf()}</div>}

          {this.renderLinkForm()}

          {this.state.uploadError && <p className="error">{this.state.uploadError}</p>}

          {
            this.state.status === 'loading' ? <p className="empty">Loading…</p> :
            this.state.status === 'failure' ? <p className="error">Couldn't load your books - check your connection.</p> :
            this.state.pdfs.length === 0 ? <p className="empty">No books yet. Add a PDF, an EPUB or a link to an article to start reading.</p> :
            selected === 'everything' ? this.renderSections(null) :
            folderTree.ifUnsortedKey(selected) ? <ul className="pdfs">{pdfs.map(this.renderPdf)}</ul> :
            typeof selected === 'number' && this.childrenOf(selected).length > 0 && this.pdfsInTree(selected).length > 0 ? this.renderSections(selected) :
            pdfs.length === 0 ?
              (
                this.pdfsInTree(selected).length > 0 ? null :
                this.doneOfSelection().length > 0 ? <p className="empty">Every book in this folder is done.</p> :
                <p className="empty">No books in this folder yet.</p>
              ) :
            <ul className="pdfs">{pdfs.map(this.renderPdf)}</ul>
          }

          {this.state.folderContextMenu && this.renderFolderContextMenu()}

          {
            this.state.ifRenamingBooks &&
            <BookNameFormatModal
              pdfs={this.state.pdfs}
              onRename={this.renamePdf}
              onMarkNamed={this.markNamed}
              onClose={() => this.setState({ ifRenamingBooks: false })}
            />
          }

          {
            this.state.flashcardsOf &&
            <PdfFlashcardList
              ifModal
              title={this.state.flashcardsOf.pdf.title}
              flashcards={this.state.flashcardsOf.flashcards}
              courseId={this.state.flashcardsOf.pdf.courseId}
              onSelect={(flashcard) => this.props.history.push(`/books/${this.state.flashcardsOf.pdf.id}`, { focus: { page: flashcard.page, y: flashcard.y, anchor: flashcard.anchor, flashcardId: flashcard.id } })}
              onClose={() => this.setState({ flashcardsOf: null })}
            />
          }

          {
            this.state.bookmarksPdf &&
            <BookmarksModal
              pdfId={this.state.bookmarksPdf.id}
              title={this.state.bookmarksPdf.title}
              onOpenInBook={(focus) => this.props.history.push(`/books/${this.state.bookmarksPdf.id}`, { focus })}
              onBookmarkRemoved={this.load}
              onClose={() => this.setState({ bookmarksPdf: null })}
            />
          }
        </div>
      </div>
    </Main>;
  }
}

export default withRouter(connect(
  (state) => ({ nOfQueuedChanges: state.global.Offline.nOfQueuedChanges, Settings: state.global.Settings }),
  (dispatch) => ({ SettingsActions: SettingsDuck.getActions(dispatch) })
)(Page_pdfs));
