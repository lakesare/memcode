// [claude comment] plays the shine of css/clickShine.scss on a component's element, so a click visibly happened (the meresei logo's shine) - component.state[stateKey] is true while it plays; it's taken off first, so a second click starts it again
const clickShine = (component, stateKey) => {
  clearTimeout(component[`${stateKey}Timeout`]);
  component.setState({ [stateKey]: false }, () => requestAnimationFrame(() => {
    component.setState({ [stateKey]: true });
    component[`${stateKey}Timeout`] = setTimeout(() => component.setState({ [stateKey]: false }), 600);
  }));
};

export default clickShine;
