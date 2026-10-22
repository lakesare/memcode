-- [claude comment] Migration 27: what a book says about itself (metadata, first pages), read once when its title is being tidied
ALTER TABLE pdf ADD COLUMN clues TEXT;
