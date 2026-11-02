/* global iconAnimation */

const DEFAULT_SERVER = 'https://www.memcode.com';
const LOCALHOST = 'http://localhost/*';
const LOCALHOST_SCRIPT_ID = 'memcode-login-localhost';

const CANT_READ = "This page can't be saved - the browser doesn't let extensions read its own pages (like settings pages or the extension store).";

// [claude comment] what memread remembers between clicks, kept in storage.session because the browser stops the background whenever it's idle: savesByTab is the latest save of every tab - { saveId, url, state: 'saved' | 'failed' | 'removed', title, server, bookUrl, pdfId, ifReady, bookTitle, error, ifLoggedOut, ifNoAccess }, 'saved' from the click on, while the server is still making the book; pendingSave is a page saved while logged out - { tabId, url, title, kind: 'tab' | 'link' | 'html', html } - saved for real as soon as memcode tells us about a login
let state = { savesByTab: {}, lastSaveId: 0, pendingSave: null };
const ready = browser.storage.session.get('state').then(({ state: stored }) => { if (stored) state = stored; }, () => {});
const persist = () => browser.storage.session.set({ state }).catch(() => {});

// [claude comment] the book id of every tab's save while it's being made: { saveId, server, pdfId } - pdfId is a promise of the id, or of null when the save failed before the server made the book's row; once known, the id is also in the save itself
const pdfIdsByTab = {};

const action = browser.action ? browser.action : browser.browserAction;

// [claude comment] a save waits for the server for up to a minute - calling an extension api every 20 seconds keeps the browser from stopping the background meanwhile
let nOfSavesRunning = 0;
let keepAlive = null;
const startWork = () => {
  nOfSavesRunning += 1;
  if (!keepAlive) keepAlive = setInterval(() => browser.runtime.getPlatformInfo(), 20000);
};
const endWork = () => {
  nOfSavesRunning -= 1;
  if (nOfSavesRunning === 0) {
    clearInterval(keepAlive);
    keepAlive = null;
  }
};

// [claude comment] memcode's library page (/books) reads its list again when a save changes it - memcodeLogin.js passes this on to the page as a 'memread-books-changed' event
const tellLibrary = async (server) => {
  const tabs = await browser.tabs.query({}).catch(() => []);
  tabs.filter((tab) => tab.url && tab.url.startsWith(`${server}/`)).forEach((tab) => browser.tabs.sendMessage(tab.id, { type: 'booksChanged' }).catch(() => {}));
};

const serverOf = async () => {
  const { server } = await browser.storage.local.get('server');
  return server ? server : DEFAULT_SERVER;
};

const tokenFor = async (server) => {
  const { tokens } = await browser.storage.local.get('tokens');
  return tokens && tokens[server] ? tokens[server] : null;
};

// [claude comment] the site access memread needs to send pages to the server - a match pattern can't name a port, so a server on this computer is all of localhost
const accessFor = (server) => (server.startsWith('http://localhost') ? LOCALHOST : `${server}/*`);

const iconsByTab = {};

const update = (tabId, save) => {
  state.savesByTab[tabId] = save;
  persist();
  if (!iconsByTab[tabId]) {
    iconsByTab[tabId] = iconAnimation((render) => {
      action.setIcon({ tabId, imageData: { 16: render(16), 32: render(32) } }).catch(() => {});
    });
  }
  iconsByTab[tabId].show(save.ifLoggedOut ? 'waiting' : save.state);
};

const patch = (tabId, saveId, changes) => {
  const current = state.savesByTab[tabId];
  if (current && current.saveId === saveId) update(tabId, { ...current, ...changes });
};

const forget = (tabId) => {
  delete state.savesByTab[tabId];
  persist();
  delete pdfIdsByTab[tabId];
  if (iconsByTab[tabId]) {
    iconsByTab[tabId].stop();
    delete iconsByTab[tabId];
  }
  action.setIcon({ tabId, path: { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png' } }).catch(() => {});
};

// [claude comment] the page as the browser shows it - with whatever a login or the page's scripts put there, which the server couldn't get by fetching the address itself
const pageOf = async (tabId) => {
  const [{ result: page }] = await browser.scripting.executeScript({ target: { tabId }, files: ['capturePage.js'] });
  // [claude comment] a pdf, epub or image shown in a tab isn't a web page - the server downloads the file itself
  return /html/.test(page.contentType) ? page : { url: page.url, title: page.title, html: null };
};

const readTab = async (tabId) => {
  try {
    return await pageOf(tabId);
  } catch {
    // [claude comment] the browser's own pages can't be read by extensions - Firefox's pdf viewer is one of them, so a pdf open in a tab is sent by its address and the server downloads it
    const tab = await browser.tabs.get(tabId);
    if (/^https?:/.test(tab.url)) {
      return { url: tab.url, title: tab.title, html: null };
    } else {
      throw Object.assign(new Error(CANT_READ), { ifForUser: true });
    }
  }
};

// [claude comment] { url, title, html } to send: read from the tab now ('tab'), or kept from when it was read ('html'), or only the address, for the server to fetch ('link')
const readSource = ({ tabId, url, title, kind, html }) =>
  kind === 'tab' ? readTab(tabId) : Promise.resolve({ url, title, html: kind === 'html' ? html : null });

// [claude comment] the lines of an ndjson response, as they arrive - null after the last one
const linesOf = (response) => {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = '';
  return async () => {
    while (!buffered.includes('\n')) {
      const { done, value } = await reader.read();
      if (done) {
        const rest = buffered.trim();
        buffered = '';
        return rest ? JSON.parse(rest) : null;
      }
      buffered += value;
    }
    const line = buffered.slice(0, buffered.indexOf('\n'));
    buffered = buffered.slice(buffered.indexOf('\n') + 1);
    return JSON.parse(line);
  };
};

// [claude comment] sends a page to memcode's "add by link" (POST /api/pdfs/from-link), which turns its article into a book - it answers with the book's row at once, and with the finished book once it's made; html is left out for a link saved from the right-click menu, the server then fetches it
const sendPage = async (tabId, saveId, server, token, source, resolvePdfId) => {
  const fail = (changes) => {
    resolvePdfId(null);
    const current = state.savesByTab[tabId];
    if (current && current.saveId === saveId && current.state === 'saved') update(tabId, { ...current, state: 'failed', ...changes });
    tellLibrary(server);
  };
  startWork();
  try {
    const { url, title, html } = await readSource(source);
    const response = await fetch(`${server}/api/pdfs/from-link`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body:    JSON.stringify(html ? { url, title, html, ifRightAway: true } : { url, title, ifRightAway: true })
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (response.status === 401 || (typeof body === 'string' && /authorization|jwt|token/i.test(body))) {
        state.pendingSave = { tabId, url, title, kind: html ? 'html' : 'link', html };
        fail({ ifLoggedOut: true, error: "Your memread login has expired - log in again, and this page will be saved as soon as you do." });
      } else {
        fail({ error: typeof body === 'string' ? body : `Couldn't save this page (${response.status})` });
      }
    } else {
      const nextLine = linesOf(response);
      const row = await nextLine();
      resolvePdfId(row.id);
      patch(tabId, saveId, { bookUrl: `${server}/books/${row.id}`, pdfId: row.id });
      tellLibrary(server);
      const book = row.s3Key ? row : await nextLine();
      if (book && book.id) {
        patch(tabId, saveId, { bookTitle: book.title, ifReady: true });
        tellLibrary(server);
      } else if (!(book && book.removed)) {
        fail({ error: book && book.error ? book.error : "Couldn't save this page" });
      }
    }
  } catch (error) {
    fail({ error: error.ifForUser ? error.message : "Couldn't reach memread's server - check your connection." });
  } finally {
    endWork();
  }
};

// [claude comment] shown as saved right away; a save of a logged-out user waits for the login instead, and one without site access waits for the user to allow it (the popup's "Allow access")
const save = async (tabId, source) => {
  state.lastSaveId += 1;
  const saveId = state.lastSaveId;
  const { url, title } = source;
  const server = await serverOf();
  const token = await tokenFor(server);
  if (!await browser.permissions.contains({ origins: [accessFor(server)] })) {
    update(tabId, { saveId, url, state: 'failed', title, ifNoAccess: true, error: `memread isn't allowed to reach ${server.replace(/^https?:\/\/(www\.)?/, '')}, where your library is - allow it to save this page.`, server });
  } else if (!token) {
    state.pendingSave = { tabId, ...source };
    update(tabId, { saveId, url, state: 'failed', title, ifLoggedOut: true, error: "Log in to memread - this page will be saved as soon as you do.", server });
  } else {
    let resolvePdfId = null;
    pdfIdsByTab[tabId] = { saveId, server, pdfId: new Promise((resolve) => { resolvePdfId = resolve; }) };
    update(tabId, { saveId, url, state: 'saved', title, server });
    sendPage(tabId, saveId, server, token, { tabId, ...source }, resolvePdfId);
  }
};

const saveTab = async (tabId) => {
  const tab = await browser.tabs.get(tabId);
  if (/^(https?|file):/.test(tab.url)) {
    await save(tabId, { url: tab.url, title: tab.title, kind: 'tab' });
  } else {
    state.lastSaveId += 1;
    update(tabId, { saveId: state.lastSaveId, url: tab.url, state: 'failed', error: CANT_READ });
  }
};

// [claude comment] the id of the tab's save - waited for while the server is still making the book's row, or the one kept with the save when the background was stopped since
const pdfIdOf = async (tabId) => {
  const current = state.savesByTab[tabId];
  const book = pdfIdsByTab[tabId];
  if (book && current && book.saveId === current.saveId) return book.pdfId;
  return current && current.pdfId ? current.pdfId : null;
};

const openBook = async (tabId) => {
  const current = state.savesByTab[tabId];
  const pdfId = await pdfIdOf(tabId);
  if (current && pdfId) {
    const tab = await browser.tabs.get(tabId);
    browser.tabs.create({ url: `${current.server}/books/${pdfId}`, index: tab.index + 1 });
  }
};

// [claude comment] shown as removed right away - a book still being made is removed as soon as the server has its row, and the server then throws away what it made
const remove = async (tabId) => {
  const current = state.savesByTab[tabId];
  if (current && current.state === 'saved') {
    update(tabId, { ...current, state: 'removed', error: null });
    const pdfId = await pdfIdOf(tabId);
    if (pdfId) {
      const response = await fetch(`${current.server}/api/PdfApi.deletePdf`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await tokenFor(current.server)}` },
        body:    JSON.stringify({ pdfId })
      }).catch(() => null);
      if (!response || !response.ok) { patch(tabId, current.saveId, { state: 'saved', error: "Couldn't remove this page - check your connection." }); } else { tellLibrary(current.server); }
    }
  }
};

const onMessage = async (message) => {
  await ready;
  if (message.type === 'memcodeLogin') {
    const { tokens } = await browser.storage.local.get('tokens');
    const updated = { ...(tokens ? tokens : {}) };
    if (message.token) { updated[message.origin] = message.token; } else { delete updated[message.origin]; }
    await browser.storage.local.set({ tokens: updated });
    const pending = state.pendingSave;
    if (message.token && message.token !== (tokens ? tokens[message.origin] : null) && pending && message.origin === await serverOf()) {
      state.pendingSave = null;
      const { tabId, ...source } = pending;
      save(tabId, source);
    }
  } else if (message.type === 'saveTab') {
    const current = state.savesByTab[message.tabId];
    // [claude comment] opening the popup again on a page that was just saved shows that save instead of saving the page twice
    if (!current || current.url !== message.url || current.state === 'failed' || current.state === 'removed') await saveTab(message.tabId);
  } else if (message.type === 'retry') {
    await saveTab(message.tabId);
  } else if (message.type === 'openBook') {
    openBook(message.tabId);
  } else if (message.type === 'remove') {
    remove(message.tabId);
  } else if (message.type === 'getSave') {
    return state.savesByTab[message.tabId] ? state.savesByTab[message.tabId] : null;
  }
  return null;
};

// [claude comment] answered through sendResponse - Chrome doesn't take a promise returned from the listener
browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  onMessage(message).then(sendResponse, () => sendResponse(null));
  return true;
});

// [claude comment] the browser only resets a tab's icon when a new document loads, not when the page changes its own address with history.pushState (Substack does), so a save is forgotten on either
browser.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  await ready;
  const current = state.savesByTab[tabId];
  if (current && (changeInfo.status === 'loading' || (changeInfo.url && changeInfo.url.split('#')[0] !== String(current.url).split('#')[0]))) forget(tabId);
});

browser.tabs.onRemoved.addListener(async (tabId) => {
  await ready;
  forget(tabId);
  if (state.pendingSave && state.pendingSave.tabId === tabId) {
    state.pendingSave = null;
    persist();
  }
});

// [claude comment] Firefox for Android has no right-click menu and no contextMenus api; the items are made again on every start of the browser, which doesn't keep them everywhere
const createMenus = () => {
  if (browser.contextMenus) {
    browser.contextMenus.removeAll().then(() => {
      browser.contextMenus.create({ id: 'save-page', title: 'Save page to memread', contexts: ['page'] });
      browser.contextMenus.create({ id: 'save-link', title: 'Save link to memread', contexts: ['link'] });
    });
  }
};

if (browser.contextMenus) {
  browser.contextMenus.onClicked.addListener(async (info, tab) => {
    await ready;
    if (info.menuItemId === 'save-page') {
      saveTab(tab.id);
    } else if (info.menuItemId === 'save-link') {
      save(tab.id, { url: info.linkUrl, title: info.linkText, kind: 'link' });
    }
  });
}

// [claude comment] memcodeLogin.js runs on localhost pages only once the options page has been given localhost (for a memcode server run on this computer)
const registerLocalhostScript = async () => {
  const ifAllowed = await browser.permissions.contains({ origins: [LOCALHOST] });
  const registered = await browser.scripting.getRegisteredContentScripts({ ids: [LOCALHOST_SCRIPT_ID] }).catch(() => []);
  if (ifAllowed && registered.length === 0) {
    await browser.scripting.registerContentScripts([{ id: LOCALHOST_SCRIPT_ID, matches: [LOCALHOST], js: ['browserShim.js', 'memcodeLogin.js'], runAt: 'document_idle' }]).catch(() => {});
  } else if (!ifAllowed && registered.length > 0) {
    await browser.scripting.unregisterContentScripts({ ids: [LOCALHOST_SCRIPT_ID] }).catch(() => {});
  }
};
browser.permissions.onAdded.addListener(registerLocalhostScript);
browser.permissions.onRemoved.addListener(registerLocalhostScript);

browser.runtime.onStartup.addListener(() => {
  createMenus();
  registerLocalhostScript();
});

browser.runtime.onInstalled.addListener(({ reason }) => {
  createMenus();
  registerLocalhostScript();
  if (reason === 'install') browser.tabs.create({ url: browser.runtime.getURL('welcome.html') });
});
