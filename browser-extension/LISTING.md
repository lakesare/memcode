# Publishing memread on addons.mozilla.org

Everything below is what the AMO submission form asks for, ready to paste. The zip is made with `make extension-zip` (root of the repo, gives `memread.zip`), and `make extension-lint` runs the same linter AMO runs on upload.

## Before the first upload

1. **A test account for the reviewers.** AMO reviewers must be able to try every feature, and memread needs a login. Sign up on memcode.com with an email (the "With email" button on /please-sign-in), e.g. username `amo-reviewer`, and put the username and password in the reviewer notes below. Don't use a real account.
2. **Screenshots**, PNG, 1280×800 or so, at least 3:
   - the popup right after a save ("Saved to memread", with "Open in memread" and "Remove")
   - a saved article open in the reader, with a mark and the "Add as flashcard" menu
   - the library (/books) with a few saved articles
   - the welcome page (open `about:debugging#/runtime/this-firefox`, load the extension temporarily, it opens on install)
3. The listing icon is `icons/icon-128.png` (AMO takes it from the manifest; upload it on the form too if it asks).

## The submission form

**Where to submit:** https://addons.mozilla.org/developers/addon/submit/distribution → "On this site" (not "On your own" - that only signs the file, it isn't listed). Upload `memread.zip`. Firefox and Firefox for Android both ticked.

**Source code:** not needed - the zip is the source, there's no build step or minification. (The form asks; answer "no".)

**Name:** memread

**Add-on URL (slug):** memread

**Summary** (shown in search results, 250 characters max):

> Your read-later pile, finally readable. Save articles in one click, keep your PDFs beside them, and highlight both in one calm reader on every device.

**Description:**

> memread turns the page you're reading into a book in your own library.
>
> **Save in one click.** Click the memread button and the article is saved as your browser shows it - after a login, with its maths and its images. Right-click a link to save the page it points to without opening it. PDFs and EPUBs you have open are saved too.
>
> **Read without the clutter.** Open what you saved in a reader that keeps the text and drops everything else - on your computer, or on your phone or tablet in the browser. It remembers where you stopped.
>
> **Remember it.** Mark a word or a passage and choose "Add as flashcard". memread's flashcards use spaced repetition, so you're asked about a mark just before you'd forget it.
>
> Your library is kept on memcode.com, a free and open-source app (github.com/lakesare/memcode). Log in there with Google, GitHub or an email, and memread is set up - there's nothing else to configure.
>
> memread sends a page to memcode.com only when you save it. Pages you don't save are never read or sent. Privacy policy: https://www.memcode.com/privacy

**Categories:** Firefox: "Feeds, News & Blogging" and "Bookmarks". Android: "Other" (or the closest of those two it offers).

**Tags:** read later, reader, articles, bookmarks, flashcards, spaced repetition, notes

**Support email:** contact@memcode.com

**Support website:** https://github.com/lakesare/memcode/issues

**Homepage:** https://www.memcode.com

**Privacy policy** (the form has its own field, AMO shows it before install): https://www.memcode.com/privacy - and paste the policy's "Browser Extension" section as the text:

> The memread browser extension sends a page to memcode only when you save it - with the memread button, or "Save page to memread" / "Save link to memread" in the right-click menu. It then sends that page's address and its contents as your browser shows them, so memcode can keep the article as a book in your library. Pages you don't save are never read or sent.
>
> To save pages to your account, memread keeps your memcode login on your device (in the extension's own storage). It picks it up when you open memcode while logged in, and doesn't collect anything else.
>
> Full policy: https://www.memcode.com/privacy

**License:** MIT (the repo's LICENSE).

**Data collection:** AMO reads `data_collection_permissions` from the manifest - "Website content" and "Browsing activity", both required. If the form asks again, choose the same two.

**Does the add-on require an account?** Yes.

**Notes to reviewers:**

> memread needs a memcode account to save pages. Test account: username `amo-reviewer`, password `<fill in>` - log in at https://www.memcode.com/please-sign-in with the "With email" button.
>
> To test: install, click "Log in" on the welcome page and log in with the account above, then open any article (e.g. a Wikipedia page) and click the memread toolbar button. The popup shows "Saved to memread"; "Open in memread" opens the saved article in the reader on memcode.com, where it is also listed under https://www.memcode.com/books.
>
> What the extension sends: when the user saves a page, the page's address and its HTML as rendered (captured by capturePage.js in the active tab, via activeTab and scripting.executeScript) go to https://www.memcode.com/api/pdfs/from-link with the user's login token. Nothing is sent otherwise. The login token is read from memcode.com's own localStorage by memcodeLogin.js (a content script on memcode.com only) and kept in storage.local.
>
> The optional "http://localhost/*" permission is for people who run the open-source memcode server on their own computer (memcode is MIT-licensed, github.com/lakesare/memcode); it is only requested from the options page when they choose that, and the content script is only registered on localhost (scripting.registerContentScripts) after they grant it.
>
> The linter's warning about background.service_worker: Firefox uses background.scripts; service_worker is for the Chrome build of the same files.

**Version notes for 1.2.0:**

> Manifest V3. Saved pages keep their own titles. If memread's access to memcode.com is switched off, the popup says so and offers to allow it again.

**Version notes for 1.1.0:**

> First listed release. Save any page or link, read it in the reader on memcode.com, mark passages and make flashcards from them. Works on Firefox for Android.

## After it's live

- The extension's id is `save-to-memcode@memcode.com` (manifest, `browser_specific_settings.gecko.id`). It never shows to users and must stay the same forever - changing it would make AMO treat memread as a different add-on, and nobody would get updates.
- Every upload needs a higher `version` in manifest.json.
- The welcome page's install link and the "Log in" button point to memcode.com; once the listing exists, its URL (https://addons.mozilla.org/firefox/addon/memread/) is where to send people from memcode's /books page.
