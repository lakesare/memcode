import express from 'express';
import multer from 'multer';
import multerS3 from 'multer-s3';
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';

import knex from '#~/db/knex.js';
import awsS3 from '#~/services/awsS3.js';
import catchAsync from '#~/services/catchAsync.js';
import authenticate from '#~/middlewares/authenticate.js';
import mustOwnPdf from '#~/api/PdfApi/mustOwnPdf.js';
import articleToEpub from '#~/services/articleToEpub.js';
import { nameBook, bookNameFormatOf } from '#~/services/nameBooks.js';
import bookCluesOf from '#~/services/bookClues.js';

const router = express.Router();

const CONTENT_TYPES = { pdf: 'application/pdf', epub: 'application/epub+zip' };

const formatOf = (fileName) => (/\.epub$/i.test(fileName) ? 'epub' : 'pdf');

// [claude comment] private, unlike flashcard images - books are only ever served back through GET /api/pdfs/:id/file below
const uploadPdfToAwsS3 = multer({
  limits: { fileSize: 300 * 1024 * 1024 },
  fileFilter: (request, file, cb) => cb(null, ['application/pdf', 'application/epub+zip'].includes(file.mimetype) || /\.(pdf|epub)$/i.test(file.originalname)),
  storage: multerS3({
    s3: awsS3,
    bucket: process.env['AWS_BUCKET_NAME'],
    acl: 'private',
    contentType: (request, file, cb) => cb(null, CONTENT_TYPES[formatOf(file.originalname)]),
    key: (request, file, cb) => cb(null, `pdfs/${request.currentUser.id}/${Date.now()}.${formatOf(file.originalname)}`)
  })
});

router.post('/upload', authenticate, uploadPdfToAwsS3.single('file'), catchAsync(async (request, response) => {
  if (!request.file) {
    response.status(400).json('Please choose a PDF or EPUB file');
  } else {
    const fileTitle = request.body['title'] ? request.body['title'] : Buffer.from(request.file.originalname, 'latin1').toString('utf8').replace(/\.(pdf|epub)$/i, '');
    const head = await awsS3.send(new HeadObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: request.file.key }));
    // [claude comment] named right away in the user's "Book name format", from what the book says about itself - the file name stays when that fails
    const clues = await bookCluesOf({ s3Key: request.file.key, sizeBytes: head.ContentLength }).catch(() => '');
    const format = await bookNameFormatOf(request.currentUser.id);
    const named = await nameBook({ title: fileTitle, clues }, format).catch((error) => { console.error('Naming an upload:', error.message); return null; });
    const pdf = (await knex('pdf')
      .insert({ userId: request.currentUser.id, title: (named || fileTitle).slice(0, 300), s3Key: request.file.key, sizeBytes: head.ContentLength, clues, namedFormat: named ? format : null })
      .returning('*')
    )[0];
    response.status(200).json(pdf);
  }
}));

// [claude comment] body: { url }, the article on that page becomes an epub book in the library
const ARTICLES_FOLDER_NAME = 'Articles';

// [claude comment] web pages (added by link, from the browser extension or shared from another app) all go into the user's "Articles" folder, made the first time
const articlesFolderIdOf = async (userId) => {
  const existing = await knex('pdfFolder').where({ userId }).whereNull('parentId').whereRaw('lower(name) = ?', [ARTICLES_FOLDER_NAME.toLowerCase()]).orderBy('id').first();
  if (existing) {
    return existing.id;
  } else {
    const last = await knex('pdfFolder').where({ userId }).whereNull('parentId').max('position as maxPosition').first();
    const position = last && last.maxPosition !== null ? last.maxPosition + 1 : 0;
    return (await knex('pdfFolder').insert({ userId, name: ARTICLES_FOLDER_NAME, position }).returning('*'))[0].id;
  }
};

// [claude comment] body: { url, html? } - html is the page as the browser extension (browser-extension/) saw it
router.post('/from-link', authenticate, express.json(), catchAsync(async (request, response) => {
  try {
    const html = typeof request.body['html'] === 'string' && request.body['html'] ? request.body['html'] : null;
    const result = await articleToEpub(String(request.body['url'] || ''), html);
    // [claude comment] named right away in the user's "Book name format"
    const format = await bookNameFormatOf(request.currentUser.id);
    // [claude comment] a link to a pdf or epub file is added like an uploaded book - named from what the book says about itself, and not into "Articles"
    if (result.book) {
      const s3Key = `pdfs/${request.currentUser.id}/${Date.now()}.${result.book.format}`;
      await awsS3.send(new PutObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: s3Key, Body: result.book.bytes, ContentType: CONTENT_TYPES[result.book.format], ACL: 'private' }));
      const sizeBytes = result.book.bytes.length;
      const bookClues = await bookCluesOf({ s3Key, sizeBytes }).catch(() => '');
      const bookNamed = await nameBook({ title: result.title, clues: bookClues }, format).catch((error) => { console.error('Naming a linked book:', error.message); return null; });
      const book = (await knex('pdf')
        .insert({ userId: request.currentUser.id, title: (bookNamed || result.title).slice(0, 300), s3Key, sizeBytes, sourceUrl: result.url, clues: bookClues, namedFormat: bookNamed ? format : null })
        .returning('*')
      )[0];
      return response.status(200).json(book);
    }
    const { epub, title: pageTitle, url, clues } = result;
    const named = await nameBook({ title: pageTitle, clues }, format).catch((error) => { console.error('Naming a link:', error.message); return null; });
    const title = named || pageTitle;
    const s3Key = `pdfs/${request.currentUser.id}/${Date.now()}.epub`;
    await awsS3.send(new PutObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: s3Key, Body: epub, ContentType: 'application/epub+zip', ACL: 'private' }));
    const pdf = (await knex('pdf')
      .insert({ userId: request.currentUser.id, title: title.slice(0, 300), s3Key, sizeBytes: epub.length, sourceUrl: url, clues, namedFormat: named ? format : null, folderId: await articlesFolderIdOf(request.currentUser.id) })
      .returning('*')
    )[0];
    response.status(200).json(pdf);
  } catch (error) {
    if (error.ifForUser) {
      response.status(400).json(error.message);
    } else if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      response.status(400).json('The page took too long to answer');
    } else {
      console.error('Adding a link:', error);
      response.status(400).json("Couldn't read this page");
    }
  }
}));

router.get('/:id/file', authenticate, catchAsync(async (request, response) => {
  const pdf = await mustOwnPdf(request.params.id, request.currentUser);
  const object = await awsS3.send(new GetObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: pdf.s3Key }));
  response.set({
    'Content-Type': CONTENT_TYPES[formatOf(pdf.s3Key)],
    'Content-Length': object.ContentLength,
    'Cache-Control': 'private, max-age=31536000, immutable'
  });
  object.Body.pipe(response);
}));

export default router;
