// The layout is designed for a window of about 1790x1055. Smaller windows (a
// 13" laptop) show the whole UI smaller instead of cropping it, down to 80%.
const DESIGN_WIDTH = 1790;
const DESIGN_HEIGHT = 1055;
const MIN_SCALE = 0.8;

let scale = 1;

const computeScale = () => {
  // The outer size doesn't change with the browser's own zoom, so Cmd/Ctrl +/-
  // still works on top of this
  const width = window.outerWidth || window.innerWidth;
  const height = window.outerHeight || window.innerHeight;
  const fit = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);
  // steps of 5%, so the UI doesn't shimmer while the window is resized
  const stepped = Math.round(fit * 20) / 20;
  return Math.min(1, Math.max(MIN_SCALE, stepped));
};

const applyScale = () => {
  scale = computeScale();
  // read by `zoom` and --full-width in app.global.css
  document.documentElement.style.setProperty('--ui_scale', `${scale}`);
};

export const initUIScale = () => {
  applyScale();
  window.addEventListener('resize', applyScale);
};

// getBoundingClientRect() and window.innerHeight are in screen pixels, but CSS
// lengths are scaled: divide by this before using one as a CSS length
export const getUIScale = () => scale;
