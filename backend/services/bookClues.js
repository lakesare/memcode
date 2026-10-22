import zlib from 'zlib';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getDocument, PDFDataRangeTransport, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';

import awsS3 from '#~/services/awsS3.js';

GlobalWorkerOptions.workerSrc = import.meta.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs');

const CLUE_CHARS = 1500;
const CLUES_TIMEOUT_MS = 12000;

// [claude comment] bytes [begin, end) of a file in S3 - books are only ever read in small pieces here, never whole
const readRange = async (key, begin, end) => {
  const object = await awsS3.send(new GetObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: key, Range: `bytes=${begin}-${end - 1}` }));
  return Buffer.from(await object.Body.transformToByteArray());
};

// ___pdf
class S3RangeTransport extends PDFDataRangeTransport {
  constructor(key, length) {
    super(length, null);
    this.key = key;
    this.failure = new Promise((resolve, reject) => { this.fail = reject; });
    this.failure.catch(() => {});
  }

  requestDataRange(begin, end) {
    readRange(this.key, begin, end).then((chunk) => this.onDataRange(begin, new Uint8Array(chunk)), this.fail);
  }
}

const pdfCluesOf = async (key, length) => {
  const transport = new S3RangeTransport(key, length);
  const loadingTask = getDocument({
    range:            transport,
    length,
    rangeChunkSize:   256 * 1024,
    disableAutoFetch: true,
    disableStream:    true,
    isEvalSupported:  false,
    disableFontFace:  true
  });
  // [claude comment] a failed S3 read would otherwise leave pdf.js waiting for those bytes forever
  const orFailure = (promise) => Promise.race([promise, transport.failure]);
  try {
    const pdfDocument = await orFailure(loadingTask.promise);
    const { info } = await orFailure(pdfDocument.getMetadata()).catch(() => ({ info: {} }));
    const metadata = [['Title', info && info.Title], ['Author', info && info.Author]].filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`);
    // [claude comment] a title and author in the metadata are enough, the pages are only read when they're missing
    const nOfPagesToRead = metadata.length === 2 ? 0 : Math.min(2, pdfDocument.numPages);
    const pageTexts = [];
    for (let n = 1; n <= nOfPagesToRead && pageTexts.join(' ').length < CLUE_CHARS; n++) {
      const content = await orFailure(pdfDocument.getPage(n).then((page) => page.getTextContent()));
      pageTexts.push(content.items.map((item) => item.str).join(' ').replace(/\s+/g, ' ').trim());
    }
    const firstPages = pageTexts.join(' ').trim();
    return [...metadata, ...(firstPages ? [`First pages: ${firstPages}`] : [])].join('\n');
  } finally {
    await loadingTask.destroy();
  }
};

// ___epub
// [claude comment] an epub is a zip: its list of files sits at the very end, so the end is read first, then only the two small files that hold the book's metadata
const zipEntriesOf = async (key, length) => {
  const tailLength = Math.min(length, 66 * 1024);
  const tail = await readRange(key, length - tailLength, length);
  const endIndex = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (endIndex === -1) throw new Error('Not a zip file');
  const directorySize = tail.readUInt32LE(endIndex + 12);
  const directoryOffset = tail.readUInt32LE(endIndex + 16);
  const directory = await readRange(key, directoryOffset, directoryOffset + directorySize);
  const entries = {};
  let at = 0;
  while (at + 46 <= directory.length && directory.readUInt32LE(at) === 0x02014b50) {
    const nameLength = directory.readUInt16LE(at + 28);
    const extraLength = directory.readUInt16LE(at + 30);
    const commentLength = directory.readUInt16LE(at + 32);
    const name = directory.toString('utf8', at + 46, at + 46 + nameLength);
    entries[name] = {
      method:         directory.readUInt16LE(at + 10),
      compressedSize: directory.readUInt32LE(at + 20),
      localOffset:    directory.readUInt32LE(at + 42)
    };
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
};

const readZipEntry = async (key, entry) => {
  const header = await readRange(key, entry.localOffset, entry.localOffset + 30);
  const dataStart = entry.localOffset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
  const data = await readRange(key, dataStart, dataStart + entry.compressedSize);
  return (entry.method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8');
};

const decodeXml = (text) => text.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").trim();

const epubCluesOf = async (key, length) => {
  const entries = await zipEntriesOf(key, length);
  if (!entries['META-INF/container.xml']) return '';
  const container = await readZipEntry(key, entries['META-INF/container.xml']);
  const opfPath = (container.match(/full-path\s*=\s*["']([^"']+)["']/) || [])[1];
  if (!opfPath || !entries[opfPath]) return '';
  const opf = await readZipEntry(key, entries[opfPath]);
  const valuesOf = (name) => [...opf.matchAll(new RegExp(`<dc:${name}[^>]*>([\\s\\S]*?)</dc:${name}>`, 'gi'))].map((match) => decodeXml(match[1])).filter(Boolean);
  return [['Title', 'title'], ['Author', 'creator'], ['Date', 'date'], ['Publisher', 'publisher']]
    .map(([label, name]) => [label, valuesOf(name)])
    .filter(([, values]) => values.length)
    .map(([label, values]) => `${label}: ${values.join('; ')}`)
    .join('\n');
};

// [claude comment] what a book says about itself - its metadata, and for pdfs the text of the first pages - for naming books whose file name says too little
const bookCluesOf = async (pdf) => {
  const reading = /\.epub$/i.test(pdf.s3Key) ?
    epubCluesOf(pdf.s3Key, pdf.sizeBytes) :
    pdfCluesOf(pdf.s3Key, pdf.sizeBytes);
  let timeout;
  const giveUp = new Promise((resolve, reject) => { timeout = setTimeout(() => reject(new Error('Took too long')), CLUES_TIMEOUT_MS); });
  try {
    const clues = await Promise.race([reading, giveUp]);
    // [claude comment] control characters (pdf text can hold \u0000) can't be stored in Postgres text
    return clues.replace(/[^\P{Cc}\n\t]/gu, '').slice(0, CLUE_CHARS);
  } finally {
    clearTimeout(timeout);
  }
};

export { bookCluesOf };
export default bookCluesOf;
