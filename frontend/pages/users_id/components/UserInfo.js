import capitalize from '~/services/capitalize';
import getUserAvatar from '~/services/getUserAvatar';
import MyModel from '~/models/MyModel';
import ProfileSettings from './ProfileSettings';
import clickShine from '~/services/clickShine';
import { Link } from 'react-router';

import { Pie } from 'react-chartjs-2';

import { Chart, ArcElement, Tooltip } from "chart.js";
Chart.register(ArcElement, Tooltip);

class UserInfo extends React.Component {
  static propTypes = {
    user: PropTypes.object.isRequired,
    // [claude comment] skills and stats come with the page from the server - null while it loads
    skills: PropTypes.array,
    stats: PropTypes.object,
    // [claude comment] how many books the user has on /books - null while unknown (and on other users' pages)
    nOfBooks: PropTypes.number,
    // [claude comment] { nOfBookmarks, nOfFlashcards } - on the user's own page once there are books
    bookStats: PropTypes.object,
    isCurrentUser: PropTypes.bool.isRequired,
    My: PropTypes.object.isRequired,
    // [claude comment] (folderId) => opens that folder in the courses - given on the user's own page, where the folders are
    onSelectFolder: PropTypes.func,
    // [claude comment] the folder the courses show - 'everything', 'unsorted' (courses in no folder) or a folder id; null while unknown
    selectedFolder: PropTypes.oneOfType([PropTypes.string, PropTypes.number])
  }

  state = {
    // [claude comment] { text, x, y } - the hovered slice of the pie; drawn as html, because the pie's own tooltip gets cut off at the edges of its small canvas
    pieTooltip: null,
    ifAvatarShining: false
  }

  componentWillUnmount = () => {
    clearTimeout(this.ifAvatarShiningTimeout);
  }

  onPieTooltip = ({ tooltip }) => {
    if (tooltip.opacity === 0 || !tooltip.dataPoints || !tooltip.dataPoints.length) {
      if (this.state.pieTooltip) this.setState({ pieTooltip: null });
    } else {
      const point = tooltip.dataPoints[0];
      const text = `${point.label}: ${point.raw} ${point.raw === 1 ? 'flashcard' : 'flashcards'}`;
      const pieTooltip = this.state.pieTooltip;
      if (!pieTooltip || pieTooltip.text !== text || pieTooltip.x !== tooltip.caretX || pieTooltip.y !== tooltip.caretY) {
        this.setState({ pieTooltip: { text, x: tooltip.caretX, y: tooltip.caretY } });
      }
    }
  }

  renderUser = (user) =>
    <div className="user">
      <div className="user-details">
        <div className="username">{capitalize(user.username)}</div>
        <span className={`avatar ${this.state.ifAvatarShining ? '-shining' : ''}`} onClick={() => clickShine(this, 'ifAvatarShining')}>
          <img src={getUserAvatar(user)} alt=""/>
        </span>
        {this.props.isCurrentUser && <ProfileSettings/>}
      </div>
    </div>

  // [claude comment] on the viewer's own page the Skills bars come from the courses and folders in the app's state, so moving a course changes them at once; null without folders (the categories from the server show then)
  ownFolderSkills = () => {
    const My = this.props.My;
    if (!My.coursesAlreadyFetched || !My.courseFolders) return null;
    const skills = My.courseFolders
      .filter((folder) => !folder.parentId)
      .map((folder) => ({
        folderId: folder.id,
        categoryName: folder.name,
        nOfFlashcards: MyModel.filterCoursesByFocus(My.courses, folder.id, My).reduce((sum, dto) => sum + MyModel.getLearnedProblems(dto).length, 0)
      }))
      .filter((skill) => skill.nOfFlashcards > 0)
      .sort((a, b) => b.nOfFlashcards - a.nOfFlashcards);
    return skills.length > 0 ? skills : null;
  }

  // [claude comment] on the viewer's own page without folder skills, the top 5 categories counted from the courses in the app's state, so stopping a course changes them at once
  ownCategorySkills = () => {
    const My = this.props.My;
    if (!My.coursesAlreadyFetched) return null;
    const byName = {};
    My.courses.forEach((dto) => {
      const name = dto.courseCategory.name;
      byName[name] = (byName[name] ? byName[name] : 0) + MyModel.getLearnedProblems(dto).length;
    });
    return Object.keys(byName)
      .map((categoryName) => ({ categoryName, nOfFlashcards: byName[categoryName] }))
      .filter((skill) => skill.nOfFlashcards > 0)
      .sort((a, b) => b.nOfFlashcards - a.nOfFlashcards)
      .slice(0, 5);
  }

  renderSkills = (skills) => {
    const max = skills[0].nOfFlashcards;

    return <div className="skills">
      <h1>Skills</h1>
      {skills.map((skill) =>
        <div
          className={`skill ${skill.folderId && this.props.onSelectFolder ? '-folder' : ''}`}
          key={skill.folderId ? skill.folderId : skill.categoryName}
          onClick={skill.folderId && this.props.onSelectFolder ? () => this.props.onSelectFolder(skill.folderId) : undefined}
        >
          <h2>{skill.categoryName}</h2>

          <section className="progress-bar">
            <span className="n-of-flashcards">{skill.nOfFlashcards} flashcards</span>
            <div className="inner" style={{ width: ((skill.nOfFlashcards / max) * 100).toString() + '%' }}/>
          </section>
        </div>
      )}
    </div>;
  }

  renderStats = (stats) => {
    // const max = skills[0].nOfFlashcards;
    const greenLong = '#09cc54';
    const greenMiddle = '#6fca92';
    const greenShort = '#9cc4ab';

    const data = {
      labels: ['Long-term', 'Middle-term', 'Fresh'],
      datasets: [{
        data: stats.easiness.longTerm === 0 && stats.easiness.middleTerm === 0 && stats.easiness.shortTerm === 0 ?
          [0, 0, 1] :
          [stats.easiness.longTerm, stats.easiness.middleTerm, stats.easiness.shortTerm],
        backgroundColor: [greenLong, greenMiddle, greenShort],
        hoverOffset: 0,
        borderColor: 'rgba(255, 255, 255, 1)',
        borderWidth: 1,
        hoverBackgroundColor: [greenLong, greenMiddle, greenShort]
      }],
      // responsive: true,
      // maintainAspectRatio: false
    };

    const toPercent = (easinessFor) =>
      stats.nOfProblemsLearned === 0 ?
        0 :
        Math.round((stats.easiness[easinessFor] / stats.nOfProblemsLearned) * 100, 2);

    return <div className="stats">
      <h1>Progress</h1>
      <div className="flashcards-learned"><span className="n">{stats.nOfProblemsLearned}</span> flashcards learned</div>

      <div className="pie_and_legend">
        {this.renderPie(data.labels, data.datasets[0].data, data.datasets[0].backgroundColor)}

        <ul className="memory-levels">
          <li>
            <div className="square" style={{ background: greenLong }}/>
            <span className="percent">{toPercent('longTerm')}%</span> long-term
          </li>
          <li>
            <div className="square" style={{ background: greenMiddle }}/>
            <span className="percent">{toPercent('middleTerm')}%</span> middle-term
          </li>
          <li>
            <div className="square" style={{ background: greenShort }}/>
            <span className="percent">{toPercent('shortTerm')}%</span> fresh
          </li>
        </ul>
      </div>
    </div>;
  }

  renderPie = (labels, counts, colors) =>
    <div className="pie">
      <Pie
        data={{
          labels,
          datasets: [{
            data: counts.every((n) => n === 0) ? counts.map((_, i) => (i === counts.length - 1 ? 1 : 0)) : counts,
            backgroundColor: colors,
            hoverBackgroundColor: colors,
            hoverOffset: 0,
            // [claude comment] white at 70% over the page's background, as a solid color - a see-through white would take on the color of the slices it's drawn over
            borderColor: 'rgb(183, 184, 189)',
            // [claude comment] a pie of one slice would show its border as a line from the middle
            borderWidth: counts.filter((n) => n > 0).length > 1 ? 1 : 0
          }]
        }}
        options={{ plugins: { tooltip: { enabled: false, external: this.onPieTooltip } } }}
      />
      {
        this.state.pieTooltip &&
        <div className="pie-tooltip" style={{ left: this.state.pieTooltip.x, top: this.state.pieTooltip.y }}>{this.state.pieTooltip.text}</div>
      }
    </div>

  // [claude comment] the courses of the folder the courses show (with its nested folders), or every course
  selectedDtos = () => {
    const My = this.props.My;
    const selected = this.props.selectedFolder;
    if (selected === 'unsorted') {
      return My.courses.filter((dto) => !(My.coursePlacements && My.coursePlacements[dto.course.id]));
    } else if (typeof selected === 'number') {
      return MyModel.filterCoursesByFocus(My.courses, selected, My);
    } else {
      return My.courses;
    }
  }

  // [claude comment] the viewer's own flashcards in the folder the courses show: due for review, learned and not due, not learned yet; hidden only when no course has flashcards at all
  renderOwnProgress = () => {
    const My = this.props.My;
    const selected = this.props.selectedFolder;
    const selectedFolder = My.courseFolders && typeof selected === 'number' ? My.courseFolders.find((f) => f.id === selected) : null;
    const folderName = selectedFolder ? selectedFolder.name : (selected === 'unsorted' ? 'All' : null);
    if (!My.courses.some((dto) => dto.problems.length > 0)) return null;
    const dtos = this.selectedDtos();
    let nDue = 0, nLearned = 0, nNotLearned = 0;
    dtos.forEach((dto) => {
      const nOfDue = MyModel.getProblemsToReview(dto).length;
      nDue += nOfDue;
      nLearned += MyModel.getLearnedProblems(dto).length - nOfDue;
      nNotLearned += dto.problems.filter(MyModel.isProblemToLearn).length;
    });
    const rows = [
      { label: 'Due for review', n: nDue, color: 'rgb(212, 85, 18)' },
      { label: 'Learned', n: nLearned, color: 'rgb(88, 187, 125)' },
      { label: 'Not learned yet', n: nNotLearned, color: 'rgb(105, 104, 150)' }
    ];
    return <div className="stats">
      <h1>
        Progress
        {folderName && <> · <span className="folder-name">{folderName}</span></>}
      </h1>
      <div className="pie_and_legend">
        {this.renderPie(rows.map((row) => row.label), rows.map((row) => row.n), rows.map((row) => row.color))}
        <div className="legend">
          <div className="flashcards-learned"><span className="n">{nDue + nLearned + nNotLearned}</span> flashcards</div>
          <ul className="memory-levels">
            {rows.map((row) =>
              <li key={row.label}>
                <div className="square" style={{ background: row.color }}/>
                <span className="percent">{row.n}</span> {row.label.toLowerCase()}
              </li>
            )}
          </ul>
        </div>
      </div>
    </div>;
  }

  renderBooks = () =>
    <div className="books">
      <h1>Books</h1>
      <div className="book-stats">
        <span>{this.props.nOfBooks} {this.props.nOfBooks === 1 ? 'book' : 'books'}</span>
        <span className="separator" aria-hidden="true">·</span>
        <span>{this.props.bookStats.nOfBookmarks} {this.props.bookStats.nOfBookmarks === 1 ? 'bookmark' : 'bookmarks'}</span>
        <span className="separator" aria-hidden="true">·</span>
        <span>{this.props.bookStats.nOfFlashcards} {this.props.bookStats.nOfFlashcards === 1 ? 'flashcard' : 'flashcards'}</span>
      </div>
      <Link to="/books" className="open-books">Open books page →</Link>
    </div>

  render = () => {
    const ownSkills = this.props.isCurrentUser ? (this.ownFolderSkills() ? this.ownFolderSkills() : this.ownCategorySkills()) : null;
    const skills = ownSkills ? ownSkills : this.props.skills;
    return <div className="wrapper">
      {this.renderUser(this.props.user)}
      {skills && skills.length > 0 && this.renderSkills(skills)}
      {
        this.props.isCurrentUser ?
          (this.props.My.coursesAlreadyFetched && this.renderOwnProgress()) :
          (this.props.stats && this.props.stats.nOfProblemsLearned > 0 && this.renderStats(this.props.stats))
      }
      {this.props.isCurrentUser && this.props.nOfBooks > 0 && this.props.bookStats && this.renderBooks()}
      {
        this.props.isCurrentUser && this.props.nOfBooks === 0 &&
        <div className="books-hint">
          <h1>Books</h1>
          <p>Read PDFs, EPUBs and articles in memcode, and turn the words you look up into flashcards.</p>
          <Link to="/books" className="button -white">Add a book</Link>
        </div>
      }
    </div>;
  }
}

export default connect(
  (state) => ({
    My: state.global.My
  })
)(UserInfo);
