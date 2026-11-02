/* exported iconAnimation */

const MARKER_COLORS = { saved: 'rgb(33, 165, 130)', failed: 'rgb(217, 83, 79)', waiting: 'rgb(170, 160, 247)' };
const RIPPLE_LIFE = 700;

const easeOutCubic = (p) => 1 - (1 - p) ** 3;
const easeOutBack  = (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2;
const easeInBack   = (p) => 2.70158 * p ** 3 - 1.70158 * p ** 2;
const easeInOut    = (p) => p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
const progress     = (t, start, duration) => Math.min(1, Math.max(0, (t - start) / duration));

// [claude comment] loaded with fetch, not new Image() - Chrome runs the background in a service worker, which has no DOM
const iconImages = { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 96: 'icons/icon-96.png' };
const iconImagesLoaded = Promise.all(Object.keys(iconImages).map(async (size) => {
  const response = await fetch(browser.runtime.getURL(iconImages[size]));
  iconImages[size] = await createImageBitmap(await response.blob());
}));

const iconCanvases = {};

const canvasesOf = (size) => {
  if (!iconCanvases[size]) {
    const source = size <= 16 ? iconImages[16] : size <= 32 ? iconImages[32] : iconImages[96];
    const texture = new OffscreenCanvas(size, size).getContext('2d');
    texture.imageSmoothingQuality = 'high';
    texture.drawImage(source, 0, 0, size, size);
    iconCanvases[size] = {
      texture: texture.getImageData(0, 0, size, size),
      water:   new OffscreenCanvas(size, size).getContext('2d'),
      icon:    new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })
    };
  }
  return iconCanvases[size];
};

const shadeWater = ({ data: source }, size, { ripples, shine }) => {
  const out = new ImageData(size, size);
  const center = size / 2;
  const ringWidth = size * 0.1;
  const shineX = shine === null ? null : (-0.3 + 1.6 * easeInOut(shine)) * size;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x + 0.5 - center;
      const dy = y + 0.5 - center;
      const r = Math.max(Math.hypot(dx, dy), 0.001);
      let push = 0;
      let light = 0;
      ripples.forEach(({ radius, strength }) => {
        const u = (r - radius * size) / ringWidth;
        const bell = strength * Math.exp(-u * u);
        push += u * bell;
        light += bell;
      });
      let sx = x - dx / r * push * size * 0.06;
      let sy = y - dy / r * push * size * 0.06;
      if (Math.hypot(sx + 0.5 - center, sy + 0.5 - center) > center - 1.5) { sx = x; sy = y; }
      const x0 = Math.min(Math.floor(sx), size - 2);
      const y0 = Math.min(Math.floor(sy), size - 2);
      const fx = sx - x0;
      const fy = sy - y0;
      const topLeft = (y0 * size + x0) * 4;
      const bottomLeft = topLeft + size * 4;
      const i = (y * size + x) * 4;
      for (let k = 0; k < 4; k += 1) {
        let value = (source[topLeft + k] * (1 - fx) + source[topLeft + 4 + k] * fx) * (1 - fy) + (source[bottomLeft + k] * (1 - fx) + source[bottomLeft + 4 + k] * fx) * fy;
        if (k < 3) {
          value += (255 - value) * Math.min(1, light * 0.8);
          if (shineX !== null) value += (255 - value) * 0.7 * Math.exp(-(((x - shineX) / (size * 0.12)) ** 2));
        }
        out.data[i + k] = value;
      }
    }
  }
  return out;
};

const drawMarker = (ctx, size, { kind, pop, stroke }) => {
  if (pop < 0.01) return;
  const r = size * 0.27 * pop;
  const cx = size * 0.715;
  const cy = size * 0.715;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx, cy, r + size * 0.07 * pop, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = MARKER_COLORS[kind];
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  ctx.fill();
  ctx.translate(cx, cy);
  ctx.scale(r, r);
  ctx.fillStyle = ctx.strokeStyle = kind === 'waiting' ? '#1f2340' : '#fff';
  ctx.lineWidth = 0.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (kind === 'saved') {
    ctx.setLineDash([1.3 * stroke, 2]);
    ctx.moveTo(-0.45, 0.02);
    ctx.lineTo(-0.13, 0.33);
    ctx.lineTo(0.45, -0.3);
    ctx.stroke();
  } else if (kind === 'failed') {
    ctx.moveTo(0, -0.48);
    ctx.lineTo(0, 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0.44, 0.15, 0, 2 * Math.PI);
    ctx.fill();
  } else {
    [-0.42, 0, 0.42].forEach((x) => {
      ctx.moveTo(x + 0.13, 0);
      ctx.arc(x, 0, 0.13, 0, 2 * Math.PI);
    });
    ctx.fill();
  }
  ctx.restore();
};

const drawIcon = (size, look) => {
  const { texture, water, icon } = canvasesOf(size);
  water.putImageData(shadeWater(texture, size, look), 0, 0);
  icon.clearRect(0, 0, size, size);
  icon.save();
  icon.translate(size / 2 + look.shiftX * size, size / 2);
  icon.scale(look.scale, look.scale);
  icon.drawImage(water.canvas, -size / 2, -size / 2);
  icon.restore();
  if (look.marker) drawMarker(icon, size, look.marker);
  return icon.getImageData(0, 0, size, size);
};

// [claude comment] the toolbar icon (and the popup's) acting out a save: 'saved' presses the water in, splashes two ripples out of it, sweeps memcode's click-shine across and pops in a green check; 'failed' shakes it and pops in a red "!"; 'waiting' (for a login) pops in a purple "…"; 'removed' (or null) pops the mark away - onFrame(render) is called on every frame, render(size) gives that frame's ImageData
const iconAnimation = (onFrame) => {
  const ifReducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let state = null;
  let savedAt = -Infinity;
  let shakeAt = -Infinity;
  let marker = null;
  let markerAt = -Infinity;
  let markerOutAt = Infinity;
  let busyUntil = -Infinity;
  let timer = null;

  const lookAt = (t) => {
    const sinceSaved = t - savedAt;
    const sinceShake = t - shakeAt;
    return {
      ripples: [70, 220]
        .map((delay) => (sinceSaved - delay) / RIPPLE_LIFE)
        .filter((p) => p >= 0 && p < 1)
        .map((p) => ({ radius: 0.62 * easeOutCubic(p), strength: 0.9 * (1 - p) ** 1.5 })),
      shine:  sinceSaved >= 60 && sinceSaved < 510 ? (sinceSaved - 60) / 450 : null,
      scale:  sinceSaved < 600 ? 1 - 0.24 * Math.exp(-sinceSaved / 120) * Math.sin(Math.PI * sinceSaved / 170) : 1,
      shiftX: sinceShake < 600 ? 0.1 * Math.exp(-sinceShake / 150) * Math.sin(2 * Math.PI * sinceShake / 120) : 0,
      marker: marker && {
        kind:   marker,
        pop:    easeOutBack(progress(t, markerAt, 320)) * (1 - easeInBack(progress(t, markerOutAt, 240))),
        stroke: easeOutCubic(progress(t, markerAt + 90, 260))
      }
    };
  };

  const tick = async () => {
    await iconImagesLoaded;
    const t = performance.now();
    const look = lookAt(t);
    onFrame((size) => drawIcon(size, look));
    timer = t < busyUntil ? setTimeout(tick, 33) : null;
  };

  const show = (next) => {
    if (next === state) return;
    const t = performance.now();
    if (next === 'removed' || next === null) {
      markerOutAt = ifReducedMotion ? -Infinity : t;
    } else {
      marker = next;
      markerAt = ifReducedMotion ? -Infinity : next === 'saved' ? t + 110 : t;
      markerOutAt = Infinity;
      if (next === 'saved' && !ifReducedMotion) savedAt = t;
      if (next === 'failed' && !ifReducedMotion) shakeAt = t;
    }
    busyUntil = t + 900;
    state = next;
    if (!timer) timer = setTimeout(tick, 0);
  };

  const stop = () => {
    clearTimeout(timer);
    timer = null;
  };

  return { show, stop };
};
