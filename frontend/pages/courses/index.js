import api from '~/api';
import analytics from '~/services/analytics';
import React from 'react';
import PropTypes from 'prop-types';
import { connect } from 'react-redux';

import withRouter from '~/services/withRouter';
import { Helmet } from 'react-helmet';
import Main from '~/appComponents/Main';
import Loading from '~/components/Loading';
import Pagination from '~/components/Pagination';
import ListOfCourseCards from '~/appComponents/ListOfCourseCards';
import FolderCard from '~/appComponents/FolderCard';
import CourseCategories from '~/appComponents/CourseCategories';
import SortBySelect from './components/SortBySelect';
import Icon from '~/components/Icon';

import css from './index.scss';

const getCategoryId = (props) => {
  const categoryId = getQuery(props).get('categoryId');
  if (categoryId === 'selected') {
    return 'selected';
  }
  if (categoryId === 'all') {
    return 'all';
  }
  return categoryId ? parseInt(categoryId) : false;
};

const getCurrentPage = (props) => {
  const currentPage = getQuery(props).get('page');
  return currentPage ? parseInt(currentPage) : 1;
};

const getSortBy = (props) => {
  const sortBy = getQuery(props).get('sortBy');
  return sortBy ? sortBy : 'popular';
};

const getSearchString = (props) => {
  const query = getQuery(props).get('query');
  return query ? decodeURIComponent(query) : '';
};

const getQuery = (props) =>
  new URLSearchParams(props.location.search);

const isSelectedCategoryActive = (props, searchString = '') => {
  const categoryId = getCategoryId(props);
  // Only show selected courses if no search is active AND (no category is specified OR categoryId is 'selected')
  // BUT NOT if categoryId is 'all'
  return !searchString.trim() && (categoryId === false || categoryId === 'selected') && categoryId !== 'all';
};

class Page_courses extends React.Component {
  static propTypes = {
    location: PropTypes.object.isRequired,
    history: PropTypes.object.isRequired,
    My: PropTypes.object.isRequired
  }

  state = {
    speGetCourses: {},
    speSelectedCourses: {},
    // to avoid blinking pagination
    amountOfPages: 1,
    ifCoursesAreLoading: false,
    searchString: '',
    // [claude comment] public folders whose name matches the search
    folderCards: []
  }

  componentDidMount = () => {
    // Initialize search string from URL on mount
    const urlSearchString = getSearchString(this.props);
    this.setState({ searchString: urlSearchString }, () => {
      this.apiGetCourses();
    });

    // Always fetch selected courses
    api.get.CourseApi.getSelectedCourses(
      (spe) => this.setState({ speSelectedCourses: spe }),
      {}
    );
  }

  componentWillUnmount = () => {
    clearTimeout(this.searchedTimeout);
  }

  componentDidUpdate = (prevProps) => {
    if (
      getCategoryId(prevProps) !== getCategoryId(this.props) ||
      getCurrentPage(prevProps) !== getCurrentPage(this.props) ||
      getSortBy(prevProps) !== getSortBy(this.props) ||
      getSearchString(prevProps) !== getSearchString(this.props)
    ) {
      // If search string changed in URL, update state
      const urlSearchString = getSearchString(this.props);
      if (urlSearchString !== this.state.searchString) {
        this.setState({ searchString: urlSearchString }, () => {
          this.apiGetCourses();
        });
      } else {
        this.apiGetCourses();
      }
    }
  }

  apiGetCourses = () => {
    // Don't fetch regular courses if we're showing selected courses
    if (isSelectedCategoryActive(this.props, this.state.searchString)) {
      return;
    }

    const searchString = this.state.searchString;
    this.apiGetFolders(searchString);
    api.get.CourseApi.getPublicCourses(
      (spe) => {
        if (spe.status === 'success') this.trackSearch(searchString, spe.payload.nOfAllCourses);
        // if there are already some courses
        if (this.state.speGetCourses.payload) {
          if (spe.status === 'success') {
            // otherwise the slower queries will be shown after when we've already entered some new query!
            if (this.state.searchString !== searchString) return;
            this.setState({ speGetCourses: spe, amountOfPages: spe.payload.amountOfPages, ifCoursesAreLoading: false });
          } else {
            this.setState({ ifCoursesAreLoading: true });
          }
        } else {
          if (spe.status === "success") {
            this.setState({ speGetCourses: spe, amountOfPages: spe.payload.amountOfPages });
          } else {
            this.setState({ speGetCourses: spe });
          }
        }
      },
      {
        pageSize: 16,
        pageNumber: getCurrentPage(this.props),
        sortBy: getSortBy(this.props),
        ...(getCategoryId(this.props) && getCategoryId(this.props) !== 'all' ?
          { courseCategoryId: getCategoryId(this.props) } :
          {}
        ),
        searchString
      }
    );
  }

  // [claude comment] recorded once the search string stays the same for 2 seconds, so typing doesn't record every prefix; once per search string, so paging through results doesn't record it again
  trackSearch = (searchString, nOfCourses) => {
    clearTimeout(this.searchedTimeout);
    if (!searchString.trim() || searchString === this.trackedSearchString) return;
    this.searchedTimeout = setTimeout(() => {
      if (this.state.searchString !== searchString) return;
      this.trackedSearchString = searchString;
      analytics.event('searched', { query: searchString.trim().slice(0, 200), nOfCourses, nOfFolders: this.state.folderCards.length });
    }, 2000);
  }

  apiGetFolders = (searchString) => {
    if (!searchString.trim()) {
      this.setState({ folderCards: [] });
    } else {
      api.get.CourseFolderApi.getPublicFolders(false, { searchString })
        .then((folderCards) => { if (this.state.searchString === searchString) this.setState({ folderCards }); })
        .catch(() => {});
    }
  }

  getUrlForNewPageNumber = (pageN) => {
    const newQuery = getQuery(this.props);
    newQuery.set('page', pageN);
    return this.props.location.pathname + '?' + newQuery.toString();
  }

  getUrlForNewSortBy = (sortBy) => {
    const newQuery = getQuery(this.props);
    newQuery.set('page', 1);
    newQuery.set('sortBy', sortBy);
    return this.props.location.pathname + '?' + newQuery.toString();
  }

  getCurrentCategoryName = (courseCategories) => {
    const currentCategoryId = getCategoryId(this.props);
    if (currentCategoryId === 'selected') {
      return 'Selected';
    } else if (currentCategoryId === 'all') {
      return 'All Courses';
    } else if (currentCategoryId) {
      return courseCategories.find((category) => category.id === currentCategoryId).name;
    } else {
      return 'Selected'; // Default to Selected when no category specified
    }
  }

  updateSearchString = (event) => {
    const searchString = event.target.value;
    this.setState({ searchString }, () => {
      // Update URL with search query
      const newQuery = getQuery(this.props);
      newQuery.set('page', 1); // Reset to first page when searching

      if (searchString.trim()) {
        newQuery.set('query', encodeURIComponent(searchString));
      } else {
        newQuery.delete('query');
      }

      const newUrl = this.props.location.pathname + '?' + newQuery.toString();
      this.props.history.push(newUrl);
    });
  }

  renderPagination = (className = '') =>
    <Pagination
      className={className}
      amountOfPages={this.state.amountOfPages}
      currentPage={getCurrentPage(this.props)}
      getUrlForNewPageNumber={this.getUrlForNewPageNumber}
    />

  renderSearchBar = (className = "") =>
    <div className={`search-bar ${className}`}>
      <Icon name="search"/>
      <input
        onChange={this.updateSearchString}
        onFocus={this.onFocus}
        onBlur={this.onBlur}
        value={this.state.searchString}
        type="search"

        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck="off"
      />
    </div>

  render = () =>
    <Main className={css.main}>
      <Loading spe={this.props.My.speCategories}>{({ courseCategoryGroups, courseCategories }) =>
        <div className="container standard-navigation_and_courses">
          <div className="left">
            {this.renderSearchBar("for-desktop")}
            <CourseCategories
              selectedCourseCategoryId={getCategoryId(this.props)}
              courseCategoryGroups={courseCategoryGroups}
              courseCategories={courseCategories}
              ifShowAmountOfCoursesInCategory={false}
              isSelectedCategoryActive={isSelectedCategoryActive(this.props, this.state.searchString)}
              showSelectedSection={true}
            />
          </div>

          <div className="right">
            <div className="title_and_sorting">
              <h1 className="title">{this.getCurrentCategoryName(courseCategories)}</h1>

              {!isSelectedCategoryActive(this.props, this.state.searchString) &&
                <SortBySelect
                  sortBy={getSortBy(this.props)}
                  getUrlForNewSortBy={this.getUrlForNewSortBy}
                />
              }
            </div>

            {this.renderSearchBar("for-mobile")}

            {isSelectedCategoryActive(this.props, this.state.searchString) ? (
              // Show selected courses in three sections
              <Loading spe={this.state.speSelectedCourses}>{({ regularLanguages, fancyAlphabetLanguages, funRareLanguages }) =>
                <>
                  <div className="page-description">
                    Hand-picked courses crafted with extra care and attention
                  </div>

                  <h1 className="title popular-title">Popular</h1>
                  <ListOfCourseCards
                    className="list-of-courses"
                    type="simple"
                    courseDtos={regularLanguages}
                  />

                  <h1 className="title fancy-alphabet-title">Fancy Alphabet</h1>
                  <ListOfCourseCards
                    className="list-of-courses fancy-alphabet-courses"
                    type="simple"
                    courseDtos={fancyAlphabetLanguages}
                  />

                  <h1 className="title fun-rare-title">Fun/Rare</h1>
                  <ListOfCourseCards
                    className="list-of-courses fun-rare-courses"
                    type="simple"
                    courseDtos={funRareLanguages}
                  />
                </>
              }</Loading>
            ) : (
              // Show regular paginated courses
              <>
                {
                  this.state.folderCards.length > 0 && getCurrentPage(this.props) === 1 &&
                  <section className="matching-folders">
                    <h2>Folders</h2>
                    <div className="folder-cards">
                      {this.state.folderCards.map((card) => <FolderCard key={card.folder.id} card={card}/>)}
                    </div>
                  </section>
                }
                {this.renderPagination("for-desktop")}
                <Loading className="list-of-courses-loading" spe={this.state.speGetCourses}>{({ onePageOfCourses }) =>
                  <ListOfCourseCards
                    className={`list-of-courses ${this.state.ifCoursesAreLoading ? '-loading' : ''}`}
                    type="simple"
                    courseDtos={onePageOfCourses}
                  />
                }</Loading>
                {this.renderPagination("for-mobile")}
              </>
            )}
          </div>
        </div>
      }</Loading>

      <Helmet>
        <title>Memcode | Courses</title>
        <meta name="description" content="Learn existing courses on programming, maths and physics, or create your own."/> :
      </Helmet>
    </Main>
}

export default withRouter(connect(
  (state) => ({
    My: state.global.My
  }),
)(Page_courses));
