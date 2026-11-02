/* global iconAnimation */

const elements = {
  icon:     document.getElementById('icon'),
  state:    document.getElementById('state'),
  title:    document.getElementById('title'),
  error:    document.getElementById('error'),
  openBook: document.getElementById('open-book'),
  logIn:    document.getElementById('log-in'),
  allow:    document.getElementById('allow'),
  remove:   document.getElementById('remove'),
  retry:    document.getElementById('retry')
};

elements.icon.width = elements.icon.height = Math.round(44 * devicePixelRatio);
const icon = iconAnimation((render) => elements.icon.getContext('2d').putImageData(render(elements.icon.width), 0, 0));

// [claude comment] the title stays as it was when the popup opened, so it doesn't change under the reader - the page's own, or memcode's name for the book once the server has made it
let shownTitle = null;

let shownSave = null;

const show = (save) => {
  shownSave = save;
  const ifLoggedOut = !!save.ifLoggedOut;
  icon.show(ifLoggedOut ? 'waiting' : save.state);
  elements.state.textContent = ifLoggedOut ? 'Almost there' : { saved: 'Saved to memread', failed: "Couldn't save", removed: 'Removed from memread' }[save.state];
  if (shownTitle === null) shownTitle = save.bookTitle ? save.bookTitle : (save.title ? save.title : '');
  elements.title.textContent = shownTitle;
  elements.error.hidden = !save.error;
  elements.error.textContent = save.error ? save.error : '';
  elements.openBook.hidden = save.state !== 'saved';
  elements.openBook.href = save.bookUrl ? save.bookUrl : '#';
  elements.remove.hidden = save.state !== 'saved';
  elements.logIn.hidden = !ifLoggedOut;
  if (ifLoggedOut) elements.logIn.href = `${save.server}/books`;
  elements.allow.hidden = !save.ifNoAccess;
  elements.retry.hidden = !(save.state === 'removed' || (save.state === 'failed' && !ifLoggedOut && !save.ifNoAccess));
  elements.retry.textContent = save.state === 'removed' ? 'Save again' : 'Try again';
};

// [claude comment] opening the popup is the "save" click - the background page does the saving, the popup shows how it goes until it's closed
const start = async () => {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  await browser.runtime.sendMessage({ type: 'saveTab', tabId: tab.id, url: tab.url });
  const poll = async () => {
    const save = await browser.runtime.sendMessage({ type: 'getSave', tabId: tab.id });
    if (save) show(save);
    setTimeout(poll, 250);
  };
  elements.retry.addEventListener('click', () => browser.runtime.sendMessage({ type: 'retry', tabId: tab.id }));
  elements.remove.addEventListener('click', () => browser.runtime.sendMessage({ type: 'remove', tabId: tab.id }));
  // [claude comment] the browser asks for site access only straight from a click, so the request comes before anything is awaited
  elements.allow.addEventListener('click', () => {
    const server = shownSave.server;
    browser.permissions.request({ origins: [server.startsWith('http://localhost') ? 'http://localhost/*' : `${server}/*`] })
      .then((ifAllowed) => ifAllowed && browser.runtime.sendMessage({ type: 'retry', tabId: tab.id }));
  });
  // [claude comment] the background page opens the book once the server has given it an id, which can be after the popup is closed
  elements.openBook.addEventListener('click', async (event) => {
    event.preventDefault();
    await browser.runtime.sendMessage({ type: 'openBook', tabId: tab.id });
    window.close();
  });
  // [claude comment] a new tab next to this one - Firefox opens target="_blank" links from a popup in a new window
  elements.logIn.addEventListener('click', async (event) => {
    event.preventDefault();
    await browser.tabs.create({ url: elements.logIn.href, index: tab.index + 1 });
    window.close();
  });
  poll();
};

start();
