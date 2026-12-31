const DEFAULT_SERVER = 'https://www.memcode.com';

// [claude comment] the links follow the server chosen in the extension's settings, and the login step turns into "You're logged in" once memcode has handed its login over (memcodeLogin.js)
const showLogin = async () => {
  const { server: chosen, tokens } = await browser.storage.local.get(['server', 'tokens']);
  const server = chosen ? chosen : DEFAULT_SERVER;
  document.getElementById('log-in').href = `${server}/books`;
  const ifLoggedIn = !!(tokens && tokens[server]);
  document.getElementById('log-in').hidden = ifLoggedIn;
  document.getElementById('logged-in').hidden = !ifLoggedIn;
  // [claude comment] "your library" is plain text until the user is logged in - there's no library to open before that
  if (ifLoggedIn) { document.getElementById('books').href = `${server}/books`; } else { document.getElementById('books').removeAttribute('href'); }
};

showLogin();
browser.storage.onChanged.addListener(showLogin);

// [claude comment] Firefox for Android has no toolbar and no right-click menu - the extension is in the browser's menu there
browser.runtime.getPlatformInfo().then(({ os }) => document.body.classList.toggle('-android', os === 'android'));
