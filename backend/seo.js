import knex from '#~/db/knex.js';
import router from '#~/router.js';
import nocache from '#~/middlewares/nocache.js';
import { htmlFor } from '#~/html.js';
import publicFolders from '#~/services/publicFolders.js';

const siteUrl = 'https://www.memcode.com';

const escapeHtml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const htmlToText = (html) =>
  String(html || '')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/pre)[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

const shorten = (text, length) =>
  text.length > length ? `${text.slice(0, length - 1).trim()}…` : text;

const sidesOf = (problem) =>
  problem.type === 'inlinedAnswers' ?
    [htmlToText(problem.content.content), htmlToText(problem.content.explanation)] :
    [htmlToText(problem.content.content), htmlToText(problem.content.answer)];

// [claude comment] only these pages are for search engines; the rest (learning, reviewing, the reader, admin, private or missing courses, unknown urls) get noindex
const indexedPaths = [/^\/$/, /^\/courses$/, /^\/home$/, /^\/contact$/, /^\/privacy$/, /^\/articles\/(comparison|welcome)$/, /^\/users\/\d+$/];

// [claude comment] "/" shows the welcome article to visitors who aren't signed in; on /courses only the category makes a different page, not the page number, sorting or search
const canonicalUrlOf = (path, query) => {
  if (path === '/articles/welcome') return `${siteUrl}/`;
  if (path === '/courses' && /^\d+$/.test(String(query.categoryId))) return `${siteUrl}/courses?categoryId=${query.categoryId}`;
  return `${siteUrl}${path}`;
};

const genericPageHtml = (request) =>
  htmlFor({
    headTags: indexedPaths.some((pattern) => pattern.test(request.path)) ?
      `<link rel="canonical" href="${canonicalUrlOf(request.path, request.query)}"/>` :
      '<meta name="robots" content="noindex"/>'
  });

router.use((request, response, next) => {
  if (request.method === 'GET' && request.path.length > 1 && request.path.endsWith('/') && !request.path.startsWith('/api/')) {
    response.redirect(301, request.path.replace(/\/+$/, '') + request.url.slice(request.path.length));
  } else {
    next();
  }
});

// [claude comment] test drives were /courses/:id/review/simulated(/failed), embedded ones are presentations now
router.get(/^\/courses\/(\d+)\/review\/simulated(\/failed)?$/, (request, response) => {
  const [courseId, failed] = [request.params[0], request.params[1]];
  const query = request.url.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';
  if (request.query.embed && !failed) {
    response.redirect(301, `/courses/${courseId}/presentation${query}`);
  } else {
    response.redirect(301, `/courses/${courseId}/test-drive${failed ? '/failed' : ''}${query}`);
  }
});

router.get('/robots.txt', (request, response) => {
  response.type('text/plain').send([
    'User-agent: *',
    'Disallow: /api/',
    'Disallow: /admin',
    `Sitemap: ${siteUrl}/sitemap.xml`,
    ''
  ].join('\n'));
});

router.get('/sitemap.xml', async (request, response, next) => {
  try {
    const courses = (await knex.raw(`
      SELECT course.id, greatest(course.created_at, max(problem.created_at)) AS last_modified_at
      FROM course
      JOIN problem ON problem.course_id = course.id
      WHERE course.if_public
        AND NOT EXISTS (SELECT 1 FROM course original WHERE original.id = course.duplicated_from_course_id AND original.if_public)
      GROUP BY course.id
      ORDER BY course.id
    `)).rows;
    const visibleFolders = await publicFolders.allVisibleFolders();
    const urls = [
      ...['/', '/courses', '/home', '/articles/comparison', '/contact', '/privacy'].map((path) => ({ loc: `${siteUrl}${path}` })),
      ...visibleFolders.map((folder) => ({ loc: `${siteUrl}${publicFolders.urlOfFolder(folder)}` })),
      ...courses.map((course) => ({ loc: `${siteUrl}/courses/${course.id}`, lastmod: new Date(course.last_modified_at).toISOString().slice(0, 10) }))
    ];
    response.type('application/xml').send([
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map((url) => `<url><loc>${url.loc}</loc>${url.lastmod ? `<lastmod>${url.lastmod}</lastmod>` : ''}</url>`),
      '</urlset>',
      ''
    ].join('\n'));
  } catch (error) {
    next(error);
  }
});

router.get('/courses/:id', nocache(), async (request, response, next) => {
  try {
    const courseId = Number(request.params.id);
    const course = Number.isInteger(courseId) && courseId > 0 ?
      await knex('course')
        .where({ 'course.id': courseId, 'course.ifPublic': true })
        .leftJoin('courseCategory', 'courseCategory.id', 'course.courseCategoryId')
        .leftJoin('user', 'user.id', 'course.userId')
        .leftJoin('course as original', function () {
          this.on('original.id', '=', 'course.duplicatedFromCourseId').andOnVal('original.ifPublic', '=', true);
        })
        .first('course.id', 'course.title', 'course.description', 'courseCategory.name as categoryName', 'user.username as authorName', 'original.id as originalId') :
      null;
    if (!course) return next();

    const problems = await knex('problem').where({ courseId: course.id }).orderBy('position').select('type', 'content');
    const folders = await publicFolders.foldersOfCourse(course.id);
    const description = htmlToText(course.description);
    const metaDescription = shorten(
      `${problems.length} flashcards${course.categoryName ? ` on ${course.categoryName}` : ''}${description ? ` - ${description}` : ''}. Learn them with spaced repetition on Memcode.`,
      300
    );
    const title = `${course.title} - flashcards | Memcode`;
    const url = `${siteUrl}/courses/${course.id}`;
    // [claude comment] a duplicated course points search engines to its original, while that one is public
    const canonicalUrl = course.originalId ? `${siteUrl}/courses/${course.originalId}` : url;

    const headTags = [
      `<link rel="canonical" href="${canonicalUrl}"/>`,
      `<meta property="og:type" content="website"/>`,
      `<meta property="og:site_name" content="Memcode"/>`,
      `<meta property="og:url" content="${url}"/>`,
      `<meta property="og:title" content="${escapeHtml(course.title)}"/>`,
      `<meta property="og:description" content="${escapeHtml(metaDescription)}"/>`,
      `<meta name="twitter:card" content="summary"/>`
    ].join('\n    ');

    const rootHtml = `
      <main class="prerendered-course" style="max-width: 900px; margin: 0 auto; padding: 40px 20px; color: #ddd; font-family: sans-serif; line-height: 1.5;">
        <h1>${escapeHtml(course.title)}</h1>
        ${description ? `<p>${escapeHtml(description)}</p>` : ''}
        <p>${problems.length} flashcards${course.categoryName ? ` · ${escapeHtml(course.categoryName)}` : ''}${course.authorName ? ` · by ${escapeHtml(course.authorName)}` : ''}</p>
        ${folders.map((card) => `<p>Part of <a href="${publicFolders.urlOfFolder({ id: card.folder.id, userId: card.author.id })}">${escapeHtml(folderTitleOf(card.folder.name, card.path))}</a> · ${card.nOfCourses} courses</p>`).join('\n        ')}
        <ol>
          ${problems.slice(0, 100).map((problem) => {
            const [front, back] = sidesOf(problem);
            return `<li><p>${escapeHtml(shorten(front, 500))}</p>${back ? `<p>${escapeHtml(shorten(back, 500))}</p>` : ''}</li>`;
          }).join('\n          ')}
        </ol>
      </main>`;

    response.send(htmlFor({ title: escapeHtml(title), description: escapeHtml(metaDescription), headTags, rootHtml }));
  } catch (error) {
    next(error);
  }
});

const folderTitleOf = (name, path) => [...path.map((f) => f.name), name].join(' › ');

// [claude comment] the first links to public folders were /folders/:id
router.get('/folders/:id', async (request, response, next) => {
  try {
    const visible = await publicFolders.visibleFolderOf(Number(request.params.id));
    if (visible) {
      response.redirect(301, publicFolders.urlOfFolder(visible.folder));
    } else {
      next();
    }
  } catch (error) {
    next(error);
  }
});

router.get('/users/:userId/folders/:id', nocache(), async (request, response, next) => {
  try {
    const visible = await publicFolders.visibleFolderOf(Number(request.params.id));
    if (!visible) return next();
    const { folder, path } = visible;
    if (folder.userId !== Number(request.params.userId)) return response.redirect(301, publicFolders.urlOfFolder(folder));
    const { folders, courses } = await publicFolders.contentsOf(folder);
    if (courses.length === 0) return next();
    const author = await knex('user').where({ id: folder.userId }).first('username');
    const nOfProblems = courses.reduce((sum, dto) => sum + dto.amountOfProblems, 0);
    const fullName = folderTitleOf(folder.name, path);
    const metaDescription = shorten(
      `${courses.length} flashcard courses, ${nOfProblems} flashcards${author ? ` by ${author.username}` : ''}: ${(folders.length ? folders.map((f) => f.name) : courses.map((dto) => dto.course.title)).slice(0, 8).join('; ')}. Learn them with spaced repetition on Memcode.`,
      300
    );
    const url = `${siteUrl}${publicFolders.urlOfFolder(folder)}`;
    const headTags = [
      `<link rel="canonical" href="${url}"/>`,
      `<meta property="og:type" content="website"/>`,
      `<meta property="og:site_name" content="Memcode"/>`,
      `<meta property="og:url" content="${url}"/>`,
      `<meta property="og:title" content="${escapeHtml(fullName)}"/>`,
      `<meta property="og:description" content="${escapeHtml(metaDescription)}"/>`,
      `<meta name="twitter:card" content="summary"/>`
    ].join('\n    ');
    const sections = [{ id: folder.id, name: null }, ...folders]
      .map((f) => ({ ...f, courses: courses.filter((dto) => dto.folderId === f.id) }))
      .filter((f) => f.courses.length > 0);
    const rootHtml = `
      <main class="prerendered-course" style="max-width: 900px; margin: 0 auto; padding: 40px 20px; color: #ddd; font-family: sans-serif; line-height: 1.5;">
        ${path.length ? `<p>${path.map((f) => `<a href="${publicFolders.urlOfFolder({ id: f.id, userId: folder.userId })}">${escapeHtml(f.name)}</a>`).join(' › ')}</p>` : ''}
        <h1>${escapeHtml(folder.name)}</h1>
        <p>${courses.length} courses · ${nOfProblems} flashcards${author ? ` · by ${escapeHtml(author.username)}` : ''}</p>
        ${sections.map((f) => `
        ${f.name ? `<h2><a href="${publicFolders.urlOfFolder({ id: f.id, userId: folder.userId })}">${escapeHtml(f.name)}</a></h2>` : ''}
        <ul>
          ${f.courses.map((dto) => `<li><a href="/courses/${dto.course.id}">${escapeHtml(dto.course.title)}</a> · ${dto.amountOfProblems} flashcards</li>`).join('\n          ')}
        </ul>`).join('')}
      </main>`;
    response.send(htmlFor({ title: escapeHtml(`${fullName} - flashcards | Memcode`), description: escapeHtml(metaDescription), headTags, rootHtml }));
  } catch (error) {
    next(error);
  }
});

export { genericPageHtml };
