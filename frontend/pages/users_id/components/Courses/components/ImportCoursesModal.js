import OpenModal from '~/components/OpenModal';

import css from './ImportCoursesModal.scss';

// [claude comment] moves every course whose title starts with some text, or every course of a category, into a folder
class ImportCoursesModal extends React.Component {
  static propTypes = {
    folder:     PropTypes.object.isRequired,
    // [claude comment] the courses that could be moved - the ones shown on the page and not in this folder yet
    courseDtos: PropTypes.array.isRequired,
    onImport:   PropTypes.func.isRequired,
    onClose:    PropTypes.func.isRequired
  }

  state = {
    by: 'title',
    titleStart: '',
    categoryId: null
  }

  categories = () => {
    const byId = {};
    this.props.courseDtos.forEach((dto) => {
      const category = dto.courseCategory;
      if (!category) return;
      if (!byId[category.id]) byId[category.id] = { id: category.id, name: category.name, n: 0 };
      byId[category.id].n++;
    });
    return Object.values(byId).sort((a, b) => b.n - a.n);
  }

  matching = () => {
    if (this.state.by === 'title') {
      const start = this.state.titleStart.trim().toLowerCase();
      return start ? this.props.courseDtos.filter((dto) => dto.course.title.trim().toLowerCase().startsWith(start)) : [];
    } else {
      return this.props.courseDtos.filter((dto) => dto.courseCategory && dto.courseCategory.id === this.state.categoryId);
    }
  }

  import = (event) => {
    event.preventDefault();
    const matching = this.matching();
    if (matching.length > 0) this.props.onImport(matching.map((dto) => dto.course.id));
  }

  render = () => {
    const matching = this.matching();
    return <OpenModal onClose={this.props.onClose}>
      <form className={`standard-modal standard-modal--md ${css.importCourses}`} onSubmit={this.import}>
        <div className="standard-modal__header">
          <h2 className="standard-modal__title">Import courses into "{this.props.folder.name}"</h2>
          <div className="standard-modal__description">Moves every course whose title starts with some text, or every course of a category, into this folder.</div>
        </div>

        <div className="standard-modal__main">
          <div className="by" role="tablist">
            <button type="button" role="tab" aria-selected={this.state.by === 'title'} className={this.state.by === 'title' ? '-active' : ''} onClick={() => this.setState({ by: 'title' })}>Title starts with</button>
            <button type="button" role="tab" aria-selected={this.state.by === 'category'} className={this.state.by === 'category' ? '-active' : ''} onClick={() => this.setState({ by: 'category' })}>Category</button>
          </div>

          {
            this.state.by === 'title' ?
              <input
                autoComplete="off"
                id="import-title-start"
                className="title-start"
                placeholder="e.g. Uni:"
                value={this.state.titleStart}
                onChange={(event) => this.setState({ titleStart: event.target.value })}
                aria-label="Title starts with"
                autoFocus
              /> :
              <div className="categories">
                {this.categories().map((category) =>
                  <button
                    type="button"
                    key={category.id}
                    className={this.state.categoryId === category.id ? '-active' : ''}
                    onClick={() => this.setState({ categoryId: category.id })}
                  >
                    {category.name}<span className="count">{category.n}</span>
                  </button>
                )}
              </div>
          }

          {
            matching.length > 0 &&
            <ul className="matching">
              {matching.map((dto) => <li key={dto.course.id}>{dto.course.title}</li>)}
            </ul>
          }

          <section className="buttons">
            <button type="button" className="button -white" onClick={this.props.onClose}>Cancel</button>
            <button type="submit" className="button -purple" disabled={matching.length === 0}>
              {matching.length === 0 ? 'No courses match' : `Move ${matching.length} ${matching.length === 1 ? 'course' : 'courses'}`}
            </button>
          </section>
        </div>
      </form>
    </OpenModal>;
  }
}

export default ImportCoursesModal;
