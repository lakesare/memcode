const namespace = 'global.settings';

const UPDATE_SETTING = `${namespace}.UPDATE_SETTING`;

// Helper function for parsing localStorage values
const parsePinnedCourseIdsFromLS = (pinnedCourseIds) => {
  return pinnedCourseIds ? JSON.parse(pinnedCourseIds) : [];
};

// [claude comment] recomputes from localStorage (not just the value passed in) since the editor theme also depends on the theme setting - the bright theme always has bright flashcards, the dark theme has whichever the user picked
const applyEditorThemeClass = () => {
  const theme = localStorage.getItem('theme') || 'dark';
  const editorTheme = localStorage.getItem('editorTheme');
  document.body.classList.toggle('-bright-editor-theme', theme === 'bright' || editorTheme === 'bright');
};

// Side effect functions for DOM manipulation
const sideEffects = {
  theme: (theme) => {
    const bodyEl = document.body;
    if (theme === 'bright') {
      bodyEl.classList.add("-bright-theme");
    } else {
      bodyEl.classList.remove("-bright-theme");
    }
    applyEditorThemeClass();
  },

  editorTheme: () => {
    applyEditorThemeClass();
  },

  hideSocialButtons: (hideSocialButtons) => {
    const bodyEl = document.body;
    if (hideSocialButtons) {
      bodyEl.classList.add('-hideSocialButtons');
    } else {
      bodyEl.classList.remove('-hideSocialButtons');
    }
  }
};

// Initial state loaded from localStorage
const initialState = {
  flashcardOrder: localStorage.getItem('flashcardOrder') === 'false' ? false : true,
  ifMonospace: localStorage.getItem('ifMonospace') === 'true' ? true : false,
  pinnedCourseIds: parsePinnedCourseIdsFromLS(localStorage.getItem('pinnedCourseIds')),
  backgroundImage:
    (localStorage.getItem('backgroundImage') &&
    localStorage.getItem('backgroundImage') !== 'false') ?
      localStorage.getItem('backgroundImage') : false,
  // [claude comment] signed-out visitors (test drives) don't know the answers yet, so they click to reveal them unless they chose typing
  clozeDeletionMode:
    localStorage.getItem('clozeDeletionMode') ? (localStorage.getItem('clozeDeletionMode') === "clicking" ? "clicking" : "typing") :
    localStorage.getItem('jwt') ? "typing" : "clicking",
  theme: localStorage.getItem('theme') || 'dark',
  editorTheme: localStorage.getItem('editorTheme') === 'bright' ? 'bright' : 'followTheme',
  hideSocialButtons: localStorage.getItem('hideSocialButtons') === 'true' ? true : false,
  // [claude comment] the course folder reviews and the header's course list are narrowed to - set with "Focus on" in the folders menu of the user page
  focusedFolderId: (() => {
    const parsed = parseInt(localStorage.getItem('focusedFolderId'), 10);
    return isNaN(parsed) ? null : parsed;
  })(),
  // [claude comment] the one course reviews and the header's course list are narrowed to - set with "Focus" in the course's menu; replaces focusedFolderId while set
  focusedCourseId: (() => {
    const parsed = parseInt(localStorage.getItem('focusedCourseId'), 10);
    return isNaN(parsed) ? null : parsed;
  })()
};

// Reducer
const reducer = (state = initialState, action) => {
  switch (action.type) {
    case UPDATE_SETTING: {
      const { key, value } = action.payload;
      return { ...state, [key]: value };
    }
    default:
      return state;
  }
};

// Action creators
const getActions = (dispatch) => ({
  updateSetting: (key, value) => {
    // Handle special cases for localStorage serialization
    let storageValue = value;
    if (key === 'pinnedCourseIds') {
      storageValue = JSON.stringify(value);
    }

    // Persist to localStorage
    localStorage.setItem(key, storageValue);

    // Apply side effects if any
    if (sideEffects[key]) {
      sideEffects[key](value);
    }

    // Dispatch Redux action
    dispatch({ type: UPDATE_SETTING, payload: { key, value } });
  },

  // Convenience methods for common operations
  toggleSetting: (key, currentValue) => {
    const actions = getActions(dispatch);
    actions.updateSetting(key, !currentValue);
  },

  addPinnedCourse: (courseId, currentIds) => {
    const safeCurrentIds = Array.isArray(currentIds) ? currentIds : [];
    const newIds = [...safeCurrentIds, courseId];

    // Persist to localStorage
    localStorage.setItem('pinnedCourseIds', JSON.stringify(newIds));

    // Dispatch Redux action
    dispatch({ type: UPDATE_SETTING, payload: { key: 'pinnedCourseIds', value: newIds } });
  },

  removePinnedCourse: (courseId, currentIds) => {
    const safeCurrentIds = Array.isArray(currentIds) ? currentIds : [];
    const newIds = safeCurrentIds.filter(id => id !== courseId);

    // Persist to localStorage
    localStorage.setItem('pinnedCourseIds', JSON.stringify(newIds));

    // Dispatch Redux action
    dispatch({ type: UPDATE_SETTING, payload: { key: 'pinnedCourseIds', value: newIds } });
  }
});

// Initialize side effects on app start
const initializeSideEffects = (settings) => {
  Object.keys(sideEffects).forEach(key => {
    if (settings[key] !== undefined) {
      sideEffects[key](settings[key]);
    }
  });
};

// Selectors
const selectors = {};

export default { reducer, getActions, selectors, initializeSideEffects };
