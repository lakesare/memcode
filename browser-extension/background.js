const DEFAULT_SERVER = 'https://www.memcode.com';

// [claude comment] the latest save of every tab: { url, state: 'saving' | 'saved' | 'failed', title, bookUrl, error, ifLoggedOut } - the popup only shows it, so closing the popup doesn't stop a save
const savesByTab = {};

// [claude comment] a page saved while logged out of memcode - { tabId, page } - saved for real as soon as memcode tells us about a login
let pendingSave = null;

const serverOf = async () => {
  const { server } = await browser.storage.local.get('server');
  return server ? server : DEFAULT_SERVER;
};

const tokenFor = async (server) => {
  const { tokens } = await browser.storage.local.get('tokens');
  return tokens && tokens[server] ? tokens[server] : null;
};

const setBadge = (tabId, state) => {
  const badges = { saving: ['…', '#5a6190'], saved: ['✓', '#21a582'], failed: ['!', '#d9534f'] };
  const [text, color] = badges[state] ? badges[state] : ['', '#5a6190'];
  browser.browserAction.setBadgeText({ tabId, text });
  browser.browserAction.setBadgeBackgroundColor({ tabId, color });
};

const update = (tabId, save) => {
  savesByTab[tabId] = save;
  setBadge(tabId, save.state);
};

// [claude comment] the page as the browser shows it - with whatever a login or the page's scripts put there, which the server couldn't get by fetching the address itself
const pageOf = async (tabId) => {
  const [page] = await browser.tabs.executeScript(tabId, { code: '({ url: location.href, title: document.title, contentType: document.contentType, html: document.documentElement.outerHTML })' });
  // [claude comment] a pdf, epub or image shown in a tab isn't a web page - the server downloads the file itself
  return /html/.test(page.contentType) ? page : { url: page.url, title: page.title, html: null };
};

// [claude comment] sends a page to memcode's "add by link" (POST /api/pdfs/from-link), which turns its article into a book; html is left out for a link saved from the right-click menu, the server then fetches it
const save = async (tabId, { url, title, html }) => {
  update(tabId, { url, state: 'saving', title });
  const server = await serverOf();
  const token = await tokenFor(server);
  if (!token) {
    pendingSave = { tabId, page: { url, title, html } };
    update(tabId, { url, state: 'failed', title, ifLoggedOut: true, error: "Log in to memcode - this page will be saved as soon as you do.", server });
    return;
  }
  try {
    const response = await fetch(`${server}/api/pdfs/from-link`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body:    JSON.stringify(html ? { url, html } : { url })
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body && body.id) {
      update(tabId, { url, state: 'saved', title: body.title, bookUrl: `${server}/books/${body.id}` });
    } else if (response.status === 401 || (typeof body === 'string' && /authorization|jwt|token/i.test(body))) {
      pendingSave = { tabId, page: { url, title, html } };
      update(tabId, { url, state: 'failed', title, ifLoggedOut: true, error: "Your memcode login has expired - log in again, and this page will be saved as soon as you do.", server });
    } else {
      update(tabId, { url, state: 'failed', title, error: typeof body === 'string' ? body : `Couldn't save this page (${response.status})` });
    }
  } catch {
    update(tabId, { url, state: 'failed', title, error: "Couldn't reach memcode - check your connection." });
  }
};

const saveTab = async (tabId) => {
  let page = null;
  try {
    page = await pageOf(tabId);
  } catch {
    // [claude comment] Firefox's own pages can't be read by extensions - its pdf viewer is one of them, so a pdf open in a tab is sent by its address and the server downloads it
    const tab = await browser.tabs.get(tabId);
    if (/^https?:/.test(tab.url)) page = { url: tab.url, title: tab.title, html: null };
  }
  if (page) {
    await save(tabId, page);
  } else {
    update(tabId, { url: null, state: 'failed', error: "This page can't be saved - Firefox doesn't let extensions read its own pages (like about: pages or addons.mozilla.org)." });
  }
};

browser.runtime.onMessage.addListener(async (message) => {
  if (message.type === 'memcodeLogin') {
    const { tokens } = await browser.storage.local.get('tokens');
    const updated = { ...(tokens ? tokens : {}) };
    if (message.token) { updated[message.origin] = message.token; } else { delete updated[message.origin]; }
    await browser.storage.local.set({ tokens: updated });
    if (message.token && message.token !== (tokens ? tokens[message.origin] : null) && pendingSave && message.origin === await serverOf()) {
      const { tabId, page } = pendingSave;
      pendingSave = null;
      save(tabId, page);
    }
  } else if (message.type === 'saveTab') {
    const current = savesByTab[message.tabId];
    // [claude comment] opening the popup again on a page that is being or was just saved shows that save instead of saving the page twice
    if (!current || current.url !== message.url || current.state === 'failed') saveTab(message.tabId);
  } else if (message.type === 'retry') {
    saveTab(message.tabId);
  } else if (message.type === 'getSave') {
    return savesByTab[message.tabId] ? savesByTab[message.tabId] : null;
  }
  return undefined;
});

browser.tabs.onRemoved.addListener((tabId) => {
  delete savesByTab[tabId];
  if (pendingSave && pendingSave.tabId === tabId) pendingSave = null;
});

browser.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') browser.tabs.create({ url: browser.runtime.getURL('welcome.html') });
});

browser.contextMenus.create({ id: 'save-page', title: 'Save page to memcode', contexts: ['page'] });
browser.contextMenus.create({ id: 'save-link', title: 'Save link to memcode', contexts: ['link'] });

browser.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'save-page') {
    saveTab(tab.id);
  } else if (info.menuItemId === 'save-link') {
    save(tab.id, { url: info.linkUrl, title: info.linkText, html: null });
  }
});
