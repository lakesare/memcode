import knex from '#~/db/knex.js';
import { mustBeAdmin } from '#~/services/auth.js';

// [claude comment] an article is a web page added by link (PdfFileApi's /from-link), which the server turns into an epub - a link straight to a pdf or epub file is a book; there's no column saying which, so: added by link, an epub, from a url that isn't an .epub file
const ifArticleSql = (p) => `(${p}.source_url IS NOT NULL AND ${p}.s3_key ILIKE '%.epub' AND ${p}.source_url !~* '\\.epub([?#]|$)')`;

// [claude comment] the books, articles, bookmarks, highlights and flashcards-from-books of every user but user 1 - per user, and the latest of them one by one
const getReaderActivity = async (request, response) => {
  await mustBeAdmin(request.currentUser);

  const users = (await knex.raw(`
    SELECT
      "user".id, "user".username, "user".avatar_url,
      count(DISTINCT pdf.id) FILTER (WHERE NOT ${ifArticleSql('pdf')})::int AS n_of_books,
      count(DISTINCT pdf.id) FILTER (WHERE ${ifArticleSql('pdf')})::int AS n_of_articles,
      (SELECT count(*) FROM pdf_bookmark b JOIN pdf p ON p.id = b.pdf_id WHERE p.user_id = "user".id)::int AS n_of_bookmarks,
      (SELECT count(*) FROM pdf_highlight h JOIN pdf p ON p.id = h.pdf_id WHERE p.user_id = "user".id)::int AS n_of_highlights,
      (SELECT count(*) FROM pdf_flashcard f JOIN pdf p ON p.id = f.pdf_id WHERE p.user_id = "user".id)::int AS n_of_flashcards,
      max(GREATEST(pdf.created_at, pdf.last_opened_at)) AS last_opened_at
    FROM pdf
    JOIN "user" ON "user".id = pdf.user_id
    WHERE pdf.user_id <> 1
    GROUP BY "user".id
    ORDER BY last_opened_at DESC
  `)).rows;

  const events = (await knex.raw(`
    SELECT * FROM (
      SELECT CASE WHEN ${ifArticleSql('pdf')} THEN 'article' ELSE 'book' END AS kind, pdf.created_at, pdf.user_id, pdf.title, pdf.source_url, ${ifArticleSql('pdf')} AS if_article FROM pdf WHERE pdf.user_id <> 1
      UNION ALL
      SELECT 'bookmark', b.created_at, p.user_id, p.title, p.source_url, ${ifArticleSql('p')} FROM pdf_bookmark b JOIN pdf p ON p.id = b.pdf_id WHERE p.user_id <> 1
      UNION ALL
      SELECT 'highlight', h.created_at, p.user_id, p.title, p.source_url, ${ifArticleSql('p')} FROM pdf_highlight h JOIN pdf p ON p.id = h.pdf_id WHERE p.user_id <> 1
      UNION ALL
      SELECT 'flashcard', f.created_at, p.user_id, p.title, p.source_url, ${ifArticleSql('p')} FROM pdf_flashcard f JOIN pdf p ON p.id = f.pdf_id WHERE p.user_id <> 1
    ) events
    ORDER BY created_at DESC
    LIMIT 300
  `)).rows;

  // [claude comment] every folder of everyone but user 1 - on the user page (courses) and on /books - with what's in it; "Books" and "Articles" are made by memcode itself (the first flashcard from a book, the first article)
  const folders = (await knex.raw(`
    SELECT 'courses' AS kind, f.id, f.user_id, f.name, f.parent_id, f.created_at,
      count(c.id)::int AS n_of_items,
      coalesce(array_agg(c.title ORDER BY c.title) FILTER (WHERE c.id IS NOT NULL), '{}') AS item_titles,
      (lower(trim(f.name)) = 'books' AND f.parent_id IS NULL) AS if_made_by_memcode
    FROM course_folder f
    LEFT JOIN course_placement cp ON cp.folder_id = f.id AND cp.user_id = f.user_id
    LEFT JOIN course c ON c.id = cp.course_id
    WHERE f.user_id <> 1
    GROUP BY f.id
    UNION ALL
    SELECT 'books', f.id, f.user_id, f.name, f.parent_id, f.created_at,
      count(p.id)::int,
      coalesce(array_agg(p.title ORDER BY p.title) FILTER (WHERE p.id IS NOT NULL), '{}'),
      (lower(trim(f.name)) = 'articles' AND f.parent_id IS NULL)
    FROM pdf_folder f
    LEFT JOIN pdf p ON p.folder_id = f.id
    WHERE f.user_id <> 1
    GROUP BY f.id
    ORDER BY created_at DESC
  `)).rows;

  // [claude comment] the folders' owners who have no books are missing from users above
  const folderOwners = await knex('user').whereIn('id', [...new Set(folders.map((f) => f.user_id))]).select('id', 'username', 'avatarUrl');

  response.success({
    folders: folders.map((f) => ({
      kind: f.kind, id: f.id, userId: f.user_id, name: f.name, parentId: f.parent_id, createdAt: f.created_at,
      nOfItems: f.n_of_items, itemTitles: f.item_titles, ifMadeByMemcode: f.if_made_by_memcode
    })),
    folderOwners,
    users: users.map((u) => ({
      id: u.id, username: u.username, avatarUrl: u.avatar_url,
      nOfBooks: u.n_of_books, nOfArticles: u.n_of_articles, nOfBookmarks: u.n_of_bookmarks, nOfHighlights: u.n_of_highlights, nOfFlashcards: u.n_of_flashcards,
      lastOpenedAt: u.last_opened_at
    })),
    events: events.map((e) => ({ kind: e.kind, createdAt: e.created_at, userId: e.user_id, title: e.title, sourceUrl: e.source_url, ifArticle: e.if_article }))
  });
};

export default getReaderActivity;
