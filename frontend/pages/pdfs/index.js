import { Link } from 'react-router';
import Main from '~/appComponents/Main';
import api from '~/api';
import withRouter from '~/services/withRouter';
import { uploadPdf, forgetPdfBytes, addLink } from '~/services/pdf/loadPdf';
import BookmarksModal from './BookmarksModal';
import PdfFlashcardList from '~/components/PdfFlashcards/PdfFlashcardList';
import BookNameFormatModal from './BookNameFormatModal';

import css from './index.scss';


// [claude comment] the folder the server puts saved web pages into (articlesFolderIdOf in PdfFileApi) - shown on the right, next to "All"
const ifArticlesFolder = (folder) => folder.name.trim().toLowerCase() === 'articles';

class Page_pdfs extends React.Component {
  static propTypes = {
    history: PropTypes.object.isRequired
  }

  state = {
    linkDraft: null,
    linkStatus: null,
    status: 'loading',
    pdfs: [],
    folders: [],
    // [claude comment] 'unsorted' (books in no folder) or a folder id - starts on the default folder
    selectedFolder: null,
    // [claude comment] the book just come back from with the reader's "back" - its folder is opened and the book briefly highlighted
    highlightedPdfId: null,
    draggedPdfId: null,
    dropFolderId: null,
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
    newFolderName: null,
    folderRename: null,
    // [claude comment] the folders "⋯" menu, acting on the selected folder: null | 'main' | 'confirmDelete'
    folderMenu: null
  }

  componentDidMount = () => {
    document.addEventListener('pointerdown', this.onDocumentPointerDown);
    this.fromBookId = this.props.location.state && this.props.location.state.fromBookId ? this.props.location.state.fromBookId : null;
    if (this.fromBookId) this.props.history.replace(`${this.props.location.pathname}${this.props.location.search}`);
    this.load();
    if (new URLSearchParams(this.props.location.search).get('shared')) this.uploadSharedBooks();
  }

  // [claude comment] lights a book's row up for a moment - taken off first, so the animation starts again for a book that is still lit
  highlightPdf = (pdfId, scrollBlock) => {
    this.highlightScrollBlock = scrollBlock;
    this.setState({ highlightedPdfId: null }, () => requestAnimationFrame(() => !this.unmounted && this.setState({ highlightedPdfId: pdfId })));
  }

  componentDidUpdate = (prevProps, prevState) => {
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
    document.removeEventListener('pointerdown', this.onDocumentPointerDown);
    clearTimeout(this.highlightTimeout);
  }

  onDocumentPointerDown = (event) => {
    if (this.state.menu && !event.target.closest('.book-menu, .menu-button')) this.setState({ menu: null });
    if (this.state.folderMenu && !event.target.closest('.folder-menu, .folder-menu-button')) this.setState({ folderMenu: null });
  }

  load = () =>
    Promise.all([api.get.PdfApi.getMyPdfs(false, {}), api.get.PdfApi.getMyFolders(false, {})])
      .then(([pdfs, folders]) => this.setState((state) => {
        // [claude comment] the library opens on the leftmost folder ("Articles" is shown on the right, so it's only first when it's the only folder)
        const defaultFolder = folders.find((f) => !ifArticlesFolder(f)) || folders[0];
        const ifSelectedExists = state.selectedFolder === 'unsorted' || folders.some((f) => f.id === state.selectedFolder);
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
            selectedFolder: ifSelectedExists ? state.selectedFolder : (defaultFolder ? defaultFolder.id : 'unsorted')
          };
        }
      }))
      .catch(() => this.setState({ status: 'failure' }))

  currentFolderId = () => (this.state.selectedFolder === 'unsorted' ? null : this.state.selectedFolder)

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
      const pdf = await addLink(url.trim());
      if (pdf.folderId) {
        // [claude comment] the server puts web pages into the "Articles" folder - shown, so the new article is in view
        this.setState({ linkDraft: null, linkStatus: null, selectedFolder: pdf.folderId });
      } else {
        // [claude comment] a link to a pdf or epub file is a book, and goes into the open folder as an uploaded one does
        const folderId = this.currentFolderId();
        if (folderId) await api.post.PdfApi.movePdf(false, { pdfId: pdf.id, folderId });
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
        const pdf = await uploadPdf(file, (loaded, total) => this.setState({ upload: { name: file.name, loaded, total } }));
        if (folderId) await api.post.PdfApi.movePdf(false, { pdfId: pdf.id, folderId });
      } catch (error) {
        this.setState({ uploadError: `${file.name}: ${error.message}` });
      }
    }
    this.setState({ upload: null });
    this.load();
  }

  openFlashcards = (pdf) => {
    api.get.PdfApi.getPdf(false, { pdfId: pdf.id })
      .then(({ flashcards }) => !this.unmounted && this.setState({ flashcardsOf: { pdf, flashcards } }))
      .catch(() => this.setState({ uploadError: `${pdf.title}: couldn't load its flashcards - check your connection.` }));
  }

  // ___books
  deletePdf = (pdfId) => {
    const pdf = this.state.pdfs.find((p) => p.id === pdfId);
    this.setState((state) => ({ pdfs: state.pdfs.filter((p) => p.id !== pdfId), confirmDeleteId: null }));
    if (pdf) forgetPdfBytes(pdf);
    api.post.PdfApi.deletePdf(false, { pdfId }).catch(this.load);
  }

  startRename = (pdf) => {
    this.setState({ renamingId: pdf.id, renameValue: pdf.title, confirmDeleteId: null, menu: null });
  }

  renamePdf = (pdfId, title, namedFormat) => {
    this.setState((state) => ({ pdfs: state.pdfs.map((p) => (p.id === pdfId ? { ...p, title, namedFormat } : p)) }));
    api.post.PdfApi.updatePdf(false, { pdfId, title, namedFormat }).catch(this.load);
  }

  markNamed = (pdfId, namedFormat) => {
    this.setState((state) => ({ pdfs: state.pdfs.map((p) => (p.id === pdfId ? { ...p, namedFormat } : p)) }));
    api.post.PdfApi.updatePdf(false, { pdfId, namedFormat }).catch(this.load);
  }

  saveRename = () => {
    const pdfId = this.state.renamingId;
    const title = this.state.renameValue.trim();
    const pdf = this.state.pdfs.find((p) => p.id === pdfId);
    this.setState({ renamingId: null });
    if (!pdf || !title || title === pdf.title) return;
    this.setState((state) => ({ pdfs: state.pdfs.map((p) => (p.id === pdfId ? { ...p, title, namedFormat: 'manual' } : p)) }));
    api.post.PdfApi.updatePdf(false, { pdfId, title }).catch(this.load);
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
    api.post.PdfApi.movePdf(false, { pdfId, folderId }).catch(this.load);
  }

  // ___folders
  createFolder = () => {
    const name = (this.state.newFolderName || '').trim();
    this.setState({ newFolderName: null });
    if (!name) return;
    api.post.PdfApi.createFolder(false, { name })
      .then((folder) => this.setState((state) => ({ folders: [...state.folders, folder], selectedFolder: folder.id })))
      .catch(this.load);
  }

  saveFolderRename = () => {
    if (!this.state.folderRename) return;
    const { folderId, name } = this.state.folderRename;
    this.setState({ folderRename: null });
    const trimmed = name.trim();
    if (!trimmed) return;
    this.setState((state) => ({ folders: state.folders.map((f) => (f.id === folderId ? { ...f, name: trimmed } : f)) }));
    api.post.PdfApi.renameFolder(false, { folderId, name: trimmed }).catch(this.load);
  }

  moveFolder = (folderId, direction) => {
    this.setState((state) => {
      const folders = [...state.folders];
      const index = folders.findIndex((f) => f.id === folderId);
      // [claude comment] skips over "Articles", which is shown on its own on the right (moveFolder on the server does the same)
      let otherIndex = index + direction;
      while (otherIndex >= 0 && otherIndex < folders.length && ifArticlesFolder(folders[otherIndex])) otherIndex += direction;
      if (otherIndex >= 0 && otherIndex < folders.length) {
        [folders[index], folders[otherIndex]] = [folders[otherIndex], folders[index]];
      }
      return { folders };
    });
    api.post.PdfApi.moveFolder(false, { folderId, direction }).catch(this.load);
  }

  deleteFolder = (folderId) => {
    this.setState((state) => ({
      folders: state.folders.filter((f) => f.id !== folderId),
      pdfs: state.pdfs.map((p) => (p.folderId === folderId ? { ...p, folderId: null } : p)),
      selectedFolder: 'unsorted',
      folderMenu: null
    }));
    api.post.PdfApi.deleteFolder(false, { folderId }).catch(this.load);
  }

  onEnterEscape = (onEnter, onEscape) => (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onEnter();
    } else if (event.key === 'Escape') {
      onEscape();
    }
  }

  renderFolderMenu = () => {
    const folder = this.state.folders.find((f) => f.id === this.state.selectedFolder);
    const movableFolders = this.state.folders.filter((f) => !ifArticlesFolder(f));
    return <div className="folder-menu" role="menu">
      {
        folder && this.state.folderMenu === 'confirmDelete' ?
          <>
            <span className="question">Delete "{folder.name}"? Its books go to All.</span>
            <button type="button" role="menuitem" className="danger-text" onClick={() => this.deleteFolder(folder.id)}>Delete folder</button>
            <button type="button" role="menuitem" onClick={() => this.setState({ folderMenu: null })}>Cancel</button>
          </> :
          <>
            <button type="button" role="menuitem" onClick={() => this.setState({ folderMenu: null, newFolderName: '' })}>New folder</button>
            {
              this.state.pdfs.length > 0 &&
              <button type="button" role="menuitem" onClick={() => this.setState({ folderMenu: null, ifRenamingBooks: true })}>Book name format</button>
            }
            {
              folder &&
              <>
                <span className="separator"/>
                <button type="button" role="menuitem" onClick={() => this.setState({ folderMenu: null, folderRename: { folderId: folder.id, name: folder.name } })}>Rename folder "{folder.name}"</button>
                {
                  !ifArticlesFolder(folder) &&
                  <span className="move-row">
                    <button type="button" role="menuitem" disabled={movableFolders[0].id === folder.id} onClick={() => this.moveFolder(folder.id, -1)}>← Move left</button>
                    <button type="button" role="menuitem" disabled={movableFolders[movableFolders.length - 1].id === folder.id} onClick={() => this.moveFolder(folder.id, 1)}>Move right →</button>
                  </span>
                }
                <button type="button" role="menuitem" className="danger-text" onClick={() => this.setState({ folderMenu: 'confirmDelete' })}>Delete folder "{folder.name}"</button>
              </>
            }
          </>
      }
    </div>;
  }

  countOf = (folderId) => this.state.pdfs.filter((p) => (p.folderId ? p.folderId : null) === folderId).length

  // ___dragging books into folders
  // [claude comment] a book dragged by its row onto a folder tab (or "All") goes into that folder
  onBookDragStart = (event, pdf) => {
    event.dataTransfer.setData('text/plain', String(pdf.id));
    event.dataTransfer.effectAllowed = 'move';
    this.setState({ draggedPdfId: pdf.id, menu: null });
  }

  onBookDragEnd = () => {
    this.setState({ draggedPdfId: null, dropFolderId: null, dropRow: null });
  }

  // [claude comment] the books of the open folder, in their order (higher position first, as the server sorts them)
  visiblePdfs = () => {
    const selected = this.state.selectedFolder;
    return this.state.pdfs
      .filter((p) => (selected === 'unsorted' ? !p.folderId : p.folderId === selected))
      .sort((a, b) => (b.position - a.position) || (b.id - a.id));
  }

  rowDropProps = (pdf) => ({
    onDragOver: (event) => {
      if (!this.state.draggedPdfId || this.state.draggedPdfId === pdf.id) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const rect = event.currentTarget.getBoundingClientRect();
      const ifAfter = event.clientY > rect.top + rect.height / 2;
      const dropRow = this.state.dropRow;
      if (!dropRow || dropRow.pdfId !== pdf.id || dropRow.ifAfter !== ifAfter) this.setState({ dropRow: { pdfId: pdf.id, ifAfter }, dropFolderId: null });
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
    api.post.PdfApi.setPdfPosition(false, { pdfId, position }).catch(this.load);
  }

  // folderId is 'unsorted' for "All"
  dropTargetProps = (folderId) => ({
    onDragOver: (event) => {
      if (!this.state.draggedPdfId) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      if (this.state.dropFolderId !== folderId) this.setState({ dropFolderId: folderId, dropRow: null });
    },
    onDragLeave: () => {
      if (this.state.dropFolderId === folderId) this.setState({ dropFolderId: null });
    },
    onDrop: (event) => {
      event.preventDefault();
      const pdf = this.state.pdfs.find((p) => p.id === this.state.draggedPdfId);
      const targetFolderId = folderId === 'unsorted' ? null : folderId;
      this.setState({ draggedPdfId: null, dropFolderId: null });
      if (pdf && (pdf.folderId ? pdf.folderId : null) !== targetFolderId) this.movePdf(pdf.id, targetFolderId);
    }
  })

  renderFolderTab = (f) => {
    const selected = this.state.selectedFolder;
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
      return <button
        type="button"
        role="tab"
        key={f.id}
        aria-selected={selected === f.id}
        className={`folder-tab ${ifArticlesFolder(f) ? '-articles' : ''} ${selected === f.id ? '-active' : ''} ${this.state.dropFolderId === f.id ? '-drop-target' : ''}`}
        onClick={() => this.setState({ selectedFolder: f.id, folderMenu: null })}
        {...this.dropTargetProps(f.id)}
      >
        {f.name}<span className="count">{this.countOf(f.id)}</span>
      </button>;
    }
  }

  renderFolders = () => {
    const selected = this.state.selectedFolder;
    const countOf = this.countOf;
    return <div className="folders">
      <div className="folder-tabs" role="tablist">
        {this.state.folders.filter((f) => !ifArticlesFolder(f)).map(this.renderFolderTab)}
        {
          this.state.newFolderName !== null &&
          <input
            autoComplete="off"
            id="new-folder-name"
            className="folder-input"
            placeholder="Folder name"
            value={this.state.newFolderName}
            onChange={(event) => this.setState({ newFolderName: event.target.value })}
            onKeyDown={this.onEnterEscape(this.createFolder, () => this.setState({ newFolderName: null }))}
            onBlur={this.createFolder}
            aria-label="New folder name"
            autoFocus
          />
        }
        {this.state.folders.filter(ifArticlesFolder).map(this.renderFolderTab)}
        <button
          type="button"
          role="tab"
          aria-selected={selected === 'unsorted'}
          className={`folder-tab -all ${selected === 'unsorted' ? '-active' : ''} ${this.state.dropFolderId === 'unsorted' ? '-drop-target' : ''}`}
          onClick={() => this.setState({ selectedFolder: 'unsorted', folderMenu: null })}
          {...this.dropTargetProps('unsorted')}
        >
          All<span className="count">{countOf(null)}</span>
        </button>
        <span className="folder-menu-holder">
          <button
            type="button"
            className="folder-menu-button"
            onClick={() => this.setState((state) => ({ folderMenu: state.folderMenu ? null : 'main' }))}
            aria-label="Folder options"
            aria-expanded={!!this.state.folderMenu}
          >⋯</button>
          {this.state.folderMenu && this.renderFolderMenu()}
        </span>
      </div>
    </div>;
  }

  renderMenu = (pdf) =>
    <div className="book-menu" role="menu">
      {
        this.state.menu.view === 'move' ?
          <>
            <button type="button" role="menuitem" className="back" onClick={() => this.setState({ menu: { pdfId: pdf.id, view: 'main' } })}>‹ Move to folder</button>
            {this.state.folders.map((f) =>
              <button type="button" role="menuitemradio" key={f.id} aria-checked={pdf.folderId === f.id} className={pdf.folderId === f.id ? '-current' : ''} onClick={() => this.movePdf(pdf.id, f.id)}>
                {f.name}
              </button>
            )}
            <button type="button" role="menuitemradio" aria-checked={!pdf.folderId} className={!pdf.folderId ? '-current' : ''} onClick={() => this.movePdf(pdf.id, null)}>
              No folder
            </button>
          </> :
          <>
            <button type="button" role="menuitem" onClick={() => this.startRename(pdf)}>Rename</button>
            <button type="button" role="menuitem" onClick={() => this.setState({ menu: { pdfId: pdf.id, view: 'move' } })}>Move to folder</button>
            <button type="button" role="menuitem" className="danger-text" onClick={() => this.setState({ confirmDeleteId: pdf.id, menu: null })}>Delete</button>
          </>
      }
    </div>

  renderPdf = (pdf) => {
    const progress = pdf.nOfPages ? Math.min(1, pdf.viewedPage / pdf.nOfPages) : 0;
    const ifRenaming = this.state.renamingId === pdf.id;
    const ifMenuOpen = !!(this.state.menu && this.state.menu.pdfId === pdf.id);
    const dropRow = this.state.dropRow;
    // [claude comment] while renaming, the row isn't a link, so tapping into the title field doesn't open the book
    const Open = ifRenaming ? 'div' : Link;
    return <li
      key={pdf.id} data-pdf-id={pdf.id}
      className={`pdf ${ifMenuOpen ? '-menu-open' : ''} ${this.state.highlightedPdfId === pdf.id ? '-highlighted' : ''} ${this.state.draggedPdfId === pdf.id ? '-dragged' : ''} ${dropRow && dropRow.pdfId === pdf.id ? (dropRow.ifAfter ? '-drop-after' : '-drop-before') : ''}`}
      draggable={!ifRenaming}
      onDragStart={(event) => this.onBookDragStart(event, pdf)}
      onDragEnd={this.onBookDragEnd}
      {...this.rowDropProps(pdf)}
    >
      <Open {...(ifRenaming ? {} : { to: `/books/${pdf.id}`, draggable: false })} className="open">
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
            // [claude comment] a span, not a link - the whole row is already a link to the book, and links can't be nested
            <span
              className="source"
              role="link"
              tabIndex={0}
              title={pdf.sourceUrl}
              onClick={(event) => { event.preventDefault(); event.stopPropagation(); window.open(pdf.sourceUrl, '_blank', 'noopener'); }}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); window.open(pdf.sourceUrl, '_blank', 'noopener'); } }}
            >
              {pdf.sourceUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
            </span>
          }
          <div className="stats">
            <span>{pdf.nOfPages ? `p. ${pdf.viewedPage} of ${pdf.nOfPages}` : 'Not opened yet'}</span>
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

  render = () => {
    const upload = this.state.upload;
    const selected = this.state.selectedFolder;
    const pdfs = this.visiblePdfs();
    return <Main className={css.main}>
      <div className="container pdfs-page">
        <div className="top">
          <h1>Books {this.state.pdfs.length > 0 && <span className="count">{this.state.pdfs.length}</span>}</h1>
          <div className="top-actions">
            <button type="button" className="add-link" onClick={() => this.setState((state) => ({ linkDraft: state.linkDraft === null ? '' : null }))}>+ Add link</button>
            <label className={`upload ${upload ? '-busy' : ''}`}>
              <input id="pdf-upload" type="file" accept="application/pdf,.pdf,application/epub+zip,.epub" multiple onChange={this.onFileChosen} disabled={!!upload}/>
              {upload ? `Uploading… ${Math.round(100 * upload.loaded / (upload.total || 1))}%` : '+ Add book'}
            </label>
          </div>
        </div>

        {this.state.status === 'success' && this.renderFolders()}

        {this.renderLinkForm()}

        {this.state.uploadError && <p className="error">{this.state.uploadError}</p>}

        {
          this.state.status === 'loading' ? <p className="empty">Loading…</p> :
          this.state.status === 'failure' ? <p className="error">Couldn't load your books - check your connection.</p> :
          this.state.pdfs.length === 0 ? <p className="empty">No books yet. Add a PDF, an EPUB or a link to an article to start reading.</p> :
          pdfs.length === 0 ? <p className="empty">{selected === 'unsorted' ? 'Every book is in a folder.' : 'No books in this folder yet.'}</p> :
          <ul className="pdfs">{pdfs.map(this.renderPdf)}</ul>
        }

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
    </Main>;
  }
}

export default withRouter(Page_pdfs);
