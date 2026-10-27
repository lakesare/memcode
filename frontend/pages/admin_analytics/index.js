import api from '~/api';
import { Link } from 'react-router';

import Loading from '~/components/Loading';
import PageAdmin from '~/appComponents/PageAdmin';

import css from './index.scss';

const formatDay = (date) =>
  new Date(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

const percentOf = (n, total) =>
  total > 0 ? `${Math.round((n / total) * 100)}%` : '';

const funnelSteps = [
  ['signed_up', 'Signed up'],
  ['learning_a_course', 'Learning a course'],
  ['made_a_course', 'Made a course'],
  ['reviewed', 'Reviewed at least once'],
  ['reviewed_on_a_later_day', 'Reviewed on a later day'],
  ['reviewed_after_a_week', 'Reviewed after their first week']
];

class Page_admin_analytics extends React.Component {
  state = {
    days: 30,
    speGetAnalytics: {}
  }

  componentDidMount = () => {
    this.load();
  }

  load = () => {
    api.get.AdminApi.getAnalytics((spe) => this.setState({ speGetAnalytics: spe }), { days: this.state.days });
  }

  selectDays = (days) =>
    this.setState({ days }, this.load)

  renderFunnel = (funnel) =>
    <section>
      <h2>People who signed up in these days</h2>
      <table>
        <tbody>
          {funnelSteps.map(([key, label]) =>
            <tr key={key}>
              <td>{label}</td>
              <td className="n">{funnel[key]}</td>
              <td className="share">{key === 'signed_up' ? '' : percentOf(funnel[key], funnel.signed_up)}</td>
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
        <div className="days">
          {[7, 30, 90].map((days) =>
            <button key={days} type="button" className={this.state.days === days ? '-active' : ''} onClick={() => this.selectDays(days)}>Last {days} days</button>
          )}
        </div>
        <Loading spe={this.state.speGetAnalytics}>{({ perDay, sources, referrers, landingPages, funnel }) =>
          <>
            {this.renderFunnel(funnel)}
            {this.renderSources(sources)}
            {this.renderList('Other sites that linked here', referrers, 'Page', (row) => <a href={row.referrer} target="_blank" rel="noopener noreferrer">{row.referrer}</a>)}
            {this.renderList('Pages visits started on', landingPages, 'Page', (row) => <Link to={row.path}>{row.path}</Link>)}
            {this.renderPerDay(perDay)}
          </>
        }</Loading>
      </div>
    </PageAdmin>
}

export default Page_admin_analytics;
