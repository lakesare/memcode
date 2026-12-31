// We should check if it works, can be checked here https://analytics.google.com/analytics/web/?authuser=0#/a109178648w163012947p163935248/admin/property/create
const googleAnalyticsScriptTag = process.env['NODE_ENV'] === 'production' ?
  `
    <!-- Global site tag (gtag.js) - Google Analytics -->
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-S07F4K3Z57"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());

      gtag('config', 'G-S07F4K3Z57');
    </script>
  ` :
  '';

const previews = {
  '/': {
    title:       'Meresei, a calendar for non-24 sleep',
    description: 'See when you will be awake and asleep over the next weeks, and find out how long your day really is.'
  },
  '/cure': {
    title:       'How to live with non-24',
    description: 'What worked for me: how to determine your circadian rhythm, even if you think it\'s chaotic, and how to follow it.'
  },
  '/about': {
    title:       'About Meresei',
    description: 'Who makes Meresei, a calendar for non-24 sleep, and why.'
  },
  '/tracking': {
    title:       'Find out how long your day is',
    description: 'Write down when you woke up, and after a few days see the analysis of your circadian rhythm.'
  },
  '/login': {
    title:       'Log in to Meresei',
    description: 'Keep your sleep calendar, write down when you woke up, and find out how long your day really is.'
  }
};

const renderPreview = (path) => {
  const { title, description } = previews[path] ? previews[path] : previews['/'];
  return `
    <meta name="description" content="${description}"/>
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="Meresei">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:image" content="https://meresei.com/link-preview.png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">
  `;
};

const renderHtml = (path) => {
  const ifSharedCalendar = path.startsWith('/calendar/');
  return `
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <title>${ifSharedCalendar ? 'Time slots' : 'Meresei'}</title>

    <!-- css -->
    <link href="/index.css" rel="stylesheet">

    <!-- to make site look bigger on mobiles -->
    <meta id="meta" name="viewport" content="width=device-width, initial-scale=1.0"/>

    <link rel="icon" href="/favicon.ico?v=7" sizes="32x32">
    <link rel="icon" href="/favicon.svg?v=7" type="image/svg+xml">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=7">
    <link rel="manifest" href="/site.webmanifest">
    <link rel="mask-icon" href="/safari-pinned-tab.svg?v=7" color="#2a2420">
    <meta name="msapplication-TileColor" content="#da532c">
    <meta name="theme-color" content="#ebe5d9">

    <meta name="msapplication-TileColor" content="#9f00a7">

    ${
      ifSharedCalendar ?
        '<meta name="robots" content="noindex">' :
        renderPreview(path)
    }
  </head>
  <body>
    <div id="root"></div>

    <script type="text/javascript" src="/index.js" defer></script>

    ${googleAnalyticsScriptTag}
  </html>
`;
};

export default renderHtml;
