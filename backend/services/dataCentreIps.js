// [claude comment] IPv4 ranges of data centres and cloud providers (github.com/X4BNet/lists_vpn), downloaded when first needed and again once a day - page views from there are crawlers far more often than people
const listUrl = 'https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv4.txt';
const dayMs = 24 * 60 * 60 * 1000;

let ranges = null;
let loadedAt = 0;
let loading = null;

const ipv4ToNumber = (ip) => {
  const parts = ip.replace(/^::ffff:/, '').split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    const byte = Number(part);
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) return null;
    n = n * 256 + byte;
  }
  return n;
};

// [claude comment] sorted [start, end] pairs with overlapping ranges merged, so a binary search finds the one range an address can be in
const parse = (text) => {
  const sorted = text.split('\n').map((line) => line.trim()).filter(Boolean)
    .map((cidr) => {
      const [ip, bits] = cidr.split('/');
      const start = ipv4ToNumber(ip);
      return start === null ? null : [start, start + 2 ** (32 - Number(bits ? bits : 32)) - 1];
    })
    .filter(Boolean)
    .sort((a, b) => a[0] - b[0]);
  const merged = [];
  sorted.forEach(([start, end]) => {
    const last = merged[merged.length - 1];
    if (last && start <= last[1] + 1) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  });
  return merged;
};

const load = async () => {
  if (ranges && Date.now() - loadedAt < dayMs) return ranges;
  if (!loading) {
    loading = fetch(listUrl)
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(`${response.status}`))))
      .then((text) => { ranges = parse(text); loadedAt = Date.now(); })
      .catch(() => {})
      .finally(() => { loading = null; });
  }
  await loading;
  return ranges;
};

// [claude comment] resolves to a function: ip => true or false, or null when the address isn't IPv4 or the list couldn't be downloaded
const checker = async () => {
  const list = await load();
  return (ip) => {
    const n = ip ? ipv4ToNumber(ip) : null;
    if (!list || n === null) return null;
    let low = 0;
    let high = list.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (n < list[middle][0]) {
        high = middle - 1;
      } else if (n > list[middle][1]) {
        low = middle + 1;
      } else {
        return true;
      }
    }
    return false;
  };
};

export default { checker };
