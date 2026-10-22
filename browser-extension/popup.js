const elements = {
  state:    document.getElementById('state'),
  title:    document.getElementById('title'),
  error:    document.getElementById('error'),
  openBook: document.getElementById('open-book'),
  logIn:    document.getElementById('log-in'),
  retry:    document.getElementById('retry')
};

const show = (save) => {
  const state = save ? save.state : 'saving';
  elements.state.textContent = save && save.ifLoggedOut ? 'Almost there' : { saving: 'Saving to memcode…', saved: 'Saved to memcode', failed: "Couldn't save" }[state];
  elements.title.textContent = save && save.title ? save.title : '';
  elements.error.hidden = state !== 'failed';
  elements.error.textContent = save && save.error ? save.error : '';
  elements.openBook.hidden = state !== 'saved';
  if (state === 'saved') elements.openBook.href = save.bookUrl;
  elements.logIn.hidden = !(state === 'failed' && save.ifLoggedOut);
  if (state === 'failed' && save.ifLoggedOut) elements.logIn.href = `${save.server}/books`;
  elements.retry.hidden = state !== 'failed' || save.ifLoggedOut;
};

// [claude comment] opening the popup is the "save" click - the background page does the saving, the popup shows how it goes until it's closed
const start = async () => {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  await browser.runtime.sendMessage({ type: 'saveTab', tabId: tab.id, url: tab.url });
  const poll = async () => {
    const save = await browser.runtime.sendMessage({ type: 'getSave', tabId: tab.id });
    show(save);
    if (!save || save.state === 'saving') setTimeout(poll, 400);
  };
  elements.retry.addEventListener('click', async () => {
    await browser.runtime.sendMessage({ type: 'retry', tabId: tab.id });
    show(null);
    setTimeout(poll, 400);
  });
  // [claude comment] a new tab next to this one - Firefox opens target="_blank" links from a popup in a new window
  [elements.openBook, elements.logIn].forEach((link) => link.addEventListener('click', async (event) => {
    event.preventDefault();
    await browser.tabs.create({ url: link.href, index: tab.index + 1 });
    window.close();
  }));
  poll();
};

start();
