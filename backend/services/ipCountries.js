import zlib from 'zlib';

// [claude comment] the country of an IP address, from DB-IP's free "IP to Country Lite" (db-ip.com, CC BY 4.0 - credited where the countries show, on /admin/analytics); downloaded into memory (about 20 MB) at boot and again once a day, published monthly
const dayMs = 24 * 60 * 60 * 1000;

let tables = null;
let loadedAt = 0;
let loading = null;

const ipv4ToNumber = (ip) => {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const part of parts) {
    const byte = Number(part);
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) return null;
    n = n * 256 + byte;
  }
  return n;
};

// [claude comment] an IPv6 address as a BigInt, with an IPv4-mapped one (::ffff:1.2.3.4) included
const ipv6ToBigInt = (ip) => {
  const lastGroup = ip.split(':').pop();
  if (lastGroup.includes('.')) {
    const v4 = ipv4ToNumber(lastGroup);
    if (v4 === null) return null;
    const prefix = ipv6ToBigInt(ip.slice(0, -lastGroup.length) + '0:0');
    return prefix === null ? null : prefix + BigInt(v4);
  }
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const groups = halves.length === 2 ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
  if (groups.length !== 8) return null;
  let n = 0n;
  for (const group of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(group)) return null;
    n = n * 65536n + BigInt(parseInt(group, 16));
  }
  return n;
};

const urlsToTry = () => {
  const now = new Date();
  const monthOf = (date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return [monthOf(now), monthOf(lastMonth)].map((month) => `https://download.db-ip.com/free/dbip-country-lite-${month}.csv.gz`);
};

const download = async () => {
  for (const url of urlsToTry()) {
    const response = await fetch(url);
    if (response.ok) return zlib.gunzipSync(Buffer.from(await response.arrayBuffer())).toString('utf8');
  }
  throw new Error('no DB-IP file');
};

// [claude comment] the file is "start,end,country" rows, the IPv4 rows sorted by start and then the IPv6 rows sorted by start - kept as typed arrays in that order, countries as indices into `codes`
const parse = (text) => {
  const lines = text.split('\n').filter((line) => line.includes(','));
  const nV4 = lines.findIndex((line) => line.includes(':'));
  const v4 = { start: new Float64Array(nV4), end: new Float64Array(nV4), code: new Uint16Array(nV4), n: 0 };
  const nV6 = lines.length - nV4;
  const v6 = { startHi: new BigUint64Array(nV6), startLo: new BigUint64Array(nV6), endHi: new BigUint64Array(nV6), endLo: new BigUint64Array(nV6), code: new Uint16Array(nV6), n: 0 };
  const codes = [];
  const codeIndex = {};
  lines.forEach((line) => {
    const [start, end, country] = line.split(',');
    const code = country.trim();
    if (!(code in codeIndex)) { codeIndex[code] = codes.length; codes.push(code); }
    if (start.includes(':')) {
      const startNumber = ipv6ToBigInt(start);
      const endNumber = ipv6ToBigInt(end);
      if (startNumber === null || endNumber === null) return;
      v6.startHi[v6.n] = startNumber >> 64n; v6.startLo[v6.n] = startNumber & 0xffffffffffffffffn;
      v6.endHi[v6.n]   = endNumber >> 64n;   v6.endLo[v6.n]   = endNumber & 0xffffffffffffffffn;
      v6.code[v6.n] = codeIndex[code];
      v6.n += 1;
    } else {
      const startNumber = ipv4ToNumber(start);
      const endNumber = ipv4ToNumber(end);
      if (startNumber === null || endNumber === null) return;
      v4.start[v4.n] = startNumber; v4.end[v4.n] = endNumber; v4.code[v4.n] = codeIndex[code];
      v4.n += 1;
    }
  });
  return { v4, v6, codes };
};

const load = async () => {
  if (tables && Date.now() - loadedAt < dayMs) return;
  if (!loading) {
    loading = download()
      .then((text) => { tables = parse(text); loadedAt = Date.now(); })
      .catch(() => {})
      .finally(() => { loading = null; });
  }
  await loading;
};

load();

const binarySearch = (n, ifBeforeStart, ifAfterEnd) => {
  let low = 0;
  let high = n - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (ifBeforeStart(middle)) {
      high = middle - 1;
    } else if (ifAfterEnd(middle)) {
      low = middle + 1;
    } else {
      return middle;
    }
  }
  return -1;
};

const compare = (hi, lo, otherHi, otherLo) =>
  hi !== otherHi ? (hi < otherHi ? -1 : 1) : (lo === otherLo ? 0 : (lo < otherLo ? -1 : 1));

const codeOf = (ip) => {
  const { v4, v6, codes } = tables;
  const v4Address = ip.includes(':') ? null : ipv4ToNumber(ip);
  if (v4Address !== null) {
    const i = binarySearch(v4.n, (m) => v4Address < v4.start[m], (m) => v4Address > v4.end[m]);
    return i === -1 ? null : codes[v4.code[i]];
  }
  const v6Address = ip.includes(':') ? ipv6ToBigInt(ip) : null;
  if (v6Address === null) return null;
  if (v6Address >> 32n === 0xffffn) return codeOf(String((v6Address >> 24n) & 0xffn) + '.' + String((v6Address >> 16n) & 0xffn) + '.' + String((v6Address >> 8n) & 0xffn) + '.' + String(v6Address & 0xffn));
  const hi = v6Address >> 64n;
  const lo = v6Address & 0xffffffffffffffffn;
  const i = binarySearch(v6.n, (m) => compare(hi, lo, v6.startHi[m], v6.startLo[m]) < 0, (m) => compare(hi, lo, v6.endHi[m], v6.endLo[m]) > 0);
  return i === -1 ? null : codes[v6.code[i]];
};

// [claude comment] resolves to a function: ip => a two-letter country code, or null when unknown; waits for the file when a download is in progress (DB-IP's server takes about 20 seconds)
const lookup = async () => {
  await load();
  return (ip) => {
    if (!tables || !ip) return null;
    const code = codeOf(ip);
    return code === 'ZZ' ? null : code;
  };
};

export default { lookup };
