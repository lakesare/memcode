import express from 'express';
import multer from 'multer';
import multerS3 from 'multer-s3';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';

import knex from '#~/db/knex.js';
import awsS3 from '#~/services/awsS3.js';
import catchAsync from '#~/services/catchAsync.js';
import authenticate from '#~/middlewares/authenticate.js';
import mustOwnPdf from '#~/api/PdfApi/mustOwnPdf.js';
import { articlesFolderIdOf } from '#~/api/PdfApi/index.js';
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

// [claude comment] the columns of the book made from a link - a web page becomes an epub in "Articles"; a link to a pdf or epub file is added like an uploaded book, named from what the book says about itself, and not into "Articles"
const bookOfLink = async (userId, href, html) => {
  const result = await articleToEpub(href, html);
  const format = await bookNameFormatOf(userId);
  if (result.book) {
    const s3Key = `pdfs/${userId}/${Date.now()}.${result.book.format}`;
    await awsS3.send(new PutObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: s3Key, Body: result.book.bytes, ContentType: CONTENT_TYPES[result.book.format], ACL: 'private' }));
    const sizeBytes = result.book.bytes.length;
    const clues = await bookCluesOf({ s3Key, sizeBytes }).catch(() => '');
    const named = await nameBook({ title: result.title, clues }, format).catch((error) => { console.error('Naming a linked book:', error.message); return null; });
    return { title: (named || result.title).slice(0, 300), s3Key, sizeBytes, sourceUrl: result.url, clues, namedFormat: named ? format : null, folderId: null };
  } else {
    const { epub, title, url, clues } = result;
    // [claude comment] a web page is named only from what the page says - a web search for the page's title finds other works with similar titles
    const named = await nameBook({ title, clues }, format, false).catch((error) => { console.error('Naming a link:', error.message); return null; });
    const s3Key = `pdfs/${userId}/${Date.now()}.epub`;
    await awsS3.send(new PutObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: s3Key, Body: epub, ContentType: 'application/epub+zip', ACL: 'private' }));
    return { title: (named || title).slice(0, 300), s3Key, sizeBytes: epub.length, sourceUrl: url, clues, namedFormat: named ? format : null, folderId: await articlesFolderIdOf(userId) };
  }
};

const linkErrorOf = (error) => {
  if (error.ifForUser) {
    return error.message;
  } else if (error.name === 'TimeoutError' || error.name === 'AbortError') {
    return 'The page took too long to answer';
  } else {
    console.error('Adding a link:', error);
    return "Couldn't read this page";
  }
};

// [claude comment] body: { url, html?, title?, ifRightAway? } - html is the page as the browser extension (browser-extension/) saw it; with ifRightAway the book's row is made and sent back as the first line at once, so its /books/:id can be opened while the server is still making the book, and the second line is the finished book, { error } (the row is deleted then) or { removed: true } (the row was deleted meanwhile)
router.post('/from-link', authenticate, express.json(), catchAsync(async (request, response) => {
  const userId = request.currentUser.id;
  const href = String(request.body['url'] || '');
  const html = typeof request.body['html'] === 'string' && request.body['html'] ? request.body['html'] : null;
  if (request.body['ifRightAway'] === true) {
    const title = String(request.body['title'] || '').trim();
    const placeholder = (await knex('pdf')
      .insert({ userId, title: (title ? title : href).slice(0, 300), sourceUrl: href, folderId: await articlesFolderIdOf(userId) })
      .returning('*')
    )[0];
    response.status(200).type('application/x-ndjson');
    response.write(`${JSON.stringify(placeholder)}\n`);
    try {
      const book = await bookOfLink(userId, href, html);
      const pdf = (await knex('pdf').where({ id: placeholder.id }).update(book).returning('*'))[0];
      if (!pdf) await awsS3.send(new DeleteObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: book.s3Key }));
      response.end(`${JSON.stringify(pdf ? pdf : { removed: true })}\n`);
    } catch (error) {
      await knex('pdf').where({ id: placeholder.id }).del();
      response.end(`${JSON.stringify({ error: linkErrorOf(error) })}\n`);
    }
  } else {
    try {
      const book = await bookOfLink(userId, href, html);
      const pdf = (await knex('pdf').insert({ userId, ...book }).returning('*'))[0];
      response.status(200).json(pdf);
    } catch (error) {
      response.status(400).json(linkErrorOf(error));
    }
  }
}));

router.get('/:id/file', authenticate, catchAsync(async (request, response) => {
  const pdf = await mustOwnPdf(request.params.id, request.currentUser);
  if (!pdf.s3Key) {
    response.status(409).json('This page is still being saved');
  } else {
    const object = await awsS3.send(new GetObjectCommand({ Bucket: process.env['AWS_BUCKET_NAME'], Key: pdf.s3Key }));
    response.set({
      'Content-Type': CONTENT_TYPES[formatOf(pdf.s3Key)],
      'Content-Length': object.ContentLength,
      'Cache-Control': 'private, max-age=31536000, immutable'
    });
    object.Body.pipe(response);
  }
}));

export default router;
