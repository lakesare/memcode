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

const flashcards = (n) => `${n} flashcard${n === 1 ? '' : 's'}`;

const actionText = (action, courseTitleOf, folderNameOfId) => {
  const course = action.courseId ? <Link to={untracked(`/courses/${action.courseId}`)}>{courseTitleOf(action.courseId)}</Link> : null;
  const data = action.data ? action.data : {};
  const folder = data.folderId ? `"${folderNameOfId(data.folderId)}"` : null;
  if (['signed up', 'logged in', 'copied a calendar link', 'last changed the settings'].includes(action.kind)) {
    return action.kind;
  } else if (action.kind === 'wrote down wake-ups') {
    return `wrote down ${action.n} wake-up${action.n === 1 ? '' : 's'}`;
  } else if (action.kind === 'started learning') {
    return <>started learning {course}</>;
  } else if (action.kind === 'created a course') {
    return <>created {course}</>;
  } else if (action.kind === 'copied a course') {
    return <>copied a course into {course}</>;
  } else if (action.kind === 'learned') {
    return <>learned {flashcards(action.n)} in {course}</>;
  } else if (action.kind === 'searched') {
    return <>searched "{data.query}": {data.nOfCourses} course{data.nOfCourses === 1 ? '' : 's'}{data.nOfFolders ? `, ${data.nOfFolders} folder${data.nOfFolders === 1 ? '' : 's'}` : ''}</>;
  } else if (action.kind === 'changed setting') {
    return data.key === 'theme' ? `switched to the ${data.value} theme` : `changed setting ${data.key} to ${JSON.stringify(data.value)}`;
  } else if (action.kind === 'opened notifications') {
    return `opened notifications (${data.nNew} new)`;
  } else if (action.kind === 'copied folder link') {
    return `copied the link to folder ${folder}`;
  } else if (action.kind === 'made folder public') {
    return `made folder ${folder} public`;
  } else if (action.kind === 'imported anki deck') {
    return <>imported {flashcards(data.nOfFlashcards)} from Anki into {data.ifNewCourse ? 'new course ' : ''}{course}</>;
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
  ['wrote_a_wake_up', 'Wrote down a wake-up'],
  ['wrote_5_wake_ups', 'Wrote down 5 wake-ups or more'],
  ['copied_a_link', 'Copied a calendar link'],
  ['came_back_on_a_later_day', 'Came back on a later day, logged in'],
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
    speGetAnalytics: {},
    speGetOldUsers: {},
    speGetMereseiAccounts: {},
    seenUntil: null
  }

  componentDidMount = () => {
    this.load();
  }

  load = () => {
    if (this.state.tab === 'timeline') {
      api.get.AdminApi.getVisits((spe) => this.setState({ speGetVisits: spe }), { days: this.state.days, site: this.props.site });
    } else if (this.state.tab === 'old users') {
      api.get.AdminApi.getOldUsers((spe) => this.setState({ speGetOldUsers: spe }), { days: this.state.days });
    } else if (this.state.tab === 'accounts') {
      api.get.AdminApi.getMereseiAccounts((spe) => this.setState({ speGetMereseiAccounts: spe }));
    } else {
      api.get.AdminApi.getAnalytics((spe) => this.setState({ speGetAnalytics: spe }), { days: this.state.days, site: this.props.site });
    }
  }

  ifMemcode = () =>
    this.props.site === 'memcode'

  pageLink = (path) =>
    this.ifMemcode() ?
      <Link to={untracked(path)}>{path}</Link> :
      <a href={`https://meresei.com${untracked(path)}`} target="_blank" rel="noopener noreferrer">{path}</a>

  selectDays = (days) =>
    this.setState({ days }, this.load)

  selectTab = (tab) =>
    this.setState({ tab }, this.load)

  markAllSeen = (until) => {
    this.setState({ seenUntil: until });
    api.post.AdminApi.markVisitsSeen(false, { until, site: this.props.site });
  }

  renderTimeline = ({ persons, users, mereseiUsers, courses, folders, seenUntil }) => {
    const courseTitleOf = (id) => {
      const course = courses.find((c) => c.id === id);
      return course ? course.title : `course ${id}`;
    };
    const courseIdOf = (page) => {
      const match = page && page.path.match(/^\/courses\/(\d+)/);
      return match ? parseInt(match[1]) : null;
    };

    const folderNameOfId = (id) => {
      const folder = folders.find((f) => f.id === id);
      return folder ? folder.name : `folder ${id}`;
    };

    const folderNameOf = (page) => {
      const match = page.path.match(/^\/users\/\d+\/folders\/(\d+)/);
      const folder = match ? folders.find((f) => f.id === parseInt(match[1])) : null;
      return folder ? folder.name : null;
    };

    const pageTitleOf = (page) => {
      const courseId = courseIdOf(page);
      const folderName = folderNameOf(page);
      return courseId ? `course "${courseTitleOf(courseId)}"` : (folderName ? `folder "${folderName}"` : '');
    };

    const ifLikelyPerson = (person) =>
      person.ifInteracted === true && person.ifDataCentreIp !== true && !person.countries.includes('CN') &&
      !person.referrers.some((referrer) => /^https?:\/\/(www\.)?aocr\.org(\/|$)/.test(referrer));
    const shownPersons = this.state.ifOnlyInteracted ? persons.filter(ifLikelyPerson) : persons;

    const seen = this.state.seenUntil ? this.state.seenUntil : seenUntil;
    const ifNew = (at) => !seen || new Date(at) > new Date(seen);
    const latestAt = persons
      .flatMap((person) => [...person.pages, ...person.actions].map((item) => item.at))
      .reduce((latest, at) => (!latest || new Date(at) > new Date(latest) ? at : latest), null);

    return persons.length > 0 && <>
      <div className="days">
        <button type="button" className={this.state.ifOnlyInteracted ? '-active' : ''} onClick={() => this.setState({ ifOnlyInteracted: !this.state.ifOnlyInteracted })}>Likely people</button>
        {latestAt && ifNew(latestAt) && <button type="button" className="mark-seen" onClick={() => this.markAllSeen(latestAt)}>Mark all as seen</button>}
      </div>
      <table className="timeline">
        <thead>
          <tr><th>When</th><th>Who</th><th>Opened and did</th>{this.ifMemcode() && <th>Course or folder</th>}</tr>
        </thead>
        <tbody>
          {shownPersons.map((person, index) => {
            const user = person.userIds.length > 0 ? users.find((u) => u.id === person.userIds[person.userIds.length - 1]) : null;
            const accounts = mereseiUsers.filter((account) => person.mereseiUserIds.includes(account.id));
            const items = [...person.pages.map((page) => ({ page, at: page.at })), ...person.actions.map((action) => ({ action, at: action.at }))]
              .sort((a, b) => new Date(a.at) - new Date(b.at) || (a.page ? -1 : 1));
            return <React.Fragment key={index}>{items.map((item, i) =>
              <tr key={i} className={`${i === 0 ? '-first' : ''} ${i === items.length - 1 ? '-last' : ''} ${ifNew(item.at) ? '-new' : ''}`}>
                <td className="item date"><span className="day">{(i === 0 || formatDay(items[i - 1].at) !== formatDay(item.at)) ? formatDay(item.at) : ''}</span> <span className="time">{formatTime(item.at)}</span></td>
                {i === 0 &&
                  <td rowSpan={items.length} className={`who ${ifNew(items[0].at) ? '-new' : ''}`}>
                    {user ?
                      <Link to={untracked(`/users/${user.id}`)} className="user"><img src={getUserAvatar(user)} alt=""/>{user.username}</Link> :
                      accounts.length > 0 ?
                        accounts.map((account) => <div key={account.id} className="account">{account.email}<div className="since">account since {formatDay(account.createdAt)} {new Date(account.createdAt).getFullYear()}</div></div>) :
                        <span className="anonymous" title={person.visitorIds.join(', ')}>visitor {person.visitorIds[0].slice(0, 4)}</span>}
                    {person.userAgents.map((userAgent) =>
                      <div key={userAgent} className="user-agent" title={userAgent}>{browserOf(userAgent)}</div>
                    )}
                    {person.ipAddresses.map((ip) =>
                      <div key={ip.ipAddress} className="ip-address">{ip.ipAddress}{ip.country && ` · ${countryNameOf(ip.country)}`}</div>
                    )}
                    {person.ifDataCentreIp === true && <div className="likely-bot">LIKELY BOT</div>}
                    {person.referrers.map((referrer) =>
                      <a key={referrer} className="from" href={referrer} target="_blank" rel="noopener noreferrer">from {referrer.replace(/^[a-zA-Z]+:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>
                    )}
                    {person.sources.filter((source) => source.startsWith('utm: ')).map((source) => <div key={source} className="from">{source}</div>)}
                  </td>}
                {item.page ?
                  <>
                    <td className="item page">{this.pageLink(item.page.path)}</td>
                    {this.ifMemcode() && <td className="item page-title">{pageTitleOf(item.page)}</td>}
                  </> :
                  <td colSpan={2} className={`item action -${item.action.kind.replace(/ /g, '-')}`}>{actionText(item.action, courseTitleOf, folderNameOfId)}</td>}
              </tr>
            )}</React.Fragment>;
          })}
        </tbody>
      </table>
      <p className="data-credit">Countries: <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer">IP Geolocation by DB-IP</a></p>
    </>;
  }
  renderOldUsers = ({ users, courses, folders }) => {
    const courseTitleOf = (id) => {
      const course = courses.find((c) => c.id === id);
      return course ? course.title : `course ${id}`;
    };
    const folderNameOfId = (id) => {
      const folder = folders.find((f) => f.id === id);
      return folder ? folder.name : `folder ${id}`;
    };
    const renderRows = (title, rows) => <>
      <tr className="group"><td colSpan={9}><h2>{title} ({rows.length})</h2></td></tr>
      {rows.map((user) =>
        <tr key={user.id}>
          <td className="who"><Link to={untracked(`/users/${user.id}`)} className="user"><img src={getUserAvatar(user)} alt=""/>{user.username}</Link></td>
          <td className="date">{formatDay(user.createdAt)} {new Date(user.createdAt).getFullYear()}</td>
          <td className="date">{formatDay(user.lastSeenAt)} {formatTime(user.lastSeenAt)}</td>
          <td className="n">{user.nOfActiveDays || ''}</td>
          <td className="n">{user.nReviewed || ''}</td>
          <td className="n">{user.nLearned || ''}</td>
          <td className="n">{user.nMade || ''}</td>
          <td className="n">{user.nOfCoursesCreated || ''}</td>
          <td className="actions">
            {user.events.map((event, i) =>
              <div key={i} className={`action -${event.kind.replace(/ /g, '-')}`}>{actionText(event, courseTitleOf, folderNameOfId)}</div>
            )}
          </td>
        </tr>
      )}
    </>;
    return <table className="old-users">
      <thead>
        <tr><th>Who</th><th>Signed up</th><th>Last seen</th><th className="n">Active days</th><th className="n">Reviewed</th><th className="n">Learned</th><th className="n">Made</th><th className="n">Courses</th><th>Did</th></tr>
      </thead>
      <tbody>
        {renderRows('Active in these days', users.filter((user) => user.ifActive))}
        {renderRows('Stopped: active in the 30 days before, not since', users.filter((user) => !user.ifActive))}
      </tbody>
    </table>;
  }

  renderMereseiAccounts = ({ accounts }) => {
    const formatWhen = (date) => `${formatDay(date)} ${new Date(date).getFullYear()}, ${formatTime(date)}`;
    return <table className="old-users">
      <thead>
        <tr><th>Account</th><th>Signed up</th><th>Last active</th><th className="n">Active days</th><th className="n">Log-ins</th><th>Last log-in</th><th className="n">Wake-ups</th><th className="n">Links</th></tr>
      </thead>
      <tbody>
        {accounts.map((account) =>
          <tr key={account.id}>
            <td className="who">{account.email}</td>
            <td className="date">{formatWhen(account.createdAt)}</td>
            <td className="date">{formatWhen(account.lastSeenAt)}</td>
            <td className="n">{account.nOfActiveDays}</td>
            <td className="n">{account.nOfLogins || ''}</td>
            <td className="date">{account.lastLoginAt ? formatWhen(account.lastLoginAt) : ''}</td>
            <td className="n">{account.nOfWakeUps || ''}</td>
            <td className="n">{account.nOfLinks || ''}</td>
          </tr>
        )}
      </tbody>
    </table>;
  }

  renderFunnel = (funnel) =>
    <section>
      <h2>People who signed up in these days</h2>
      <table>
        <tbody>
          {funnelSteps.filter(([key]) => key in funnel).map(([key, label]) =>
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
    <PageAdmin title={this.ifMemcode() ? 'Analytics' : 'Meresei analytics'}>
      <div className={css.adminAnalyticsPage}>
        <div className="tabs">
          {[['timeline', 'Timeline'], this.ifMemcode() ? ['old users', 'Old users'] : ['accounts', 'Accounts'], ['summaries', 'Summaries']].map(([tab, name]) =>
            <button key={tab} type="button" className={this.state.tab === tab ? '-active' : ''} onClick={() => this.selectTab(tab)}>{name}</button>
          )}
          {!this.ifMemcode() && <a className="no-tracking" href="https://meresei.com/?no-tracking" target="_blank" rel="noopener noreferrer">Stop tracking this browser on meresei.com</a>}
        </div>
        {this.state.tab !== 'accounts' && <div className="days">
          {[7, 30, 90].map((days) =>
            <button key={days} type="button" className={this.state.days === days ? '-active' : ''} onClick={() => this.selectDays(days)}>Last {days} days</button>
          )}
        </div>}
        {this.state.tab === 'timeline' &&
          <Loading spe={this.state.speGetVisits}>{this.renderTimeline}</Loading>}
        {this.state.tab === 'old users' &&
          <Loading spe={this.state.speGetOldUsers}>{this.renderOldUsers}</Loading>}
        {this.state.tab === 'accounts' &&
          <Loading spe={this.state.speGetMereseiAccounts}>{this.renderMereseiAccounts}</Loading>}
        {this.state.tab === 'summaries' &&
        <Loading spe={this.state.speGetAnalytics}>{({ perDay, sources, referrers, landingPages, funnel }) =>
          <>
            {this.renderFunnel(funnel)}
            {this.renderSources(sources)}
            {this.renderList('Other sites that linked here', referrers, 'Page', (row) => <a href={row.referrer} target="_blank" rel="noopener noreferrer">{row.referrer}</a>)}
            {this.renderList('Pages visits started on', landingPages, 'Page', (row) => this.pageLink(row.path))}
            {this.renderPerDay(perDay)}
          </>
        }</Loading>}
      </div>
    </PageAdmin>
}

export default Page_admin_analytics;
