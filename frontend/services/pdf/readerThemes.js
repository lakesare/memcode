// [claude comment] page colours of the reader's themes - sepia a warm cream, dusk memcode's dark theme (a shade lighter than the reader's surroundings, so the page stands out); with ifOwnColors an epub keeps its own text and box colours
const READER_THEMES = {
  paper: { name: 'Paper', background: 'rgb(255, 255, 255)', color: 'rgb(0, 0, 0)', ifOwnColors: true },
  sepia: { name: 'Sepia', background: 'rgb(246, 238, 224)', color: 'rgb(63, 46, 34)' },
  dusk:  { name: 'Dusk',  background: 'rgb(26, 29, 54)',    color: 'rgb(222, 224, 233)' }
};

export { READER_THEMES };
export default READER_THEMES;
