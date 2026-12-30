// Generative sketch: a river of thin lines that streams around the letters of the text placed on top of it.
//
// Water moves along a stream function (a height map, where the flow always follows lines of equal height).
// Flattening the map next to the letters means that nothing can flow through them, only around:
// https://www.cs.ubc.ca/~rbridson/docs/bridson-siggraph2007-curlnoise.pdf

const COLORS = [
  { color: '#1989ac', width: 1.3, share: 0.42 },
  { color: '#3f6f94', width: 1.1, share: 0.26 },
  { color: '#7cc7dc', width: 1.2, share: 0.17 },
  { color: '#e8f1f5', width: 1, share: 0.1 },
  { color: '#ffb901', width: 1.7, share: 0.05 },
];

// Trail is drawn in a few pieces, each more transparent towards the tail
const TRAIL_OPACITIES = [0.95, 0.6, 0.32, 0.13];
const TRAIL_POINTS = 28;
const TRAIL_POINT_INTERVAL_SECONDS = 0.045;

const AREA_PER_PARTICLE = 320;
const MIN_LIFE_SECONDS = 3;
const MAX_LIFE_SECONDS = 9;
const MAX_FRAME_SECONDS = 0.05;
const WARM_UP_SECONDS = 3;

const RIVER_SPEED = 38;
const MAX_SPEED = 150;
const HOVER_SPEED_MULTIPLIER = 1.7;
// Distance from the letters that stays empty and distance where the river does not feel them anymore
const LETTER_CLEARANCE = 10;
const LETTER_INFLUENCE = 44;
const DISTANCE_CELL_SIZE = 3;
const DISTANCE_SMOOTHING_PASSES = 6;

const WHIRL_RADIUS = 62;
const WHIRL_STRENGTH = 13000;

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

// Draws the text exactly where the browser has rendered it
const drawText = (context: CanvasRenderingContext2D, textElement: HTMLElement, origin: DOMRect) => {
  const walker = document.createTreeWalker(textElement, NodeFilter.SHOW_TEXT);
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
      const { fontBoundingBoxAscent, fontBoundingBoxDescent } = context.measureText(node.data[i]);
      const baseline = rect.top + (rect.height - fontBoundingBoxAscent - fontBoundingBoxDescent) / 2 + fontBoundingBoxAscent;
      context.fillText(node.data[i], rect.left - origin.left, baseline - origin.top);
    }
  }
};

// Distance to the closest letter for every cell of the grid, two pass chamfer transform
const createDistanceField = (textElement: HTMLElement, origin: DOMRect) => {
  const columns = Math.ceil(origin.width / DISTANCE_CELL_SIZE) + 1;
  const rows = Math.ceil(origin.height / DISTANCE_CELL_SIZE) + 1;
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.scale(1 / DISTANCE_CELL_SIZE, 1 / DISTANCE_CELL_SIZE);
  drawText(context, textElement, origin);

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

const startRiverSketch = (container: HTMLElement, canvas: HTMLCanvasElement, textElement: HTMLElement) => {
  const context = canvas.getContext('2d');
  if (!context) return () => {};

  const isMotionReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let width = 0;
  let height = 0;
  let getDistance: (x: number, y: number) => number = () => Infinity;
  let groups: Particle[][] = [];
  let time = 40;
  let sinceTrailPoint = 0;
  let frame = 0;
  let lastTimestamp: number | null = null;
  let isVisible = false;
  let isDisposed = false;

  // Everything related to the mouse is eased, so that the river never jumps
  const mouse = {
    x: 0, y: 0, targetX: 0, targetY: 0, isOver: false, presence: 0, spin: 1, targetSpin: 1,
  };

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

    return (river + waves + whirl) * smoothstep((getDistance(x, y) - LETTER_CLEARANCE) / LETTER_INFLUENCE);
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
      if (getDistance(particle.x, particle.y) > LETTER_CLEARANCE + 3) return;
    }
    particle.life = 0;
  };

  const update = (dt: number) => {
    time += dt;
    const ease = 1 - Math.exp(-dt * 5);
    mouse.x += (mouse.targetX - mouse.x) * ease;
    mouse.y += (mouse.targetY - mouse.y) * ease;
    mouse.spin += (mouse.targetSpin - mouse.spin) * ease * 0.5;
    mouse.presence += ((mouse.isOver ? 1 : 0) - mouse.presence) * ease * 0.6;

    sinceTrailPoint += dt;
    const isTrailPointDue = sinceTrailPoint >= TRAIL_POINT_INTERVAL_SECONDS;
    if (isTrailPointDue) sinceTrailPoint = 0;

    groups.forEach((particles) => particles.forEach((particle) => {
      particle.life -= dt;
      if (particle.life > 0) {
        const start = getVelocity(particle.x, particle.y);
        const middle = getVelocity(particle.x + (start.x * dt) / 2, particle.y + (start.y * dt) / 2);
        particle.x += middle.x * dt;
        particle.y += middle.y * dt;

        const isOutside = particle.x < -60 || particle.x > width + 60 || particle.y < -60 || particle.y > height + 60;
        const isStuck = Math.hypot(middle.x, middle.y) < 3;
        if (isOutside || isStuck || getDistance(particle.x, particle.y) < LETTER_CLEARANCE) particle.life = 0;
      }

      if (!isTrailPointDue) return;
      if (particle.life > 0) {
        particle.trail.unshift(particle.x, particle.y);
        if (particle.trail.length > TRAIL_POINTS * 2) particle.trail.length = TRAIL_POINTS * 2;
      } else if (particle.trail.length > 2) {
        particle.trail.length -= 2;
      } else {
        respawn(particle);
      }
    }));
  };

  const draw = () => {
    context.clearRect(0, 0, width, height);
    context.lineJoin = 'round';
    const pointsPerPiece = TRAIL_POINTS / TRAIL_OPACITIES.length;

    groups.forEach((particles, groupIndex) => {
      context.strokeStyle = COLORS[groupIndex].color;
      context.lineWidth = COLORS[groupIndex].width;

      TRAIL_OPACITIES.forEach((opacity, pieceIndex) => {
        context.globalAlpha = opacity;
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
    context.globalAlpha = 1;
  };

  const tick = (timestamp: number) => {
    const dt = Math.min((timestamp - (lastTimestamp ?? timestamp)) / 1000, MAX_FRAME_SECONDS);
    lastTimestamp = timestamp;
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
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    getDistance = createDistanceField(textElement, rect);

    const count = Math.round((width * height) / AREA_PER_PARTICLE);
    groups = COLORS.map(({ share }) => Array.from({ length: Math.round(count * share) }, createParticle));
    groups.forEach((particles) => particles.forEach((particle) => {
      respawn(particle);
      // Different ages from the start, so that they do not all disappear together
      particle.life *= Math.random();
    }));

    // Start with a river that is already flowing
    for (let elapsed = 0; elapsed < WARM_UP_SECONDS; elapsed += TRAIL_POINT_INTERVAL_SECONDS) update(TRAIL_POINT_INTERVAL_SECONDS);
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
    updateRunning();
  });

  // Letters have to be in their final font before the river can stream around them
  document.fonts.ready.then(() => {
    if (isDisposed) return;
    setUp();
    resizeObserver.observe(container);
    visibilityObserver.observe(container);
  });
  container.addEventListener('pointermove', handlePointerMove);
  container.addEventListener('pointerleave', handlePointerLeave);

  return () => {
    isDisposed = true;
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    container.removeEventListener('pointermove', handlePointerMove);
    container.removeEventListener('pointerleave', handlePointerLeave);
  };
};

export default startRiverSketch;
