// [claude comment] page colours of the reader's themes - sepia a warm cream, dusk memcode's dark theme (a shade lighter than the reader's surroundings, so the page stands out)
const READER_THEMES = {
  paper: { name: 'Paper', background: 'rgb(255, 255, 255)', color: 'rgb(0, 0, 0)' },
  sepia: { name: 'Sepia', background: 'rgb(246, 238, 224)', color: 'rgb(63, 46, 34)' },
  dusk:  { name: 'Dusk',  background: 'rgb(26, 29, 54)',    color: 'rgb(222, 224, 233)' }
};

export { READER_THEMES };
export default READER_THEMES;
