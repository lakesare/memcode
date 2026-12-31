const TESSARUM_API_BASE = 'https://tessarum.com/boards/api/v1';
const CACHE_TTL_MS = 30 * 60 * 1000;
const BATCH_SIZE = 25;
const REQUEST_TIMEOUT_MS = 10_000;

const formatPainting = (painting) => ({
  url: painting.urls.image,
  thumbUrl: painting.urls.thumb,
  title: painting.title,
  artist: painting.artist,
  date: painting.date,
  museum: painting.museum,
  pageUrl: painting.urls.page,
  sourceUrl: painting.urls.source,
  license: painting.license?.code || null
});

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
      const url = `${TESSARUM_API_BASE}/random?orientation=landscape&minWidth=1200&license=cc0&limit=${BATCH_SIZE}`;
      BackgroundApi.refillPromise = BackgroundApi.fetchJson(url)
        .then((data) => {
          const results = Array.isArray(data?.results) ? data.results : [];
          const paintings = results.filter((item) => item?.urls?.image);
          BackgroundApi.queue = paintings;
          BackgroundApi.fetchedAt = Date.now();
          return paintings.length > 0;
        })
        .finally(() => {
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
        const params = new URLSearchParams({
          q: query,
          orientation: 'landscape',
          minWidth: '1200',
          license: 'cc0',
          limit: '10'
        });
        const data = await BackgroundApi.fetchJson(`${TESSARUM_API_BASE}/search?${params}`);
        const candidates = (Array.isArray(data?.results) ? data.results : []).filter((item) => item?.urls?.image);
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
