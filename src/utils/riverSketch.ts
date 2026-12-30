// Generative sketch: a river of thin lines that streams around the content placed on top of it: letters of the text and
// elements marked with data-river-obstacle. Portrait made of the same flowing lines is drawn in place
// of the element marked with data-river-portrait.

import { createRiverPortrait, drawPortraitSilhouette, type RiverPortrait } from './riverPortrait';

type RiverOptions = {
  // Shares have to add up to 1
  colors: { color: string; width: number; share: number }[];
  areaPerParticle: number;
  maxParticles: number;
  maxPixelRatio: number;
  // Distance from the letters that stays empty and distance where the river does not feel them anymore
  clearance: number;
  influence: number;
  // How fast the time goes and how visible the lines are, "awake" is while the mouse is stirring the river
  idle: { timeScale: number; opacity: number };
  awake: { timeScale: number; opacity: number };
  // Falls back to idle when the mouse does not move for this long
  sleepAfterSeconds: number;
};

// Trail is drawn in a few pieces, each more transparent towards the tail
const TRAIL_OPACITIES = [0.95, 0.6, 0.32, 0.13];
const TRAIL_POINTS = 28;
const TRAIL_POINT_INTERVAL_SECONDS = 0.045;

const MIN_LIFE_SECONDS = 3;
const MAX_LIFE_SECONDS = 9;
const MAX_FRAME_SECONDS = 0.05;
const WARM_UP_SECONDS = 3;

const RIVER_SPEED = 38;
const MAX_SPEED = 150;
const HOVER_SPEED_MULTIPLIER = 1.7;
const DISTANCE_CELL_SIZE = 3;
const DISTANCE_SMOOTHING_PASSES = 6;

const WHIRL_RADIUS = 62;
const WHIRL_STRENGTH = 13000;

const PORTRAIT_REVEAL_SECONDS = 3.5;
// How much closer to the portrait than to the text the river can get
const PORTRAIT_INSET = 14;
// Every contour is a bundle of thin strands that sway around it, dashes make them flow
const PORTRAIT_STRANDS = [
  { color: '#e8f1f5', width: 1.5, opacity: 0.9, sway: 0.35, dash: [] },
  { color: '#8fc3d6', width: 1.1, opacity: 0.85, sway: 1.5, dash: [34, 22] },
  { color: '#5b93b3', width: 1, opacity: 0.8, sway: 2.4, dash: [22, 30] },
];
const PORTRAIT_FLOW_SPEED = 30;
const PORTRAIT_TWIST = 0.5;
// Reflections of the river in the sunglasses
const LENS_LINE_DISTANCE = 3.6;
const LENS_COLORS = ['#1989ac', '#7cc7dc', '#1989ac', '#ffb901', '#5b93b3'];

type Particle = {
  x: number;
  y: number;
  // Seconds left, after that the trail gets shorter until it disappears
  life: number;
  // Flat list of x and y, newest first
  trail: number[];
};

const createParticle = (): Particle => ({
  x: 0, y: 0, life: 0, trail: [],
});

const smoothstep = (value: number) => {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
};

// Draws the content exactly where the browser has rendered it
const drawContent = (context: CanvasRenderingContext2D, contentElement: HTMLElement, origin: DOMRect) => {
  const portraitElement = contentElement.querySelector('[data-river-portrait]');
  if (portraitElement) drawPortraitSilhouette(context, portraitElement.getBoundingClientRect(), origin, PORTRAIT_INSET);

  contentElement.querySelectorAll('[data-river-obstacle]').forEach((element) => {
    const rect = element.getBoundingClientRect();
    const radius = Math.min(parseFloat(getComputedStyle(element).borderRadius) || 0, rect.width / 2, rect.height / 2);
    context.beginPath();
    context.roundRect(rect.left - origin.left, rect.top - origin.top, rect.width, rect.height, radius);
    context.fill();
  });

  const walker = document.createTreeWalker(contentElement, NodeFilter.SHOW_TEXT);
  const range = document.createRange();

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const style = getComputedStyle(node.parentElement!);
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    // Letter by letter, so that line wrapping and letter spacing do not matter
    for (let i = 0; i < node.data.length; i += 1) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const rect = range.getBoundingClientRect();
      // Hidden text has no size
      if (rect.width) {
        const { fontBoundingBoxAscent, fontBoundingBoxDescent } = context.measureText(node.data[i]);
        const baseline = rect.top + (rect.height - fontBoundingBoxAscent - fontBoundingBoxDescent) / 2 + fontBoundingBoxAscent;
        context.fillText(node.data[i], rect.left - origin.left, baseline - origin.top);
      }
    }
  }
};

// Distance to the closest letter for every cell of the grid, two pass chamfer transform
const createDistanceField = (contentElement: HTMLElement, origin: DOMRect) => {
  const columns = Math.ceil(origin.width / DISTANCE_CELL_SIZE) + 1;
  const rows = Math.ceil(origin.height / DISTANCE_CELL_SIZE) + 1;
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.scale(1 / DISTANCE_CELL_SIZE, 1 / DISTANCE_CELL_SIZE);
  drawContent(context, contentElement, origin);

  const { data } = context.getImageData(0, 0, columns, rows);
  const distances = new Float32Array(columns * rows);
  for (let i = 0; i < distances.length; i += 1) distances[i] = data[i * 4 + 3] > 60 ? 0 : 1e6;

  const relax = (column: number, row: number, direction: 1 | -1) => {
    const index = row * columns + column;
    const check = (dx: number, dy: number, cost: number) => {
      const x = column + dx;
      const y = row + dy;
      if (x < 0 || y < 0 || x >= columns || y >= rows) return;
      distances[index] = Math.min(distances[index], distances[y * columns + x] + cost * DISTANCE_CELL_SIZE);
    };
    check(-direction, 0, 1);
    check(0, -direction, 1);
    check(-direction, -direction, Math.SQRT2);
    check(direction, -direction, Math.SQRT2);
  };
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) relax(column, row, 1);
  for (let row = rows - 1; row >= 0; row -= 1) for (let column = columns - 1; column >= 0; column -= 1) relax(column, row, -1);

  // Evens out corners of the letters, so that lines around them are calm
  for (let pass = 0; pass < DISTANCE_SMOOTHING_PASSES; pass += 1) {
    const previous = distances.slice();
    for (let row = 1; row < rows - 1; row += 1) {
      for (let column = 1; column < columns - 1; column += 1) {
        const index = row * columns + column;
        distances[index] = (previous[index] * 2 + previous[index - 1] + previous[index + 1]
          + previous[index - columns] + previous[index + columns]) / 6;
      }
    }
  }

  // Interpolated between the cells, otherwise lines would be jagged
  return (x: number, y: number) => {
    const gridX = Math.max(0, Math.min(columns - 1.001, x / DISTANCE_CELL_SIZE));
    const gridY = Math.max(0, Math.min(rows - 1.001, y / DISTANCE_CELL_SIZE));
    const column = Math.floor(gridX);
    const row = Math.floor(gridY);
    const fractionX = gridX - column;
    const fractionY = gridY - row;
    const index = row * columns + column;
    const top = distances[index] * (1 - fractionX) + distances[index + 1] * fractionX;
    const bottom = distances[index + columns] * (1 - fractionX) + distances[index + columns + 1] * fractionX;
    return top * (1 - fractionY) + bottom * fractionY;
  };
};

const startRiverSketch = (
  container: HTMLElement,
  canvas: HTMLCanvasElement,
  contentElement: HTMLElement,
  options: RiverOptions,
) => {
  const context = canvas.getContext('2d');
  if (!context) return () => {};

  const isMotionReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let width = 0;
  let height = 0;
  let getDistance: (x: number, y: number) => number = () => Infinity;
  const portraitElement = contentElement.querySelector<HTMLElement>('[data-river-portrait]');
  let groups: Particle[][] = [];
  let portrait: RiverPortrait | null = null;
  let portraitReveal = 0;
  let isPortraitVisible = false;
  let time = 40;
  let sinceTrailPoint = 0;
  let frame = 0;
  let lastTimestamp: number | null = null;
  let isVisible = false;
  let isDisposed = false;

  // Everything related to the mouse is eased, so that the river never jumps
  const mouse = {
    x: 0, y: 0, targetX: 0, targetY: 0, isOver: false, presence: 0, spin: 1, targetSpin: 1, stillSeconds: 0,
  };

  const mixByPresence = (idle: number, awake: number) => idle + (awake - idle) * mouse.presence;

  const getStream = (x: number, y: number) => {
    const waves = Math.sin(x * 0.0071 + y * 0.0043 + time * 0.13) * 2100
      + Math.sin(x * -0.0052 + y * 0.0127 + time * 0.09 + 2) * 1500
      + Math.sin(x * 0.0163 + y * -0.0094 - time * 0.17 + 4) * 700;
    const river = (y - height / 2) * RIVER_SPEED;

    let whirl = 0;
    if (mouse.presence > 0.01) {
      const distanceSquared = (x - mouse.x) ** 2 + (y - mouse.y) ** 2;
      whirl = Math.exp(-distanceSquared / (2 * WHIRL_RADIUS ** 2)) * WHIRL_STRENGTH * mouse.presence * mouse.spin;
    }

    return (river + waves + whirl) * smoothstep((getDistance(x, y) - options.clearance) / options.influence);
  };

  const getVelocity = (x: number, y: number) => {
    const step = 1.5;
    let velocityX = (getStream(x, y + step) - getStream(x, y - step)) / (2 * step);
    let velocityY = -(getStream(x + step, y) - getStream(x - step, y)) / (2 * step);
    const speed = Math.hypot(velocityX, velocityY);
    // Approaches the maximum gradually
    const limited = MAX_SPEED * Math.tanh(speed / MAX_SPEED);
    const multiplier = (speed ? limited / speed : 0) * (1 + (HOVER_SPEED_MULTIPLIER - 1) * mouse.presence);
    velocityX *= multiplier;
    velocityY *= multiplier;
    return { x: velocityX, y: velocityY };
  };

  const respawn = (particle: Particle) => {
    particle.trail = [];
    particle.life = MIN_LIFE_SECONDS + Math.random() * (MAX_LIFE_SECONDS - MIN_LIFE_SECONDS);
    for (let attempt = 0; attempt < 8; attempt += 1) {
      particle.x = Math.random() * (width + 60) - 40;
      particle.y = Math.random() * height;
      if (getDistance(particle.x, particle.y) > options.clearance + 3) return;
    }
    particle.life = 0;
  };

  const move = (particle: Particle, dt: number) => {
    const start = getVelocity(particle.x, particle.y);
    const middle = getVelocity(particle.x + (start.x * dt) / 2, particle.y + (start.y * dt) / 2);
    particle.x += middle.x * dt;
    particle.y += middle.y * dt;
    return Math.hypot(middle.x, middle.y);
  };

  const updateTrail = (particle: Particle) => {
    if (particle.life > 0) {
      particle.trail.unshift(particle.x, particle.y);
      if (particle.trail.length > TRAIL_POINTS * 2) particle.trail.length = TRAIL_POINTS * 2;
    } else if (particle.trail.length > 2) {
      particle.trail.length -= 2;
    } else {
      respawn(particle);
    }
  };

  const update = (realDt: number) => {
    const ease = 1 - Math.exp(-realDt * 5);
    mouse.stillSeconds += realDt;
    const isStirring = mouse.isOver && mouse.stillSeconds < options.sleepAfterSeconds;
    mouse.x += (mouse.targetX - mouse.x) * ease;
    mouse.y += (mouse.targetY - mouse.y) * ease;
    mouse.spin += (mouse.targetSpin - mouse.spin) * ease * 0.5;
    mouse.presence += ((isStirring ? 1 : 0) - mouse.presence) * ease * 0.6;

    const dt = realDt * mixByPresence(options.idle.timeScale, options.awake.timeScale);
    time += dt;

    sinceTrailPoint += dt;
    const isTrailPointDue = sinceTrailPoint >= TRAIL_POINT_INTERVAL_SECONDS;
    if (isTrailPointDue) sinceTrailPoint = 0;

    groups.forEach((particles) => particles.forEach((particle) => {
      particle.life -= dt;
      if (particle.life > 0) {
        const speed = move(particle, dt);
        const isOutside = particle.x < -60 || particle.x > width + 60 || particle.y < -60 || particle.y > height + 60;
        const isStuck = speed < 3;
        if (isOutside || isStuck || getDistance(particle.x, particle.y) < options.clearance) particle.life = 0;
      }

      if (isTrailPointDue) updateTrail(particle);
    }));
  };

  // Contour points where the water has carried them at the moment
  const getFlowingPoints = (points: number[], sway: number, seed: number) => {
    const result: number[] = [];
    const count = points.length / 2;
    for (let i = 0; i < count; i += 1) {
      const along = i / count;
      const index = i * 2;
      // Direction across the line
      const before = Math.max(0, index - 2);
      const after = Math.min(points.length - 2, index + 2);
      const alongX = points[after] - points[before];
      const alongY = points[after + 1] - points[before + 1];
      const length = Math.hypot(alongX, alongY) || 1;
      const offset = Math.sin(i * 0.17 + time * 1.1 + seed) * sway;
      let x = points[index] - (alongY / length) * offset;
      let y = points[index + 1] + (alongX / length) * offset;

      // Comes with the river from the left and settles into its place
      const away = 1 - smoothstep(portraitReveal * 1.5 - along * 0.5);
      x -= away * (130 + seed * 8);
      y += Math.sin(along * 5 + time * 0.9 + seed) * 34 * away;

      if (mouse.presence > 0.01) {
        const deltaX = x - mouse.x;
        const deltaY = y - mouse.y;
        const amount = Math.exp(-(deltaX ** 2 + deltaY ** 2) / (2 * (WHIRL_RADIUS * 0.6) ** 2));
        const angle = amount * PORTRAIT_TWIST * mouse.presence * mouse.spin;
        x = mouse.x + deltaX * Math.cos(angle) - deltaY * Math.sin(angle);
        y = mouse.y + deltaX * Math.sin(angle) + deltaY * Math.cos(angle);
      }
      result.push(x, y);
    }
    return result;
  };

  const tracePoints = (points: number[]) => {
    context.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) context.lineTo(points[i], points[i + 1]);
  };

  const drawLens = (points: number[]) => {
    const xs = points.filter((_, i) => i % 2 === 0);
    const ys = points.filter((_, i) => i % 2 === 1);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const bottom = Math.max(...ys);

    context.save();
    context.beginPath();
    tracePoints(points);
    context.closePath();
    context.clip();
    context.lineWidth = 1.5;
    context.setLineDash([16, 7]);
    let line = 0;
    for (let y = Math.min(...ys) - 6; y < bottom + 8; y += LENS_LINE_DISTANCE) {
      context.strokeStyle = LENS_COLORS[line % LENS_COLORS.length];
      context.lineDashOffset = -time * (20 + (line % 3) * 9) - line * 11;
      context.beginPath();
      for (let x = left - 4; x <= right + 4; x += 4) {
        const waveY = y + Math.sin(x * 0.11 + time * 1.6 + line * 0.35) * 2.4 - (x - left) * 0.12;
        if (x === left - 4) context.moveTo(x, waveY);
        else context.lineTo(x, waveY);
      }
      context.stroke();
      line += 1;
    }
    context.restore();
  };

  const drawPortrait = ({ contours }: RiverPortrait) => {
    const appeared = smoothstep(portraitReveal * 2.2);
    context.lineCap = 'round';

    context.globalAlpha = smoothstep((portraitReveal - 0.55) / 0.45);
    contours.forEach(({ points, isLens }) => {
      if (isLens) drawLens(getFlowingPoints(points, 0, 0));
    });

    // From the back to the front
    for (let strand = PORTRAIT_STRANDS.length - 1; strand >= 0; strand -= 1) {
      const {
        color, width: strandWidth, opacity, sway, dash,
      } = PORTRAIT_STRANDS[strand];
      context.strokeStyle = color;
      context.globalAlpha = opacity * appeared;
      context.setLineDash(dash);
      context.lineDashOffset = -time * PORTRAIT_FLOW_SPEED;
      contours.forEach(({ points, weight }, index) => {
        context.lineWidth = strandWidth * weight;
        context.beginPath();
        tracePoints(getFlowingPoints(points, sway * weight, strand * 2 + index * 0.3));
        context.stroke();
      });
    }
    context.setLineDash([]);
    context.lineCap = 'butt';
  };

  const draw = () => {
    context.clearRect(0, 0, width, height);
    context.lineJoin = 'round';
    const visibility = mixByPresence(options.idle.opacity, options.awake.opacity);
    const pointsPerPiece = TRAIL_POINTS / TRAIL_OPACITIES.length;

    groups.forEach((particles, groupIndex) => {
      context.strokeStyle = options.colors[groupIndex].color;
      context.lineWidth = options.colors[groupIndex].width;

      TRAIL_OPACITIES.forEach((opacity, pieceIndex) => {
        context.globalAlpha = opacity * visibility;
        context.beginPath();
        particles.forEach(({
          x, y, life, trail,
        }) => {
          const first = pieceIndex * pointsPerPiece;
          const last = Math.min(first + pointsPerPiece, trail.length / 2 - 1);
          if (last <= first) return;
          if (pieceIndex === 0 && life > 0) {
            context.moveTo(x, y);
            context.lineTo(trail[0], trail[1]);
          } else {
            context.moveTo(trail[first * 2], trail[first * 2 + 1]);
          }
          for (let point = first + 1; point <= last; point += 1) context.lineTo(trail[point * 2], trail[point * 2 + 1]);
        });
        context.stroke();
      });
    });
    if (portrait) drawPortrait(portrait);
    context.globalAlpha = 1;
  };

  const tick = (timestamp: number) => {
    const dt = Math.min((timestamp - (lastTimestamp ?? timestamp)) / 1000, MAX_FRAME_SECONDS);
    lastTimestamp = timestamp;
    if (isPortraitVisible) portraitReveal = Math.min(1, portraitReveal + dt / PORTRAIT_REVEAL_SECONDS);
    update(dt);
    draw();
    frame = requestAnimationFrame(tick);
  };

  const updateRunning = () => {
    cancelAnimationFrame(frame);
    lastTimestamp = null;
    if (isVisible && !isMotionReduced && !isDisposed && width) frame = requestAnimationFrame(tick);
  };

  const setUp = () => {
    if (isDisposed) return;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = rect.width;
    height = rect.height;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, options.maxPixelRatio);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    getDistance = createDistanceField(contentElement, rect);

    if (portraitElement) {
      portrait = createRiverPortrait(portraitElement.getBoundingClientRect(), rect);
      if (isMotionReduced) portraitReveal = 1;
      // Hides the regular photo
      portraitElement.dataset.riverDrawn = '';
    }

    // Only the area where the river can flow counts, otherwise it would get too crowded around large content
    let samples = 0;
    let freeSamples = 0;
    for (let x = 10; x < width; x += 20) {
      for (let y = 10; y < height; y += 20) {
        samples += 1;
        if (getDistance(x, y) > options.clearance) freeSamples += 1;
      }
    }
    const freeArea = width * height * (freeSamples / samples);
    const count = Math.min(freeArea / options.areaPerParticle, options.maxParticles);
    groups = options.colors.map(({ share }) => Array.from({ length: Math.round(count * share) }, createParticle));
    groups.forEach((particles) => particles.forEach((particle) => {
      respawn(particle);
      // Different ages from the start, so that they do not all disappear together
      particle.life *= Math.random();
    }));

    // Start with a river that is already flowing
    const warmUpSteps = WARM_UP_SECONDS / options.idle.timeScale / TRAIL_POINT_INTERVAL_SECONDS;
    for (let step = 0; step < warmUpSteps; step += 1) update(TRAIL_POINT_INTERVAL_SECONDS);
    draw();
    updateRunning();
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    const rect = container.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (!mouse.isOver && mouse.presence < 0.05) {
      mouse.x = x;
      mouse.y = y;
    }
    // Whirl turns the way it was stirred
    if (Math.abs(x - mouse.targetX) > 2) mouse.targetSpin = x > mouse.targetX ? 1 : -1;
    mouse.targetX = x;
    mouse.targetY = y;
    mouse.isOver = true;
    mouse.stillSeconds = 0;
  };

  const handlePointerLeave = () => {
    mouse.isOver = false;
  };

  const resizeObserver = new ResizeObserver(() => {
    const rect = container.getBoundingClientRect();
    if (Math.round(rect.width) !== Math.round(width) || Math.round(rect.height) !== Math.round(height)) setUp();
  });
  const visibilityObserver = new IntersectionObserver((entries) => {
    isVisible = entries[entries.length - 1].isIntersecting;
    // Emerges again every time
    if (!isVisible && !isMotionReduced) portraitReveal = 0;
    updateRunning();
  });

  const portraitObserver = new IntersectionObserver((entries) => {
    isPortraitVisible = entries[entries.length - 1].isIntersecting;
  }, { threshold: 0.6 });

  // Text has to be in the final font before the river can stream around them
  document.fonts.ready.then(() => {
    if (isDisposed) return;
    setUp();
    resizeObserver.observe(container);
    visibilityObserver.observe(container);
    if (portraitElement) portraitObserver.observe(portraitElement);
  });
  container.addEventListener('pointermove', handlePointerMove);
  container.addEventListener('pointerleave', handlePointerLeave);

  return () => {
    isDisposed = true;
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    portraitObserver.disconnect();
    container.removeEventListener('pointermove', handlePointerMove);
    container.removeEventListener('pointerleave', handlePointerLeave);
  };
};

export const BANNER_RIVER: RiverOptions = {
  colors: [
    { color: '#1989ac', width: 1.3, share: 0.42 },
    { color: '#3f6f94', width: 1.1, share: 0.26 },
    { color: '#7cc7dc', width: 1.2, share: 0.17 },
    { color: '#e8f1f5', width: 1, share: 0.1 },
    { color: '#ffb901', width: 1.7, share: 0.05 },
  ],
  areaPerParticle: 270,
  maxParticles: 1500,
  maxPixelRatio: 2,
  clearance: 10,
  influence: 44,
  idle: { timeScale: 1, opacity: 1 },
  awake: { timeScale: 1, opacity: 1 },
  sleepAfterSeconds: Infinity,
};

// Slow and dim, so that it stays in the background while reading, wakes up when stirred
export const QUIET_RIVER: RiverOptions = {
  colors: [
    { color: '#4a7396', width: 1.2, share: 0.5 },
    { color: '#5b93b3', width: 1.2, share: 0.32 },
    { color: '#8fc3d6', width: 1.1, share: 0.18 },
  ],
  areaPerParticle: 560,
  maxParticles: 1300,
  maxPixelRatio: 2,
  clearance: 24,
  influence: 80,
  idle: { timeScale: 0.35, opacity: 0.5 },
  awake: { timeScale: 0.8, opacity: 0.95 },
  sleepAfterSeconds: 1.2,
};

export default startRiverSketch;
