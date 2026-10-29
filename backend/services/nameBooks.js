import OpenAI from 'openai';
import knex from '#~/db/knex.js';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// [claude comment] a word in the new title that neither the old title nor the book's clues have came from the model's memory - "The Idiot" became "The Idiot (Fyodor Dostoevsky)" for Elif Batuman's book - so that book gets a web search instead
const ifAddedFromMemory = (oldTitle, newTitle) => {
  const letters = (text) => text.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const oldLetters = letters(oldTitle);
  return newTitle.split(/[^\p{L}\p{N}]+/u).filter((word) => letters(word).length >= 3).some((word) => !oldLetters.includes(letters(word)));
};

const FORMAT_FIELDS = ['Title', 'Author', 'Year'];

// [claude comment] builds a name from the format's Title / Author / Year, dropping the parts that are unknown along with the brackets and commas around them - e.g. "Title (Author, Year)" without a year becomes "Title (Author)"
const formatName = (format, fields) => {
  let name = format.replace(/\b(Title|Author|Year)\b/g, (field) => `\uE000${fields[field.toLowerCase()] || ''}\uE000`);
  name = name.replace(/\uE000\uE000\s*[,;:-]\s*/g, '').replace(/\s*[,;:-]\s*\uE000\uE000/g, '').replace(/\uE000/g, '');
  return name.replace(/\(\s*\)|\[\s*\]/g, '').replace(/\(\s*,\s*/g, '(').replace(/,\s*\)/g, ')').replace(/\s{2,}/g, ' ').replace(/^[\s,;:-]+|[\s,;:-]+$/g, '').trim();
};

// [claude comment] input: [{ id, title, clues }], answers [{ id, title, ifSure, ifComplete }] in the given format - the model only finds each book's title, author and year, the name is built from them here, so no part of the format can go missing unnoticed; with ifSearching the model may also search the web
const nameBooks = async (input, format, ifSearching) => {
  const fieldsInFormat = FORMAT_FIELDS.filter((field) => new RegExp(`\\b${field}\\b`).test(format));
  const result = await openai.responses.create({
    model: 'gpt-4.1-mini',
    temperature: 0,
    ...(ifSearching ? { tools: [{ type: 'web_search' }] } : {}),
    instructions: [
      'You identify books in a personal library. Each book has a current title (often a file name, e.g. "Author - Title (Year, Publisher) - libgen.li") and sometimes clues: the metadata and the first page of the book, or for web articles the page\'s title, author, site and date.',
      'For every book give its real title (normal capitalisation, no subtitle unless it is needed, no file-name junk like site names, ISBNs, "pdf" or underscores), its author or authors as they are usually written (e.g. "Steven J. Brams and Alan D. Taylor"), and the year it was first published - for an article, the year it was posted.',
      'Leave a field empty ("") when you don\'t know it rather than guessing.',
      'Never use em dashes or en dashes, use a plain hyphen "-" instead.',
      'Set ifSure to true only when the current title or the clues clearly name this exact book - never guess a book from its topic.',
      ...(ifSearching ? ['Search the web with the title and clues to find which book it is, and to find its author and year of first publication when they are not in the clues. Set ifSure to true when the search confirms the book.'] : []),
      ...(fieldsInFormat.length ? [] : [`Also give the book's name written in this format: ${format}`]),
      `Answer only with JSON: { "books": [{ "id": <id>, "title": "<title>", "author": "<author>", "year": "<year>", ${fieldsInFormat.length ? '' : '"formatted": "<name in the format>", '}"ifSure": <boolean> }] }, one entry per book, same ids.`
    ].join('\n'),
    input: JSON.stringify(input)
  });
  const json = (result.output_text || '').replace(/^[^{]*/, '').replace(/[^}]*$/, '');
  const answer = JSON.parse(json || '{}');
  return (answer.books || [])
    .filter((b) => input.some((book) => book.id === b.id))
    .map((b) => {
      const book = input.find((one) => one.id === b.id);
      const clean = (value) => String(value === undefined || value === null ? '' : value).replace(/[–—]/g, '-').trim().slice(0, 200);
      const fields = { title: clean(b.title), author: clean(b.author), year: (clean(b.year).match(/\b(1[4-9]\d\d|20\d\d)\b/) || [''])[0] };
      const name = (fieldsInFormat.length ? formatName(format, fields) : clean(b.formatted)).slice(0, 300);
      if (!fields.title || !name) return { id: b.id, title: book.title, ifSure: false, ifComplete: false };
      return {
        id:         b.id,
        title:      name,
        ifSure:     b.ifSure !== false && (ifSearching || !ifAddedFromMemory(`${book.title} ${book.clues || ''}`, name)),
        ifComplete: fieldsInFormat.every((field) => fields[field.toLowerCase()])
      };
    });
};

// [claude comment] one book, named the way "Rename books" does it: from its title and clues, then (with ifSearching) with a web search if that leaves it unsure or missing a part of the format; null when even that doesn't tell
const nameBook = async ({ title, clues }, format, ifSearching = true) => {
  const [first] = await nameBooks([{ id: 1, title, ...(clues ? { clues } : {}) }], format, false);
  if (first && first.ifSure && first.ifComplete) return first.title;
  const [searched] = ifSearching ? await nameBooks([{ id: 1, title, ...(clues ? { clues } : {}) }], format, true) : [];
  if (searched && searched.ifSure) return searched.title;
  return first && first.ifSure ? first.title : null;
};

const DEFAULT_BOOK_NAME_FORMAT = 'Title (Author)';

// [claude comment] the format a user wants books named in, chosen in "Book name format"
const bookNameFormatOf = async (userId) => {
  const user = await knex('user').where({ id: userId }).select('bookNameFormat').first();
  return user && user.bookNameFormat ? user.bookNameFormat : DEFAULT_BOOK_NAME_FORMAT;
};

export { nameBooks, nameBook, bookNameFormatOf };
export default nameBooks;
