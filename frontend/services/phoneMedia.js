// [claude comment] the screen width below which the folder tabs become a folder picker (FolderTabs) and nested folders show as sections (the user page)
const query = '(max-width: 600px)';

const ifPhone = () => window.matchMedia(query).matches;

// [claude comment] (onChange) => unsubscribe
const subscribe = (onChange) => {
  const media = window.matchMedia(query);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

export default { ifPhone, subscribe };
