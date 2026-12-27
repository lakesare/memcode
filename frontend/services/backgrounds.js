const presets = {
  dark:   { label: 'Waterfall',  url: '/backgrounds/waterfall.mp4' },
  bright: { label: 'Beach café', url: '/backgrounds/beach-cafe.webp' }
};
const presetUrls = Object.values(presets).map((preset) => preset.url);

const presetOf = (theme) => (theme === 'bright' ? presets.bright : presets.dark);

const shownBackground = (Settings) => (
  presetUrls.includes(Settings.backgroundImage) ?
    presetOf(Settings.theme).url :
    Settings.backgroundImage
);

export { presetUrls, presetOf, shownBackground };
