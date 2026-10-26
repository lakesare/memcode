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

  response.success({
    users: users.map((u) => ({
      id: u.id, username: u.username, avatarUrl: u.avatar_url,
      nOfBooks: u.n_of_books, nOfArticles: u.n_of_articles, nOfBookmarks: u.n_of_bookmarks, nOfHighlights: u.n_of_highlights, nOfFlashcards: u.n_of_flashcards,
      lastOpenedAt: u.last_opened_at
    })),
    events: events.map((e) => ({ kind: e.kind, createdAt: e.created_at, userId: e.user_id, title: e.title, sourceUrl: e.source_url, ifArticle: e.if_article }))
  });
};

export default getReaderActivity;
