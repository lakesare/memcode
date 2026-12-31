import { openEpub, layOutEpub, forgetEpubLayouts, epubTitleOf, layoutKeyOf } from '~/services/epub/loadEpub';

const CACHE_NAME = 'pdfs_v1';

const fileUrl = (pdfId) => `/api/pdfs/${pdfId}/file`;

let pdfjsPromise = null;
const getPdfjs = () => {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs').then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      return pdfjs;
    });
  }
  return pdfjsPromise;
};

const openCache = async () => {
  try {
    return await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
};

// [claude comment] books are big and rarely change, so after the first download they're read from the Cache API (tablet + flaky wifi) - a book whose file was replaced (fileVersion > 0) is only read from there if it's that version
const downloadPdfBytes = async (pdfId, expectedSize, onProgress, fileVersion = 0) => {
  const cache = await openCache();
  const cached = cache ? await cache.match(fileUrl(pdfId)) : null;
  if (cached) {
    const cachedBytes = new Uint8Array(await cached.arrayBuffer());
    // [claude comment] a copy cut short (the browser quit while saving it) renders later pages without their scans, so it's downloaded again
    if ((!expectedSize || cachedBytes.length === expectedSize) && (!fileVersion || cached.headers.get('X-File-Version') === String(fileVersion))) {
      return cachedBytes;
    } else {
      console.warn(`Cached pdf has ${cachedBytes.length} bytes instead of ${expectedSize}, downloading it again`);
      await cache.delete(fileUrl(pdfId));
    }
  }

  const response = await fetch(fileUrl(pdfId), {
    headers: { Authorization: `Bearer ${localStorage.getItem('jwt')}` },
    ...(fileVersion ? { cache: 'reload' } : {})
  });
  if (!response.ok) {
    throw new Error(`Couldn't download the pdf (${response.status})`);
  }

  const total = parseInt(response.headers.get('Content-Length'), 10) || 0;
  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress && onProgress(loaded, total);
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  chunks.forEach((chunk) => { bytes.set(chunk, offset); offset += chunk.length; });

  if (cache && (!expectedSize || bytes.length === expectedSize)) {
    cache.put(fileUrl(pdfId), new Response(bytes.slice(), { headers: { 'Content-Type': 'application/pdf', 'X-File-Version': String(fileVersion) } })).catch(() => {});
  }
  return bytes;
};

const DOCUMENT_OPTIONS = {
  wasmUrl:             '/pdfjs/wasm/',
  cMapUrl:             '/pdfjs/cmaps/',
  cMapPacked:          true,
  standardFontDataUrl: '/pdfjs/standard_fonts/',
  iccUrl:              '/pdfjs/iccs/',
  // [claude comment] pdf.js draws glyphs itself instead of handing embedded fonts to the browser, which rejects slightly broken ones (Firefox: "rejected by sanitizer") and then shows a substitute font
  disableFontFace:     true
};

const ifEpub = (pdf) => /\.epub$/i.test(pdf.s3Key || '');

const forgetPdfBytes = async (pdf) => {
  const cache = await openCache();
  if (cache) await cache.delete(fileUrl(pdf.id));
  if (ifEpub(pdf)) await forgetEpubLayouts(pdf.id);
};

// onProgress(loaded, total, phase) - phase is 'download', then 'layout' (chapters laid out) for epubs, which are laid out at epubDims ({ pageWidth, pageHeight })
const loadPdf = async (pdf, onProgress, epubDims) => {
  if (ifEpub(pdf)) {
    const bytes = await downloadPdfBytes(pdf.id, pdf.sizeBytes, (loaded, total) => onProgress && onProgress(loaded, total, 'download'), pdf.fileVersion);
    return layOutEpub(await openEpub(bytes), epubDims, (done, total) => onProgress && onProgress(done, total, 'layout'), layoutKeyOf(pdf));
  }
  const [pdfjs, bytes] = await Promise.all([getPdfjs(), downloadPdfBytes(pdf.id, pdf.sizeBytes, (loaded, total) => onProgress && onProgress(loaded, total, 'download'), pdf.fileVersion)]);
  const loadingTask = pdfjs.getDocument({ data: bytes, ...DOCUMENT_OPTIONS });
  const pdfDocument = await loadingTask.promise;

  const pageSizes = await Promise.all(
    Array.from({ length: pdfDocument.numPages }, (_, index) =>
      pdfDocument.getPage(index + 1).then((page) => {
        const viewport = page.getViewport({ scale: 1 });
        return { width: viewport.width, height: viewport.height };
      })
    )
  );

  return { pdfjs, pdfDocument, pageSizes, loadingTask };
};

// [claude comment] fails with a TypeError when the server can't be reached, as fetch() does - the page then keeps the book on this device and queues the upload (changeTypes 'PdfFileApi.upload')
const uploadPdf = async (file, onProgress) => {
  const title = /\.epub$/i.test(file.name) ? await epubTitleOf(file).catch(() => null) : null;
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    // [claude comment] before the file - multer only sees fields that arrive ahead of it
    if (title) formData.append('title', title);
    formData.append('file', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/pdfs/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${localStorage.getItem('jwt')}`);
    xhr.upload.onprogress = (event) => onProgress && onProgress(event.loaded, event.total);
    xhr.onload = () => {
      if (xhr.status === 200) {
        resolve(JSON.parse(xhr.responseText));
      } else {
        reject(new Error(xhr.responseText || `Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new TypeError('Upload failed - check your connection'));
    xhr.send(formData);
  });
};

// [claude comment] the server turns the article on that page into an epub book
const addLink = async (url) => {
  const response = await fetch('/api/pdfs/from-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('jwt')}` },
    body: JSON.stringify({ url })
  }).catch(() => { throw new TypeError('Check your connection'); });
  const body = await response.json().catch(() => null);
  if (response.ok) {
    return body;
  } else {
    throw new Error(typeof body === 'string' ? body : `Couldn't add this link (${response.status})`);
  }
};

// [claude comment] a book added offline is read from here until it's uploaded, then moved to the id the server gave it
const putPdfBytes = async (pdfId, blob) => {
  const cache = await openCache();
  if (cache) await cache.put(fileUrl(pdfId), new Response(blob));
};

const movePdfBytes = async (idMap) => {
  const cache = await openCache();
  if (!cache) return;
  for (const [tempId, realId] of Object.entries(idMap)) {
    const cached = await cache.match(fileUrl(tempId));
    if (cached) {
      await cache.put(fileUrl(realId), cached);
      await cache.delete(fileUrl(tempId));
    }
  }
};

export { loadPdf, uploadPdf, forgetPdfBytes, addLink, putPdfBytes, movePdfBytes };
