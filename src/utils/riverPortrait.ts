// Line portrait for the river sketch, contours are traced by hand over a photo.

const VIEW_BOX = {
  x: 96, y: 40, width: 366, height: 454,
};
const POINT_DISTANCE = 3;

type Contour = { path: string; weight: number; isLens?: boolean };

const CONTOURS: Contour[] = [
  // Head and hair
  { path: 'M187 84 C200 62 228 49 258 50 C300 52 336 74 356 106 C370 130 378 160 375 194', weight: 1 },
  { path: 'M187 84 C205 73 240 74 268 78 C300 84 318 100 321 128 C323 150 327 168 333 178', weight: 0.7 },
  { path: 'M187 84 C168 104 156 136 153 174', weight: 1 },
  { path: 'M149 236 C147 262 154 300 164 326 C174 350 196 364 222 367 C262 368 304 346 330 314 C340 301 346 290 350 276', weight: 1 },
  // Ear
  { path: 'M352 204 C362 192 380 194 382 210 C384 234 372 262 360 272 C356 276 352 277 349 274', weight: 0.8 },
  { path: 'M359 214 C370 210 372 222 366 236 C363 244 359 250 356 254', weight: 0.55 },
  // Sunglasses
  {
    path: 'M126 184 C146 177 172 177 191 184 C197 190 195 208 188 222 C181 235 166 238 153 234 C137 228 129 208 126 184 Z',
    weight: 1.25,
    isLens: true,
  },
  {
    path: 'M214 183 C234 173 264 171 285 175 C290 182 288 206 280 220 C272 233 254 236 241 231 C225 224 217 206 214 183 Z',
    weight: 1.25,
    isLens: true,
  },
  { path: 'M193 187 C200 181 207 181 214 185', weight: 1.25 },
  { path: 'M287 177 C314 177 344 180 367 193', weight: 1.25 },
  // Nose and mouth
  { path: 'M199 200 C194 218 185 232 183 243 C183 252 192 256 203 253 C212 256 224 254 228 244', weight: 0.8 },
  { path: 'M175 283 C190 290 214 292 234 288 C243 286 250 283 254 278', weight: 1 },
  { path: 'M194 300 C206 304 220 303 230 299', weight: 0.55 },
  { path: 'M249 262 C259 270 263 281 259 292', weight: 0.7 },
  // Hood
  { path: 'M364 268 C404 284 438 326 442 368 C444 408 402 440 350 454 C310 464 268 462 236 446 C190 424 160 380 162 326', weight: 1 },
  { path: 'M356 290 C350 318 366 346 362 376 C356 412 334 446 296 446 C250 444 196 410 172 340', weight: 0.7 },
  { path: 'M258 456 C256 468 262 478 260 490', weight: 0.7 },
  { path: 'M350 454 C356 466 352 476 356 488', weight: 0.7 },
];

const SILHOUETTE = 'M187 84 C200 62 228 49 258 50 C300 52 336 74 356 106 C370 130 378 160 375 194 C384 200 384 240 364 268 '
  + 'C404 284 438 326 442 368 C444 408 402 440 350 454 C310 464 268 462 236 446 C190 424 160 380 162 326 '
  + 'C154 300 147 262 149 236 C137 228 129 208 126 184 L153 174 C156 136 168 104 187 84 Z';

export type PortraitContour = {
  // Flat list of x and y, in pixels of the canvas
  points: number[];
  weight: number;
  isLens: boolean;
};

export type RiverPortrait = {
  scale: number;
  contours: PortraitContour[];
};

const getPlacement = (rect: DOMRect, origin: DOMRect) => {
  const scale = Math.min(rect.width / VIEW_BOX.width, rect.height / VIEW_BOX.height);
  return {
    scale,
    x: rect.left - origin.left + (rect.width - VIEW_BOX.width * scale) / 2 - VIEW_BOX.x * scale,
    y: rect.top - origin.top + (rect.height - VIEW_BOX.height * scale) / 2 - VIEW_BOX.y * scale,
  };
};

export const createRiverPortrait = (rect: DOMRect, origin: DOMRect): RiverPortrait => {
  const { scale, x, y } = getPlacement(rect, origin);
  const contours = CONTOURS.map(({ path, weight, isLens = false }) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    element.setAttribute('d', path);
    const length = element.getTotalLength();
    const count = Math.ceil((length * scale) / POINT_DISTANCE);
    const points: number[] = [];
    for (let i = 0; i <= count; i += 1) {
      const point = element.getPointAtLength((length * i) / count);
      points.push(point.x * scale + x, point.y * scale + y);
    }
    return { points, weight, isLens };
  });
  return { scale, contours };
};

// Shape that the river has to flow around
export const drawPortraitSilhouette = (context: CanvasRenderingContext2D, rect: DOMRect, origin: DOMRect, inset: number) => {
  const { scale, x, y } = getPlacement(rect, origin);
  const silhouette = new Path2D(SILHOUETTE);
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  context.fill(silhouette);
  // Smaller shape lets the river come closer to the contours than to the text
  context.globalCompositeOperation = 'destination-out';
  context.lineWidth = (inset * 2) / scale;
  context.stroke(silhouette);
  context.restore();
};
