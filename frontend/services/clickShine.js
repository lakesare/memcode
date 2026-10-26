// [claude comment] when each shine that's carried across pages (see resumeClickShine) started
const startedAt = {};

const SHINE_MS = 600;

const play = (component, stateKey) => {
  clearTimeout(component[`${stateKey}Timeout`]);
  component.setState({ [stateKey]: false }, () => requestAnimationFrame(() => {
    component.setState({ [stateKey]: true });
    component[`${stateKey}Timeout`] = setTimeout(() => component.setState({ [stateKey]: false }), SHINE_MS);
  }));
};

// [claude comment] plays the shine of css/clickShine.scss on a component's element, so a click visibly happened (the meresei logo's shine) - component.state[stateKey] is true while it plays; it's taken off first, so a second click starts it again; with sharedKey, a page that opens because of the click picks it up (resumeClickShine)
const clickShine = (component, stateKey, sharedKey) => {
  if (sharedKey) startedAt[sharedKey] = Date.now();
  play(component, stateKey);
};

// [claude comment] for componentDidMount of an element that is made anew on every page (the header's): a shine started on the page before goes on here
const resumeClickShine = (component, stateKey, sharedKey) => {
  if (startedAt[sharedKey] && Date.now() - startedAt[sharedKey] < SHINE_MS) play(component, stateKey);
};

export { resumeClickShine };
export default clickShine;
