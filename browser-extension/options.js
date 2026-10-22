const DEFAULT_SERVER = 'https://www.memcode.com';
const localRadio = document.getElementById('local');
const portInput = document.getElementById('port');

// [claude comment] the server is stored as an origin ("http://localhost:3001"), the same form memcodeLogin.js hands logins over in
const save = () => {
  const port = parseInt(portInput.value, 10);
  if (localRadio.checked && port >= 1 && port <= 65535) {
    browser.storage.local.set({ server: `http://localhost:${port}` });
  } else if (!localRadio.checked) {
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
