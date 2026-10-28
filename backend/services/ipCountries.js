import zlib from 'zlib';

// [claude comment] the country of an IPv4 address, from DB-IP's free "IP to Country Lite" (db-ip.com, CC BY 4.0 - credited where the countries show, on /admin/analytics); downloaded when first needed and again once a day, published monthly
const dayMs = 24 * 60 * 60 * 1000;

let starts = null;
let ends = null;
let countries = null;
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

// [claude comment] this month's file, or last month's early in a month before the new one is out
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

// [claude comment] rows are "start,end,country" sorted by start - only the IPv4 ones are kept
const parse = (text) => {
  const rowStarts = [];
  const rowEnds = [];
  const rowCountries = [];
  text.split('\n').forEach((line) => {
    const [start, end, country] = line.split(',');
    const startNumber = start ? ipv4ToNumber(start) : null;
    if (startNumber === null) return;
    rowStarts.push(startNumber);
    rowEnds.push(ipv4ToNumber(end));
    rowCountries.push(country.trim());
  });
  starts = Float64Array.from(rowStarts);
  ends = Float64Array.from(rowEnds);
  countries = rowCountries;
};

const load = async () => {
  if (starts && Date.now() - loadedAt < dayMs) return;
  if (!loading) {
    loading = download()
      .then((text) => { parse(text); loadedAt = Date.now(); })
      .catch(() => {})
      .finally(() => { loading = null; });
  }
  await loading;
};

// [claude comment] ip => a two-letter country code, or null when unknown (not IPv4, or the file isn't downloaded yet) - doesn't wait for the download, which takes DB-IP's server about 20 seconds
const lookup = () => {
  load();
  return (ip) => {
    const n = ip ? ipv4ToNumber(ip) : null;
    if (!starts || n === null) return null;
    let low = 0;
    let high = starts.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (n < starts[middle]) {
        high = middle - 1;
      } else if (n > ends[middle]) {
        low = middle + 1;
      } else {
        return countries[middle] === 'ZZ' ? null : countries[middle];
      }
    }
    return null;
  };
};

export default { lookup };
