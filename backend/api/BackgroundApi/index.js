const TESSARUM_API_BASE = 'https://tessarum.com/boards/api/v1';
const CACHE_TTL_MS = 30 * 60 * 1000;
const DEFAULT_QUERY = 'landscape';
const DEFAULT_MIN_SCORE = '0.23';
const BATCH_SIZE = 100;
const REQUEST_TIMEOUT_MS = 10_000;

const pickBestUrl = (urls) => urls?.wide || urls?.hd || urls?.image || null;

const formatPainting = (painting) => ({
  url: pickBestUrl(painting.urls),
  hdUrl: painting.urls.hd || null,
  fullUrl: painting.urls.full || null,
  thumbUrl: painting.urls.thumb,
  title: painting.title,
  artist: painting.artist,
  date: painting.date,
  museum: painting.museum,
  pageUrl: painting.urls.page,
  sourceUrl: painting.urls.source,
  license: painting.license?.code || null
});

const shuffle = (items) => {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

class BackgroundApi {
  static queue = [];
  static fetchedAt = 0;
  static refillPromise = null;

  static async fetchJson(url) {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (!res.ok) {
      throw new Error(`Tessarum API responded with ${res.status}`);
    }
    return res.json();
  }

  static refill = () => {
    if (!BackgroundApi.refillPromise) {
      const fetchPaintings = async (url) => {
        const data = await BackgroundApi.fetchJson(url);
        const results = Array.isArray(data?.results) ? data.results : [];
        return results.filter((item) => pickBestUrl(item?.urls));
      };
      const params = new URLSearchParams({
        q: DEFAULT_QUERY,
        mode: 'visual',
        orientation: 'landscape',
        license: 'public-domain',
        hasHd: 'true',
        minScore: DEFAULT_MIN_SCORE,
        limit: String(BATCH_SIZE)
      });
      BackgroundApi.refillPromise = (async () => {
        let paintings = await fetchPaintings(`${TESSARUM_API_BASE}/search?${params}`);
        if (paintings.length === 0) {
          const fallbackParams = new URLSearchParams({
            orientation: 'landscape',
            license: 'public-domain',
            hasHd: 'true',
            limit: String(BATCH_SIZE)
          });
          paintings = await fetchPaintings(`${TESSARUM_API_BASE}/random?${fallbackParams}`);
        }
        if (paintings.length === 0) {
          const wideParams = new URLSearchParams({
            orientation: 'landscape',
            minWidth: '1200',
            license: 'public-domain',
            limit: '25'
          });
          paintings = await fetchPaintings(`${TESSARUM_API_BASE}/random?${wideParams}`);
        }
        BackgroundApi.queue = shuffle(paintings);
        BackgroundApi.fetchedAt = Date.now();
        return paintings.length > 0;
      })().finally(() => {
        BackgroundApi.refillPromise = null;
      });
    }
    return BackgroundApi.refillPromise;
  }

  static async nextCachedPainting() {
    const isStale = () => Date.now() - BackgroundApi.fetchedAt > CACHE_TTL_MS;
    while (BackgroundApi.queue.length === 0 || isStale()) {
      const ifFound = await BackgroundApi.refill();
      if (!ifFound) return null;
    }
    return BackgroundApi.queue.shift();
  }

  // GET /api/BackgroundApi.getRandomPainting (optional ?q=moonlit+sea)
  static getRandomPainting = async (request, response) => {
    try {
      const query = typeof request.body?.q === 'string' ? request.body.q.trim().slice(0, 120) : '';
      let painting = null;

      if (query) {
        const hdParams = new URLSearchParams({
          q: query,
          orientation: 'landscape',
          license: 'public-domain',
          hasHd: 'true',
          minScore: DEFAULT_MIN_SCORE,
          limit: '20'
        });
        const hdData = await BackgroundApi.fetchJson(`${TESSARUM_API_BASE}/search?${hdParams}`);
        const candidates = (Array.isArray(hdData?.results) ? hdData.results : []).filter((item) => pickBestUrl(item?.urls));
        if (candidates.length < 3) {
          try {
            const allParams = new URLSearchParams({
              q: query,
              orientation: 'landscape',
              license: 'public-domain',
              minWidth: '1200',
              limit: '10'
            });
            const allData = await BackgroundApi.fetchJson(`${TESSARUM_API_BASE}/search?${allParams}`);
            const seen = new Set(candidates.map((item) => item.id));
            for (const item of Array.isArray(allData?.results) ? allData.results : []) {
              if (pickBestUrl(item?.urls) && !seen.has(item.id)) {
                seen.add(item.id);
                candidates.push(item);
              }
            }
          } catch (fallbackError) {
            if (candidates.length === 0) throw fallbackError;
          }
        }
        if (candidates.length > 0) {
          painting = candidates[Math.floor(Math.random() * candidates.length)];
        }
      } else {
        painting = await BackgroundApi.nextCachedPainting();
      }

      if (!painting) {
        return response.error('No background painting found');
      }

      response.success(formatPainting(painting));
    } catch (error) {
      console.error('BackgroundApi.getRandomPainting error:', error);
      response.error('Failed to fetch random background painting');
    }
  };
}

export default BackgroundApi;
