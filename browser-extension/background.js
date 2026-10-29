/* global iconAnimation */

const DEFAULT_SERVER = 'https://www.memcode.com';

// [claude comment] the latest save of every tab: { saveId, url, state: 'saved' | 'failed' | 'removed', title, server, bookUrl, ifReady, bookTitle, error, ifLoggedOut } - 'saved' from the click on, while the server is still making the book (ifReady once it has, bookTitle is the name memcode gave it); the popup only shows it, so closing the popup doesn't stop a save
const savesByTab = {};

// [claude comment] the book id of every tab's save: { saveId, server, pdfId } - pdfId is a promise of the id, or of null when the save failed before the server made the book's row
const pdfIdsByTab = {};

// [claude comment] a page saved while logged out of memcode - { tabId, page, readPage } - saved for real as soon as memcode tells us about a login
let pendingSave = null;

let lastSaveId = 0;

const CANT_READ = "This page can't be saved - Firefox doesn't let extensions read its own pages (like about: pages or addons.mozilla.org).";

const serverOf = async () => {
  const { server } = await browser.storage.local.get('server');
  return server ? server : DEFAULT_SERVER;
};

const tokenFor = async (server) => {
  const { tokens } = await browser.storage.local.get('tokens');
  return tokens && tokens[server] ? tokens[server] : null;
};

const iconsByTab = {};

const update = (tabId, save) => {
  savesByTab[tabId] = save;
  if (!iconsByTab[tabId]) {
    iconsByTab[tabId] = iconAnimation((render) => {
      browser.browserAction.setIcon({ tabId, imageData: { 16: render(16), 32: render(32) } }).catch(() => {});
    });
  }
  iconsByTab[tabId].show(save.ifLoggedOut ? 'waiting' : save.state);
};

const patch = (tabId, saveId, changes) => {
  const current = savesByTab[tabId];
  if (current && current.saveId === saveId) update(tabId, { ...current, ...changes });
};

const forget = (tabId) => {
  delete savesByTab[tabId];
  delete pdfIdsByTab[tabId];
  if (iconsByTab[tabId]) {
    iconsByTab[tabId].stop();
    delete iconsByTab[tabId];
  }
  browser.browserAction.setIcon({ tabId }).catch(() => {});
};

// [claude comment] runs in the page: readable stylesheets become <style>s with absolute addresses (the server can't read a file: page's css, nor css behind a login), fixed overlays (cookie banners, chat buttons) are left out, sticky parts stop sticking, scrolling boxes are opened up so the reader can split them into pages, and flex and grid items may get narrower than their widest content (a long formula) so the text fits the reader's narrower pages
const capturePage = () => {
  const absoluteUrls = (css, base) => css.replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (whole, quote, address) => {
    if (!address || /^(data:|#)/i.test(address)) return whole;
    try {
      return `url("${new URL(address, base).href}")`;
    } catch {
      return 'url("")';
    }
  });
  const cssOf = (sheet) => {
    const base = sheet.href ? sheet.href : location.href;
    try {
      return Array.from(sheet.cssRules).map((rule) => {
        if (rule.type === CSSRule.IMPORT_RULE) {
          const imported = rule.styleSheet ? cssOf(rule.styleSheet) : null;
          return imported !== null ? imported : `@import url("${new URL(rule.href, base).href}");`;
        } else {
          return absoluteUrls(rule.cssText, base);
        }
      }).join('\n');
    } catch {
      return null;
    }
  };
  const live = Array.from(document.documentElement.querySelectorAll('*'));
  const clone = document.documentElement.cloneNode(true);
  const copies = Array.from(clone.querySelectorAll('*'));
  const copyOf = new Map(live.map((element, index) => [element, copies[index]]));
  const unroll = (element) => {
    const copy = copyOf.get(element);
    copy.style.overflow = 'visible';
    copy.style.height = 'auto';
    copy.style.maxHeight = 'none';
  };
  live.forEach((element, index) => {
    const copy = copies[index];
    if (element.localName === 'style' || (element.localName === 'link' && /stylesheet/i.test(element.rel))) {
      const css = element.sheet ? cssOf(element.sheet) : null;
      if (css !== null) {
        const style = document.createElement('style');
        if (element.id) style.id = element.id;
        if (element.href) style.setAttribute('data-href', element.href);
        if (element.media) style.setAttribute('media', element.media);
        style.textContent = css;
        copy.replaceWith(style);
      } else if (element.localName === 'link') {
        copy.setAttribute('href', element.href);
      }
    } else if (document.body.contains(element)) {
      const style = getComputedStyle(element);
      if (style.position === 'fixed') {
        copy.remove();
      } else {
        if (style.position === 'sticky') copy.style.position = 'static';
        if (style.minWidth === 'auto') copy.style.minWidth = '0';
        if (/auto|scroll/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1) {
          unroll(element);
          for (let parent = element.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
            if (getComputedStyle(parent).overflowY !== 'visible') unroll(parent);
          }
        }
      }
    }
  });
  return { url: location.href, title: document.title, contentType: document.contentType, html: `<!DOCTYPE html>${clone.outerHTML}` };
};

// [claude comment] the page as the browser shows it - with whatever a login or the page's scripts put there, which the server couldn't get by fetching the address itself
const pageOf = async (tabId) => {
  const [page] = await browser.tabs.executeScript(tabId, { code: `(${capturePage.toString()})()` });
  // [claude comment] a pdf, epub or image shown in a tab isn't a web page - the server downloads the file itself
  return /html/.test(page.contentType) ? page : { url: page.url, title: page.title, html: null };
};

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
const sendPage = async (tabId, saveId, server, token, readPage, resolvePdfId) => {
  const fail = (changes) => {
    resolvePdfId(null);
    const current = savesByTab[tabId];
    if (current && current.saveId === saveId && current.state === 'saved') update(tabId, { ...current, state: 'failed', ...changes });
  };
  try {
    const { url, title, html } = await readPage();
    const response = await fetch(`${server}/api/pdfs/from-link`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body:    JSON.stringify(html ? { url, title, html, ifRightAway: true } : { url, title, ifRightAway: true })
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (response.status === 401 || (typeof body === 'string' && /authorization|jwt|token/i.test(body))) {
        pendingSave = { tabId, page: { url, title }, readPage: async () => ({ url, title, html }) };
        fail({ ifLoggedOut: true, error: "Your memcode login has expired - log in again, and this page will be saved as soon as you do." });
      } else {
        fail({ error: typeof body === 'string' ? body : `Couldn't save this page (${response.status})` });
      }
    } else {
      const nextLine = linesOf(response);
      const row = await nextLine();
      resolvePdfId(row.id);
      patch(tabId, saveId, { bookUrl: `${server}/books/${row.id}` });
      const book = row.s3Key ? row : await nextLine();
      if (book && book.id) {
        patch(tabId, saveId, { bookTitle: book.title, ifReady: true });
      } else if (!(book && book.removed)) {
        fail({ error: book && book.error ? book.error : "Couldn't save this page" });
      }
    }
  } catch (error) {
    fail({ error: error.ifForUser ? error.message : "Couldn't reach memcode - check your connection." });
  }
};

// [claude comment] shown as saved right away - readPage() gives { url, title, html } to send; a save of a logged-out user waits for the login instead
const save = async (tabId, { url, title }, readPage) => {
  lastSaveId += 1;
  const saveId = lastSaveId;
  const server = await serverOf();
  const token = await tokenFor(server);
  if (!token) {
    pendingSave = { tabId, page: { url, title }, readPage };
    update(tabId, { saveId, url, state: 'failed', title, ifLoggedOut: true, error: "Log in to memcode - this page will be saved as soon as you do.", server });
  } else {
    let resolvePdfId = null;
    pdfIdsByTab[tabId] = { saveId, server, pdfId: new Promise((resolve) => { resolvePdfId = resolve; }) };
    update(tabId, { saveId, url, state: 'saved', title, server });
    sendPage(tabId, saveId, server, token, readPage, resolvePdfId);
  }
};

const readTab = async (tabId) => {
  try {
    return await pageOf(tabId);
  } catch {
    // [claude comment] Firefox's own pages can't be read by extensions - its pdf viewer is one of them, so a pdf open in a tab is sent by its address and the server downloads it
    const tab = await browser.tabs.get(tabId);
    if (/^https?:/.test(tab.url)) {
      return { url: tab.url, title: tab.title, html: null };
    } else {
      throw Object.assign(new Error(CANT_READ), { ifForUser: true });
    }
  }
};

const saveTab = async (tabId) => {
  const tab = await browser.tabs.get(tabId);
  if (/^(https?|file):/.test(tab.url)) {
    await save(tabId, { url: tab.url, title: tab.title }, () => readTab(tabId));
  } else {
    lastSaveId += 1;
    update(tabId, { saveId: lastSaveId, url: tab.url, state: 'failed', error: CANT_READ });
  }
};

const openBook = async (tabId) => {
  const book = pdfIdsByTab[tabId];
  const pdfId = book ? await book.pdfId : null;
  if (pdfId) {
    const tab = await browser.tabs.get(tabId);
    browser.tabs.create({ url: `${book.server}/books/${pdfId}`, index: tab.index + 1 });
  }
};

// [claude comment] shown as removed right away - a book still being made is removed as soon as the server has its row, and the server then throws away what it made
const remove = async (tabId) => {
  const current = savesByTab[tabId];
  const book = pdfIdsByTab[tabId];
  if (current && current.state === 'saved' && book && book.saveId === current.saveId) {
    update(tabId, { ...current, state: 'removed', error: null });
    const pdfId = await book.pdfId;
    if (pdfId) {
      const response = await fetch(`${book.server}/api/PdfApi.deletePdf`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await tokenFor(book.server)}` },
        body:    JSON.stringify({ pdfId })
      }).catch(() => null);
      if (!response || !response.ok) patch(tabId, current.saveId, { state: 'saved', error: "Couldn't remove this page - check your connection." });
    }
  }
};

browser.runtime.onMessage.addListener(async (message) => {
  if (message.type === 'memcodeLogin') {
    const { tokens } = await browser.storage.local.get('tokens');
    const updated = { ...(tokens ? tokens : {}) };
    if (message.token) { updated[message.origin] = message.token; } else { delete updated[message.origin]; }
    await browser.storage.local.set({ tokens: updated });
    if (message.token && message.token !== (tokens ? tokens[message.origin] : null) && pendingSave && message.origin === await serverOf()) {
      const { tabId, page, readPage } = pendingSave;
      pendingSave = null;
      save(tabId, page, readPage);
    }
  } else if (message.type === 'saveTab') {
    const current = savesByTab[message.tabId];
    // [claude comment] opening the popup again on a page that was just saved shows that save instead of saving the page twice
    if (!current || current.url !== message.url || current.state === 'failed' || current.state === 'removed') await saveTab(message.tabId);
  } else if (message.type === 'retry') {
    await saveTab(message.tabId);
  } else if (message.type === 'openBook') {
    openBook(message.tabId);
  } else if (message.type === 'remove') {
    remove(message.tabId);
  } else if (message.type === 'getSave') {
    return savesByTab[message.tabId] ? savesByTab[message.tabId] : null;
  }
  return undefined;
});

// [claude comment] Firefox only resets a tab's icon when a new document loads, not when the page changes its own address with history.pushState (Substack does), so a save is forgotten on either
browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  const current = savesByTab[tabId];
  if (current && (changeInfo.status === 'loading' || (changeInfo.url && changeInfo.url.split('#')[0] !== String(current.url).split('#')[0]))) forget(tabId);
});

browser.tabs.onRemoved.addListener((tabId) => {
  forget(tabId);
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
    save(tab.id, { url: info.linkUrl, title: info.linkText }, async () => ({ url: info.linkUrl, title: info.linkText, html: null }));
  }
});
