// [claude comment] uploads browser-extension/ to addons.mozilla.org as a new listed version (make extension-publish); keys and the reviewers' test login come from env.js, the version and reviewer notes from LISTING.md
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

const here = path.dirname(new URL(import.meta.url).pathname);
await import(path.join(here, '..', 'env.js'));
const missing = ['AMO_JWT_ISSUER', 'AMO_JWT_SECRET', 'AMO_TEST_USERNAME', 'AMO_TEST_PASSWORD'].filter((key) => !process.env[key]);
if (missing.length) {
  console.error(`Add these to env.js first: ${missing.map((key) => `process.env['${key}'] = '...';`).join(' ')}`);
  process.exit(1);
}

const { version } = JSON.parse(fs.readFileSync(path.join(here, 'manifest.json'), 'utf8'));
const listing = fs.readFileSync(path.join(here, 'LISTING.md'), 'utf8');
const quoteAfter = (heading) => {
  const start = listing.indexOf(heading);
  if (start === -1) return null;
  const lines = listing.slice(start + heading.length).split('\n').slice(1);
  const block = lines.slice(lines.findIndex((line) => line.startsWith('>')));
  return block.slice(0, block.findIndex((line) => !line.startsWith('>')) === -1 ? block.length : block.findIndex((line) => !line.startsWith('>')))
    .map((line) => line.replace(/^> ?/, '')).join('\n').trim();
};
const releaseNotes = quoteAfter(`**Version notes for ${version}:**`);
if (!releaseNotes) {
  console.error(`LISTING.md has no "**Version notes for ${version}:**" - add the notes for this version, or raise "version" in manifest.json.`);
  process.exit(1);
}
const approvalNotes = quoteAfter('**Notes to reviewers:**')
  .replace(/username `[^`]*`, password `[^`]*`/, `username ${process.env.AMO_TEST_USERNAME}, password ${process.env.AMO_TEST_PASSWORD}`);

const metadataPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'memread-')), 'amo-metadata.json');
fs.writeFileSync(metadataPath, JSON.stringify({ version: { release_notes: { 'en-US': releaseNotes }, approval_notes: approvalNotes } }));

console.log(`Uploading memread ${version}…`);
execFileSync('npx', [
  '--yes', 'web-ext@10', 'sign',
  '--source-dir', here,
  '--artifacts-dir', path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'memread-')), 'artifacts'),
  '--ignore-files', 'publish.mjs', 'LISTING.md',
  '--channel', 'listed',
  '--amo-metadata', metadataPath,
  '--approval-timeout', '0',
  '--api-key', process.env.AMO_JWT_ISSUER,
  '--api-secret', process.env.AMO_JWT_SECRET
], { stdio: 'inherit' });
