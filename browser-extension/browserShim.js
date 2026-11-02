// [claude comment] Chrome has only chrome.*, which in Manifest V3 returns promises as Firefox's browser.* does
if (typeof globalThis.browser === 'undefined') globalThis.browser = chrome;
