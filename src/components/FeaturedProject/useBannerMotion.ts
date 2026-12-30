import { useEffect, type RefObject } from 'react';

// Small physics simulation behind the banner decorations. They all have a momentum: mouse only pushes them around,
// after that they coast, slow down and drift back on their own. Logo is different, it follows the mouse directly
// and is animated with CSS transitions.
//
// Positions of the decorations are measured in "reaches" (see --motion in styles), so that the same numbers
// work for all banner sizes. Their x axis goes from the outer edge of the banner towards its center.

const MAX_STEP_SECONDS = 1 / 120;
const MAX_FRAME_SECONDS = 0.05;

const LOGO_MAX_TILT_X_DEGREES = 16;
const LOGO_MAX_TILT_Y_DEGREES = 22;

const TETHER_STIFFNESS = 1.5;
const DRAG = 0.85;
// Distance of undisturbed drifting, in pixels
const DRIFT_DISTANCE = 5;
const HOVER_KICK = 4.5;
const MOUSE_KICK = 3.2;
const MOUSE_PARALLAX = 0.6;
const HOVER_OFFSET = 1.1;
const MAX_OUTWARD_REACH = 3;
// Attached to the edge, so they can not go far without uncovering it
const MAX_OUTWARD_REACH_ATTACHED = 1.5;
const MAX_VERTICAL_REACH = 2;
const LOOSE_PIECE_MIN_DEPTH = 0.7;

type Vector = { x: number; y: number };

type Piece = {
  element: HTMLElement;
  depth: number;
  isLoose: boolean;
  // Direction away from the center of the banner
  outward: Vector;
  position: Vector;
  velocity: Vector;
  // Direction it is drifting to when left alone, in radians
  heading: number;
  phase: number;
  angle: number;
  spin: number;
  spinDirection: number;
};

const clamp = (value: number, limit = 1) => Math.max(-limit, Math.min(limit, value));

// Approaches the limit gradually instead of hitting a wall
const softLimit = (value: number, limit: number) => limit * Math.tanh(value / limit);

const createPiece = (element: HTMLElement, index: number): Piece => {
  const depth = Number(element.dataset.depth);
  const verticalCenter = (element.offsetTop + element.offsetHeight / 2) / (element.offsetParent?.clientHeight || 1);

  return {
    element,
    depth,
    isLoose: depth >= LOOSE_PIECE_MIN_DEPTH,
    outward: { x: -1, y: clamp(verticalCenter * 2 - 1) * 0.6 },
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    // Golden angle spreads the directions evenly
    heading: index * 2.4,
    phase: index * 1.7,
    angle: 0,
    spin: 0,
    spinDirection: index % 2 ? 1 : -1,
  };
};

const stepPiece = (piece: Piece, mouse: Vector, hover: number, reach: number, time: number, dt: number) => {
  const { depth, position, velocity } = piece;
  const speed = Math.hypot(velocity.x, velocity.y);

  // Heading wanders slowly, but gets bent towards wherever the piece was pushed to, so there is no way back
  // to the original drift after a push, it continues from the new direction.
  piece.heading += Math.sin(time * 0.31 + piece.phase) * 0.35 * dt;
  if (speed > 0.15) {
    const turn = Math.atan2(velocity.y, velocity.x) - piece.heading;
    piece.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(speed, 2) * 1.2 * dt;
  }

  const drift = (DRIFT_DISTANCE / reach) * TETHER_STIFFNESS;
  const targetX = (piece.outward.x * HOVER_OFFSET * hover - mouse.x * MOUSE_PARALLAX) * depth;
  const targetY = (piece.outward.y * HOVER_OFFSET * hover - mouse.y * MOUSE_PARALLAX) * depth;

  velocity.x += ((targetX - position.x) * TETHER_STIFFNESS - velocity.x * DRAG + Math.cos(piece.heading) * drift) * dt;
  velocity.y += ((targetY - position.y) * TETHER_STIFFNESS - velocity.y * DRAG + Math.sin(piece.heading) * drift) * dt;
  position.x += velocity.x * dt;
  position.y += velocity.y * dt;

  if (piece.isLoose) {
    // Tumbles freely, pushes speed it up or turn it the other way
    const push = velocity.x - velocity.y;
    if (Math.abs(push) > 0.6) piece.spinDirection = Math.sign(push);
    piece.spin += ((piece.spinDirection * 4 + push * 22) - piece.spin) * 0.9 * dt;
    piece.angle += piece.spin * dt;
  } else {
    piece.spin += ((velocity.y * 2.5 - piece.angle) * TETHER_STIFFNESS - piece.spin * DRAG) * dt;
    piece.angle += piece.spin * dt;
  }
};

const renderPiece = ({
  element, position, angle, isLoose,
}: Piece, reach: number) => {
  // Never gets further than one reach towards the center, because the content is there
  const outwardLimit = isLoose ? MAX_OUTWARD_REACH : MAX_OUTWARD_REACH_ATTACHED;
  const x = softLimit(position.x, position.x > 0 ? 1 : outwardLimit) * reach;
  const y = softLimit(position.y, MAX_VERTICAL_REACH) * reach;
  element.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${angle.toFixed(2)}deg)`;
};

// Side areas are mirrored and rotated with CSS, this converts screen direction to their own axes
const toLocal = (side: HTMLElement, { x, y }: Vector): Vector => {
  const matrix = new DOMMatrixReadOnly(getComputedStyle(side).transform);
  return { x: matrix.a * x + matrix.b * y, y: matrix.c * x + matrix.d * y };
};

const useBannerMotion = (bannerRef: RefObject<HTMLElement | null>, logoRef: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const banner = bannerRef.current;
    const logo = logoRef.current;
    if (!banner || !logo || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const sides = [...banner.querySelectorAll<HTMLElement>('[data-decorations]')].map((element, sideIndex) => ({
      element,
      pieces: [...element.querySelectorAll<HTMLElement>('[data-depth]')].map((piece, index) => createPiece(piece, index + sideIndex * 5)),
    }));
    let mouse: Vector | null = null;
    let reach = 1;
    let time = 0;
    let lastTimestamp: number | null = null;
    let frame = 0;

    const updateReach = () => {
      reach = parseFloat(getComputedStyle(banner).getPropertyValue('--motion')) || 1;
    };

    // Turns the logo so that it faces the mouse
    const tiltLogo = ({ x, y }: Vector) => {
      logo.style.setProperty('--tilt-x', `${(-y * LOGO_MAX_TILT_X_DEGREES).toFixed(2)}deg`);
      logo.style.setProperty('--tilt-y', `${(x * LOGO_MAX_TILT_Y_DEGREES).toFixed(2)}deg`);
    };

    const tick = (timestamp: number) => {
      const elapsed = Math.min((timestamp - (lastTimestamp ?? timestamp)) / 1000, MAX_FRAME_SECONDS);
      lastTimestamp = timestamp;

      const steps = Math.ceil(elapsed / MAX_STEP_SECONDS);
      const dt = elapsed / (steps || 1);
      const target = mouse ?? { x: 0, y: 0 };
      const hover = mouse ? 1 : 0;
      const localTargets = sides.map(({ element }) => (mouse ? toLocal(element, target) : target));

      for (let step = 0; step < steps; step += 1) {
        time += dt;
        sides.forEach(({ pieces }, index) => {
          pieces.forEach((piece) => stepPiece(piece, localTargets[index], hover, reach, time, dt));
        });
      }

      sides.forEach(({ pieces }) => pieces.forEach((piece) => renderPiece(piece, reach)));
      frame = requestAnimationFrame(tick);
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || !logo.parentElement) return;

      const bannerRect = banner.getBoundingClientRect();
      // Measured on the parent, because its center stays in place while the logo itself is tilting
      const logoRect = logo.parentElement.getBoundingClientRect();
      const position = {
        x: clamp((event.clientX - (logoRect.left + logoRect.width / 2)) / (bannerRect.width / 2)),
        y: clamp((event.clientY - (logoRect.top + logoRect.height / 2)) / (bannerRect.height / 2)),
      };
      const previous = mouse;
      mouse = position;
      tiltLogo(position);

      sides.forEach(({ element, pieces }) => {
        const push = previous ? toLocal(element, { x: position.x - previous.x, y: position.y - previous.y }) : null;
        pieces.forEach(({ velocity, outward, depth }) => {
          // First move over the banner sends everything flying outwards, later ones push against the mouse
          velocity.x += (push ? -push.x * MOUSE_KICK : outward.x * HOVER_KICK) * depth;
          velocity.y += (push ? -push.y * MOUSE_KICK : outward.y * HOVER_KICK) * depth;
        });
      });
    };

    const handlePointerLeave = () => {
      mouse = null;
      tiltLogo({ x: 0, y: 0 });
    };

    // No need to simulate anything while the banner is scrolled out of the view
    const visibilityObserver = new IntersectionObserver((entries) => {
      cancelAnimationFrame(frame);
      lastTimestamp = null;
      if (entries[entries.length - 1].isIntersecting) frame = requestAnimationFrame(tick);
    });

    updateReach();
    visibilityObserver.observe(banner);
    window.addEventListener('resize', updateReach);
    banner.addEventListener('pointermove', handlePointerMove);
    banner.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      cancelAnimationFrame(frame);
      visibilityObserver.disconnect();
      window.removeEventListener('resize', updateReach);
      banner.removeEventListener('pointermove', handlePointerMove);
      banner.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [bannerRef, logoRef]);
};

export default useBannerMotion;
