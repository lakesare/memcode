-- [claude comment] Migration 29: the memcode course that "Add as flashcard" puts a book's flashcards into, made on the first one
ALTER TABLE pdf ADD COLUMN course_id INTEGER REFERENCES course (id) ON DELETE SET NULL;
-- [claude comment] where in a book each card added with "Add as flashcard" came from, for "All flashcards" - page and y (a fraction of the page's height), and for epubs anchor ({ c, o } in the book's text)
CREATE TABLE pdf_flashcard (
  id SERIAL PRIMARY KEY,
  pdf_id INTEGER NOT NULL REFERENCES pdf (id) ON DELETE CASCADE,
  problem_id INTEGER NOT NULL REFERENCES problem (id) ON DELETE CASCADE,
  marked TEXT NOT NULL,
  page INTEGER NOT NULL,
  y REAL NOT NULL,
  anchor JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX pdf_flashcard_pdf_id ON pdf_flashcard (pdf_id);
