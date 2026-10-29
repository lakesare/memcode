// [claude comment] memcode keeps its login in localStorage - this hands it to the extension whenever a memcode page is open, so saving works without a separate login
browser.runtime.sendMessage({ type: 'memcodeLogin', origin: location.origin, token: localStorage.getItem('jwt') });

browser.runtime.onMessage.addListener((message) => {
  if (message.type === 'booksChanged') window.dispatchEvent(new CustomEvent('memread-books-changed'));
});
