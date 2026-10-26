import JSZip from 'jszip';
import { decompress } from 'fzstd';
import initSqlJs from 'sql.js';

// [claude comment] the first bytes of zstd-compressed data - newer Anki versions (2.1.50+) compress the collection, the media list and every media file this way
const ifZstd = (bytes) =>
  bytes.length >= 4 && bytes[0] === 0x28 && bytes[1] === 0xb5 && bytes[2] === 0x2f && bytes[3] === 0xfd;

const unzstd = (bytes) => (ifZstd(bytes) ? decompress(bytes) : bytes);

// [claude comment] the protobuf fields of one message, as [{ fieldNumber, value }] - value is a number for varints and a Uint8Array for length-delimited fields
const readProtobufFields = (bytes) => {
  const fields = [];
  let index = 0;
  const readVarint = () => {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      byte = bytes[index];
      index += 1;
      result += (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    return result;
  };
  while (index < bytes.length) {
    const tag = readVarint();
    const fieldNumber = Math.floor(tag / 8);
    const wireType = tag % 8;
    if (wireType === 0) {
      fields.push({ fieldNumber, value: readVarint() });
    } else if (wireType === 2) {
      const length = readVarint();
      fields.push({ fieldNumber, value: bytes.subarray(index, index + length) });
      index += length;
    } else if (wireType === 5) {
      index += 4;
    } else if (wireType === 1) {
      index += 8;
    } else {
      throw new Error(`Unexpected protobuf wire type ${wireType}`);
    }
  }
  return fields;
};

// [claude comment] { [zip file name]: media file name } - older Anki writes JSON like {"0": "cat.jpg"}; newer Anki writes protobuf MediaEntries { repeated MediaEntry entries = 1 }, MediaEntry { string name = 1; ...; optional uint32 legacy_zip_filename = 255 }, where the entry at index i is the zip file "i"
const readMediaNames = (bytes) => {
  const text = new TextDecoder().decode(bytes);
  if (text.trim().startsWith('{')) {
    return JSON.parse(text);
  } else {
    const names = {};
    readProtobufFields(bytes)
      .filter((field) => field.fieldNumber === 1)
      .forEach((entry, index) => {
        const entryFields = readProtobufFields(entry.value);
        const nameField = entryFields.find((field) => field.fieldNumber === 1);
        const zipNameField = entryFields.find((field) => field.fieldNumber === 255);
        if (nameField) names[zipNameField ? zipNameField.value : index] = new TextDecoder().decode(nameField.value);
      });
    return names;
  }
};

const mimeTypes = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };
const mimeTypeOf = (fileName) => {
  const extension = fileName.split('.').pop().toLowerCase();
  return mimeTypes[extension] ? mimeTypes[extension] : 'application/octet-stream';
};

const rowsOf = (db, sql) => {
  const result = db.exec(sql)[0];
  return result ? result.values : [];
};

// [claude comment] { [deck id]: ['Spanish', 'Verbs'] } - newer collections have a decks table (names separated by \x1f), older ones keep the decks as JSON in col.decks (names separated by ::)
const readDeckPaths = (db) => {
  try {
    return Object.fromEntries(rowsOf(db, 'SELECT id, name FROM decks').map(([id, name]) => [id, name.split('\x1f')]));
  } catch {
    const decks = JSON.parse(rowsOf(db, 'SELECT decks FROM col')[0][0]);
    return Object.fromEntries(Object.values(decks).map((deck) => [deck.id, deck.name.split('::')]));
  }
};

// [claude comment] the deck all the notes are in (the shared parent of their decks), e.g. "Spanish" for notes in "Spanish::Verbs" and "Spanish::Nouns" - null when there's none, or it's Anki's "Default"
const commonDeckName = (paths) => {
  if (paths.length === 0) return null;
  const common = paths.reduce((prefix, path) => {
    let length = 0;
    while (length < prefix.length && length < path.length && prefix[length] === path[length]) length += 1;
    return prefix.slice(0, length);
  });
  const name = common.join(' - ');
  return name && name !== 'Default' ? name : null;
};

let sqlPromise = null;
const loadSql = () => {
  if (!sqlPromise) sqlPromise = initSqlJs({ locateFile: (file) => `/${file}` });
  return sqlPromise;
};

// [claude comment] reads an Anki deck package (.apkg, or a whole collection .colpkg) - resolves to { deckName, notes: [{ fields: [html, ...] }], mediaNames: Set, readMedia(name) => Blob or null }
const readApkg = async (file) => {
  const zip = await JSZip.loadAsync(file);
  // [claude comment] newer packages also contain a collection.anki2 with a single "please update Anki" note, so the newest format wins
  const collectionFile = ['collection.anki21b', 'collection.anki21', 'collection.anki2']
    .map((name) => zip.file(name))
    .find(Boolean);
  if (!collectionFile) throw new Error("This file doesn't contain an Anki collection.");

  const SQL = await loadSql();
  const db = new SQL.Database(unzstd(await collectionFile.async('uint8array')));
  try {
    const deckIdByNoteId = new Map(rowsOf(db, 'SELECT nid, did FROM cards ORDER BY ord').reverse());
    const deckPaths = readDeckPaths(db);
    const notes = rowsOf(db, 'SELECT id, flds FROM notes ORDER BY id').map(([id, flds]) => ({
      fields: flds.split('\x1f'),
      deckPath: deckPaths[deckIdByNoteId.get(id)]
    }));

    const mediaFile = zip.file('media');
    const zipNameByMediaName = Object.fromEntries(
      Object.entries(mediaFile ? readMediaNames(unzstd(await mediaFile.async('uint8array'))) : {})
        .map(([zipName, mediaName]) => [mediaName, String(zipName)])
    );

    return {
      deckName:   commonDeckName(notes.map((note) => note.deckPath).filter(Boolean)),
      notes:      notes.map((note) => ({ fields: note.fields })),
      mediaNames: new Set(Object.keys(zipNameByMediaName)),
      readMedia:  async (mediaName) => {
        const mediaZipFile = zipNameByMediaName[mediaName] !== undefined ? zip.file(zipNameByMediaName[mediaName]) : null;
        return mediaZipFile ? new Blob([unzstd(await mediaZipFile.async('uint8array'))], { type: mimeTypeOf(mediaName) }) : null;
      }
    };
  } finally {
    db.close();
  }
};

export default readApkg;
