import api from '~/api';
import { Link } from 'react-router';

import Loading from '~/components/Loading';
import PageAdmin from '~/appComponents/PageAdmin';
import getUserAvatar from '~/services/getUserAvatar';

import css from './index.scss';

const formatDay = (date) =>
  new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

const formatTime = (date) =>
  new Date(date).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// [claude comment] links here carry ?no-tracking, so opening one in a private window to look doesn't count as a visit (services/analytics.js)
const untracked = (path) => `${path}${path.includes('?') ? '&' : '?'}no-tracking`;

const browserOf = (userAgent) => {
  const browser = [[/Edg\/(\d+)/, 'Edge'], [/OPR\/(\d+)/, 'Opera'], [/Firefox\/(\d+)/, 'Firefox'], [/Chrome\/(\d+)/, 'Chrome'], [/Version\/(\d+).*Safari/, 'Safari']]
    .map(([regex, name]) => { const match = userAgent.match(regex); return match ? `${name} ${match[1]}` : null; })
    .find(Boolean);
  const os = [[/Android/, 'Android'], [/iPhone|iPad/, 'iOS'], [/Windows/, 'Windows'], [/Mac OS X/, 'Mac'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']]
    .find(([regex]) => regex.test(userAgent));
  return [browser ? browser : 'unknown browser', os ? os[1] : null].filter(Boolean).join(' · ');
};

// [claude comment] 'HU' => 'Hungary'
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryNameOf = (code) => {
  try {
    return countryNames.of(code);
  } catch {
    return code;
  }
};

const actionText = (action, courseTitleOf) => {
  const course = action.courseId ? <Link to={untracked(`/courses/${action.courseId}`)}>{courseTitleOf(action.courseId)}</Link> : null;
  if (action.kind === 'signed up') {
    return 'signed up';
  } else if (action.kind === 'started learning') {
    return <>started learning {course}</>;
  } else if (action.kind === 'created a course') {
    return <>created {course}</>;
  } else if (action.kind === 'test drive learning') {
    return <>test drive: learned {action.n} flashcard{action.n === 1 ? '' : 's'}</>;
  } else if (action.kind === 'test drive') {
    const n = action.ifFinished ? action.of : action.n;
    return <>test drive: reviewed {n} flashcard{n === 1 ? '' : 's'}</>;
  } else if (action.kind === 'made flashcards') {
    return <>made {action.n} flashcard{action.n === 1 ? '' : 's'} in {course}</>;
  } else {
    return <>reviewed {action.n} flashcard{action.n === 1 ? '' : 's'}</>;
  }
};

const percentOf = (n, total) =>
  total > 0 ? `${Math.round((n / total) * 100)}%` : '';

const funnelSteps = [
  ['visited', 'Visited the site (interacted, not a likely bot)'],
  ['signed_up', 'Signed up'],
  ['made_a_course', 'Created a course'],
  ['created_a_flashcard', 'Created a flashcard'],
  ['learned_a_flashcard', 'Learned a flashcard'],
  ['reviewed', 'Reviewed at least once'],
  ['reviewed_on_a_later_day', 'Reviewed on a later day'],
  ['reviewed_after_a_week', 'Reviewed after their first week']
];

class Page_admin_analytics extends React.Component {
  state = {
    tab: 'timeline',
    days: 7,
    ifOnlyInteracted: true,
    speGetVisits: {},
    speGetAnalytics: {}
  }

  componentDidMount = () => {
    this.load();
  }

  load = () => {
    if (this.state.tab === 'timeline') {
      api.get.AdminApi.getVisits((spe) => this.setState({ speGetVisits: spe }), { days: this.state.days });
    } else {
      api.get.AdminApi.getAnalytics((spe) => this.setState({ speGetAnalytics: spe }), { days: this.state.days });
    }
  }

  selectDays = (days) =>
    this.setState({ days }, this.load)

  selectTab = (tab) =>
    this.setState({ tab }, this.load)

  renderTimeline = ({ visits, users, courses, folders }) => {
    const courseTitleOf = (id) => {
      const course = courses.find((c) => c.id === id);
      return course ? course.title : `course ${id}`;
    };
    const userOfVisitor = {};
    visits.forEach((visit) => {
      if (visit.userIds.length > 0) userOfVisitor[visit.visitorId] = users.find((user) => user.id === visit.userIds[visit.userIds.length - 1]);
    });
    const courseIdOf = (page) => {
      const match = page && page.path.match(/^\/courses\/(\d+)/);
      return match ? parseInt(match[1]) : null;
    };

    const folderNameOf = (page) => {
      const match = page.path.match(/^\/users\/\d+\/folders\/(\d+)/);
      const folder = match ? folders.find((f) => f.id === parseInt(match[1])) : null;
      return folder ? folder.name : null;
    };

    const renderPage = (page) => {
      const courseId = courseIdOf(page);
      const folderName = folderNameOf(page);
      return <div key={page.at} className="page">
        <Link to={untracked(page.path)}>{page.path}</Link>
        {courseId && <div className="course-title">course "{courseTitleOf(courseId)}"</div>}
        {folderName && <div className="course-title">folder "{folderName}"</div>}
      </div>;
    };

    const ifLikelyPerson = (visit) =>
      visit.ifInteracted === true && visit.ifDataCentreIp !== true && visit.country !== 'CN' &&
      !(visit.referrer && /^https?:\/\/(www\.)?aocr\.org(\/|$)/.test(visit.referrer));
    const shownVisits = this.state.ifOnlyInteracted ? visits.filter(ifLikelyPerson) : visits;

    return visits.length > 0 && <>
      <div className="days">
        <button type="button" className={this.state.ifOnlyInteracted ? '-active' : ''} onClick={() => this.setState({ ifOnlyInteracted: !this.state.ifOnlyInteracted })}>Likely people</button>
      </div>
      <table className="timeline">
        <thead>
          <tr><th>When</th><th>Who</th><th>Came from</th><th>Interacted</th><th>Opened and did</th></tr>
        </thead>
        <tbody>
          {shownVisits.map((visit, index) => {
            const user = userOfVisitor[visit.visitorId];
            return <tr key={index}>
              <td className="date">{formatDay(visit.startedAt)} {formatTime(visit.startedAt)}</td>
              <td className="who">
                {user ?
                  <Link to={untracked(`/users/${user.id}`)} className="user"><img src={getUserAvatar(user)} alt=""/>{user.username}</Link> :
                  <span className="anonymous" title={visit.visitorId}>visitor {visit.visitorId.slice(0, 4)}</span>}
                {visit.userAgent && <div className="user-agent" title={visit.userAgent}>{browserOf(visit.userAgent)}</div>}
                {visit.ipAddress && <div className="ip-address">{visit.ipAddress}{visit.country && ` · ${countryNameOf(visit.country)}`}</div>}
                {visit.ifDataCentreIp === true && <div className="likely-bot">LIKELY BOT</div>}
              </td>
              <td className="from">
                {visit.referrer &&
                  <a href={visit.referrer} target="_blank" rel="noopener noreferrer">{visit.referrer.replace(/^[a-zA-Z]+:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>}
                {visit.source && visit.source.startsWith('utm: ') && <div>{visit.source}</div>}
              </td>
              <td className="interacted" title="scrolled, moved the mouse, touched or typed - ? when unknown: before this was recorded, or a browser still running an older version of the app">{visit.ifInteracted === true ? <span className="-yes">YES</span> : (visit.ifInteracted === false ? <span className="-no">NO</span> : '?')}</td>
              <td className="pages">
                {[...visit.pages.map((page) => ({ page, at: page.at })), ...visit.actions.map((action) => ({ action, at: action.at }))]
                  .sort((a, b) => new Date(a.at) - new Date(b.at) || (a.page ? -1 : 1))
                  .map((item, i) => item.page ?
                    renderPage(item.page) :
                    <div key={i} className={`action -${item.action.kind.replace(/ /g, '-')}`}>{actionText(item.action, courseTitleOf)}</div>
                  )}
              </td>
            </tr>;
          })}
        </tbody>
      </table>
      <p className="data-credit">Countries: <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer">IP Geolocation by DB-IP</a></p>
    </>;
  }
  renderFunnel = (funnel) =>
    <section>
      <h2>People who signed up in these days</h2>
      <table>
        <tbody>
          {funnelSteps.map(([key, label]) =>
            <tr key={key}>
              <td>{label}</td>
              <td className="n">{funnel[key]}</td>
              <td className="share">{key === 'visited' ? '' : (key === 'signed_up' ? percentOf(funnel.signed_up, funnel.visited) : percentOf(funnel[key], funnel.signed_up))}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>

  renderSources = (sources) =>
    <section>
      <h2>Where visits come from</h2>
      <table>
        <thead><tr><th>Source</th><th className="n">Visits</th><th className="n">Visitors</th><th className="n">Signed up</th></tr></thead>
        <tbody>
          {sources.map((source) =>
            <tr key={source.source}>
              <td>{source.source}</td>
              <td className="n">{source.n_of_visits}</td>
              <td className="n">{source.n_of_visitors}</td>
              <td className="n">{source.n_signed_up}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>

  renderList = (title, rows, keyName, render) =>
    <section>
      <h2>{title}</h2>
      <table>
        <thead><tr><th>{keyName}</th><th className="n">Visits</th></tr></thead>
        <tbody>
          {rows.map((row, index) =>
            <tr key={index}>
              <td className="long">{render(row)}</td>
              <td className="n">{row.n_of_visits}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>

  renderPerDay = (perDay) =>
    <section>
      <h2>Per day</h2>
      <table>
        <thead><tr><th>Day</th><th className="n">Visitors</th><th className="n">Visits</th><th className="n">Pages viewed</th><th className="n">Sign-ups</th></tr></thead>
        <tbody>
          {perDay.map((day) =>
            <tr key={day.day}>
              <td>{formatDay(day.day)}</td>
              <td className="n">{day.n_of_visitors}</td>
              <td className="n">{day.n_of_visits}</td>
              <td className="n">{day.n_of_page_views}</td>
              <td className="n">{day.n_of_sign_ups}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>

  render = () =>
    <PageAdmin title="Analytics">
      <div className={css.adminAnalyticsPage}>
        <div className="tabs">
          {[['timeline', 'Timeline'], ['summaries', 'Summaries']].map(([tab, name]) =>
            <button key={tab} type="button" className={this.state.tab === tab ? '-active' : ''} onClick={() => this.selectTab(tab)}>{name}</button>
          )}
        </div>
        <div className="days">
          {[7, 30, 90].map((days) =>
            <button key={days} type="button" className={this.state.days === days ? '-active' : ''} onClick={() => this.selectDays(days)}>Last {days} days</button>
          )}
        </div>
        {this.state.tab === 'timeline' &&
          <Loading spe={this.state.speGetVisits}>{this.renderTimeline}</Loading>}
        {this.state.tab === 'summaries' &&
        <Loading spe={this.state.speGetAnalytics}>{({ perDay, sources, referrers, landingPages, funnel }) =>
          <>
            {this.renderFunnel(funnel)}
            {this.renderSources(sources)}
            {this.renderList('Other sites that linked here', referrers, 'Page', (row) => <a href={row.referrer} target="_blank" rel="noopener noreferrer">{row.referrer}</a>)}
            {this.renderList('Pages visits started on', landingPages, 'Page', (row) => <Link to={untracked(row.path)}>{row.path}</Link>)}
            {this.renderPerDay(perDay)}
          </>
        }</Loading>}
      </div>
    </PageAdmin>
}

export default Page_admin_analytics;
