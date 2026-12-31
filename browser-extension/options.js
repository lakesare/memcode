const DEFAULT_SERVER = 'https://www.memcode.com';
const LOCALHOST = 'http://localhost/*';
const localRadio = document.getElementById('local');
const portInput = document.getElementById('port');
const denied = document.getElementById('denied');

// [claude comment] the server is stored as an origin ("http://localhost:3001"), the same form memcodeLogin.js hands logins over in
const save = async () => {
  const port = parseInt(portInput.value, 10);
  if (localRadio.checked && port >= 1 && port <= 65535) {
    // [claude comment] localhost is an optional permission (so a published memread doesn't run on everyone's local pages) - Firefox asks the user for it here, and only from a click or a keypress
    const ifAllowed = await browser.permissions.request({ origins: [LOCALHOST] }).catch(() => false);
    denied.hidden = ifAllowed;
    if (ifAllowed) {
      browser.storage.local.set({ server: `http://localhost:${port}` });
    } else {
      localRadio.checked = false;
      document.querySelector(`input[value="${DEFAULT_SERVER}"]`).checked = true;
      browser.storage.local.set({ server: DEFAULT_SERVER });
    }
  } else if (!localRadio.checked) {
    denied.hidden = true;
    browser.storage.local.set({ server: DEFAULT_SERVER });
  }
};

browser.storage.local.get('server').then(({ server }) => {
  const local = server && server.match(/^http:\/\/localhost:(\d+)$/);
  if (local) {
    localRadio.checked = true;
    portInput.value = local[1];
  } else {
    document.querySelector(`input[value="${DEFAULT_SERVER}"]`).checked = true;
  }
});

document.querySelectorAll('input[name="server"]').forEach((radio) => radio.addEventListener('change', save));
portInput.addEventListener('input', () => {
  localRadio.checked = true;
  save();
});
