-- [claude comment] Migration 37: whether the visitor scrolled, moved a mouse, touched or typed on the page - null on page views from before this was recorded
ALTER TABLE page_view ADD COLUMN if_interacted BOOLEAN;
