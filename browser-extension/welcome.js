const DEFAULT_SERVER = 'https://www.memcode.com';

// [claude comment] the links follow the server chosen in the extension's settings, and the login step turns into "You're logged in" once memcode has handed its login over (memcodeLogin.js)
const showLogin = async () => {
  const { server: chosen, tokens } = await browser.storage.local.get(['server', 'tokens']);
  const server = chosen ? chosen : DEFAULT_SERVER;
  document.getElementById('log-in').href = `${server}/books`;
  document.getElementById('books').href = `${server}/books`;
  const ifLoggedIn = !!(tokens && tokens[server]);
  document.getElementById('log-in').hidden = ifLoggedIn;
  document.getElementById('logged-in').hidden = !ifLoggedIn;
};

showLogin();
browser.storage.onChanged.addListener(showLogin);
