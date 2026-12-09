import type {
  CanvasElement,
  ImageElement,
  Point,
  ShapeElement,
  StrokeElement,
} from '../types';
import { getShapeVertices } from './canvasRenderer';

/**
 * Tworzy wierzchołki wielokąta foremnego o zadanej liczbie boków.
 */
export function createRegularPolygonPoints(
  cx: number,
  cy: number,
  radius: number,
  sides: number
): Point[] {
  const n = Math.max(3, Math.min(24, Math.round(sides || 5)));
  const r = Math.max(2, radius);
  const startAngle = n === 4 ? -Math.PI / 4 : -Math.PI / 2;
  const pts: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = startAngle + (2 * Math.PI * i) / n;
    pts.push({
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
    });
  }
  return pts;
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

function polylineLength(pts: Point[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return len;
}

function rotatePoint(p: Point, cx: number, cy: number, deg: number): Point {
  if (!deg) return p;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - cx;
  const dy = p.y - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

/**
 * Dzieli zbiór polilinii pojedynczym kołem gumki o środku `center` i promieniu `radius`,
 * rozwiązując dokładne równanie kwadratowe przecięcia odcinka P -> Q z okręgiem.
 */
export function splitPolylinesByCircle(
  polylines: Point[][],
  center: Point,
  radius: number
): { result: Point[][]; changed: boolean } {
  const r = Math.max(1, radius);
  const rSq = r * r;
  let changed = false;
  const result: Point[][] = [];

  for (const poly of polylines) {
    if (poly.length < 2) continue;

    let current: Point[] = [];

    for (let i = 0; i < poly.length - 1; i++) {
      const p = poly[i];
      const q = poly[i + 1];

      // Szybki test AABB dla odcinka
      const minX = Math.min(p.x, q.x) - r;
      const maxX = Math.max(p.x, q.x) + r;
      const minY = Math.min(p.y, q.y) - r;
      const maxY = Math.max(p.y, q.y) + r;
      if (center.x < minX || center.x > maxX || center.y < minY || center.y > maxY) {
        if (current.length === 0) current.push(p);
        current.push(q);
        continue;
      }

      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const fx = p.x - center.x;
      const fy = p.y - center.y;

      const a = dx * dx + dy * dy;
      if (a < 1e-9) {
        // Zdegenerowany odcinek punktowy
        if (fx * fx + fy * fy <= rSq) {
          changed = true;
          if (current.length >= 2) result.push(current);
          current = [];
        } else {
          if (current.length === 0) current.push(p);
          current.push(q);
        }
        continue;
      }

      const b = 2 * (fx * dx + fy * dy);
      const c = fx * fx + fy * fy - rSq;
      const disc = b * b - 4 * a * c;

      if (disc <= 0) {
        // Brak przecięcia z okręgiem (albo styczność) — jeśli c < 0 cały odcinek wewnątrz, inaczej na zewnątrz
        if (c < 0) {
          changed = true;
          if (current.length >= 2) result.push(current);
          current = [];
        } else {
          if (current.length === 0) current.push(p);
          current.push(q);
        }
        continue;
      }

      const sqrtDisc = Math.sqrt(disc);
      const t1 = (-b - sqrtDisc) / (2 * a);
      const t2 = (-b + sqrtDisc) / (2 * a);

      if (t2 <= 0 || t1 >= 1) {
        // Odcinek leży całkowicie poza okręgiem
        if (current.length === 0) current.push(p);
        current.push(q);
      } else if (t1 <= 0 && t2 >= 1) {
        // Cały odcinek P->Q wewnątrz gumki
        changed = true;
        if (current.length >= 2) {
          result.push(current);
        }
        current = [];
      } else if (t1 > 0 && t2 < 1) {
        // Gumka tnie środek odcinka: [P, enter] oraz [exit, Q]
        changed = true;
        const enterPt = lerpPoint(p, q, t1);
        const exitPt = lerpPoint(p, q, t2);
        if (current.length === 0) current.push(p);
        current.push(enterPt);
        if (current.length >= 2) {
          result.push(current);
        }
        current = [exitPt, q];
      } else if (t1 > 0 && t2 >= 1) {
        // Gumka odcina koniec odcinka: zachowaj [P, enter]
        changed = true;
        const enterPt = lerpPoint(p, q, t1);
        if (current.length === 0) current.push(p);
        current.push(enterPt);
        if (current.length >= 2) {
          result.push(current);
        }
        current = [];
      } else {
        // t1 <= 0 && t2 < 1: gumka odcina początek odcinka -> zacznij od [exit, Q]
        changed = true;
        if (current.length >= 2) {
          result.push(current);
        }
        const exitPt = lerpPoint(p, q, t2);
        current = [exitPt, q];
      }
    }

    if (current.length >= 2) {
      result.push(current);
    }
  }

  const filtered = result.filter((seg) => seg.length >= 2 && polylineLength(seg) >= 1.5);
  return { result: filtered, changed };
}

/**
 * Dzieli zbiór polilinii kapsułą wzdłuż ruchu gumki od `a` do `b`.
 * Dla zamkniętych pętli (`wasClosedLoop`) skleja końcowy i początkowy fragment,
 * jeśli nadal spotykają się w dawnym punkcie szwu, aby jedno przecięcie dawało 1 otwartą ścieżkę,
 * a przecięcie na pół dawało dokładnie 2 niezależne obiekty.
 */
export function splitPolylinesByCapsule(
  polylines: Point[][],
  a: Point,
  b: Point,
  radius: number,
  wasClosedLoop?: boolean
): { result: Point[][]; changed: boolean } {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const step = Math.max(2, radius * 0.35);
  const steps = Math.max(1, Math.ceil(dist / step));

  let current = polylines;
  let anyChanged = false;

  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const pt = dist === 0 ? a : lerpPoint(a, b, t);
    const { result, changed } = splitPolylinesByCircle(current, pt, radius);
    if (changed) anyChanged = true;
    current = result;
    if (current.length === 0) break;
  }

  if (anyChanged && wasClosedLoop && current.length >= 2) {
    const firstPoly = current[0];
    const lastPoly = current[current.length - 1];
    const firstPt = firstPoly[0];
    const lastPt = lastPoly[lastPoly.length - 1];
    if (Math.hypot(firstPt.x - lastPt.x, firstPt.y - lastPt.y) < 1.0) {
      const merged = [...lastPoly, ...firstPoly.slice(1)];
      current = [merged, ...current.slice(1, current.length - 1)];
    }
  }

  return { result: current, changed: anyChanged };
}

function cubicBezierPoint(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function quadBezierPoint(p0: Point, p1: Point, p2: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

/**
 * Zamienia dowolny `ShapeElement` na zbiór polilinii w przestrzeni świata
 * (z uwzględnieniem obrotu kształtu).
 */
export function shapeToPolylines(shape: ShapeElement): { polylines: Point[][]; isClosed: boolean } {
  const { x, y, width, height, shapeType, rotation = 0 } = shape;
  const cx = x + width / 2;
  const cy = y + height / 2;

  const applyRot = (pts: Point[]) =>
    rotation ? pts.map((p) => rotatePoint(p, cx, cy, rotation)) : pts;

  if (shapeType === 'line') {
    const pts =
      shape.points && shape.points.length >= 2
        ? [shape.points[0], shape.points[1]]
        : [{ x, y }, { x: x + width, y: y + height }];
    return { polylines: [applyRot(pts)], isClosed: false };
  }

  if (shapeType === 'arrow' || shapeType === 'double_arrow') {
    const p1 = shape.points && shape.points[0] ? shape.points[0] : { x, y };
    const p2 = shape.points && shape.points[1] ? shape.points[1] : { x: x + width, y: y + height };
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const headLen = Math.max(14, shape.strokeWidth * 3.5);

    const lines: Point[][] = [
      applyRot([p1, p2]),
      applyRot([
        p2,
        {
          x: p2.x - headLen * Math.cos(angle - Math.PI / 6),
          y: p2.y - headLen * Math.sin(angle - Math.PI / 6),
        },
      ]),
      applyRot([
        p2,
        {
          x: p2.x - headLen * Math.cos(angle + Math.PI / 6),
          y: p2.y - headLen * Math.sin(angle + Math.PI / 6),
        },
      ]),
    ];

    if (shapeType === 'double_arrow') {
      lines.push(
        applyRot([
          p1,
          {
            x: p1.x + headLen * Math.cos(angle - Math.PI / 6),
            y: p1.y + headLen * Math.sin(angle - Math.PI / 6),
          },
        ]),
        applyRot([
          p1,
          {
            x: p1.x + headLen * Math.cos(angle + Math.PI / 6),
            y: p1.y + headLen * Math.sin(angle + Math.PI / 6),
          },
        ])
      );
    }

    return { polylines: lines, isClosed: false };
  }

  if (shapeType === 'circle' || shapeType === 'ellipse') {
    const rx = Math.abs(width) / 2;
    const ry = Math.abs(height) / 2;
    const pts: Point[] = [];
    const segs = 72;
    for (let i = 0; i <= segs; i++) {
      const a = (2 * Math.PI * i) / segs;
      pts.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
    }
    return { polylines: [applyRot(pts)], isClosed: true };
  }

  if (shapeType === 'heart') {
    const topCurveHeight = height * 0.3;
    const pStart = { x: x + width / 2, y: y + topCurveHeight };
    const pBottom = { x: x + width / 2, y: y + height };
    const pts: Point[] = [pStart];
    const segs = 16;

    const addCubic = (a: Point, c1: Point, c2: Point, b: Point) => {
      for (let i = 1; i <= segs; i++) {
        pts.push(cubicBezierPoint(a, c1, c2, b, i / segs));
      }
    };

    addCubic(
      pStart,
      { x: x + width / 2, y },
      { x, y },
      { x, y: y + topCurveHeight }
    );
    addCubic(
      { x, y: y + topCurveHeight },
      { x, y: y + (height + topCurveHeight) / 2 },
      { x: x + width / 2, y: y + (height + topCurveHeight) / 1.5 },
      pBottom
    );
    addCubic(
      pBottom,
      { x: x + width / 2, y: y + (height + topCurveHeight) / 1.5 },
      { x: x + width, y: y + (height + topCurveHeight) / 2 },
      { x: x + width, y: y + topCurveHeight }
    );
    addCubic(
      { x: x + width, y: y + topCurveHeight },
      { x: x + width, y },
      { x: x + width / 2, y },
      pStart
    );

    return { polylines: [applyRot(pts)], isClosed: true };
  }

  if (shapeType === 'speech_bubble') {
    const r = Math.min(16, Math.abs(width) / 5, Math.abs(height) / 5);
    const bubbleH = height * 0.8;
    const pts: Point[] = [{ x: x + r, y }];
    const addQuad = (a: Point, c: Point, b: Point) => {
      for (let i = 1; i <= 5; i++) {
        pts.push(quadBezierPoint(a, c, b, i / 5));
      }
    };
    pts.push({ x: x + width - r, y });
    addQuad({ x: x + width - r, y }, { x: x + width, y }, { x: x + width, y: y + r });
    pts.push({ x: x + width, y: y + bubbleH - r });
    addQuad({ x: x + width, y: y + bubbleH - r }, { x: x + width, y: y + bubbleH }, { x: x + width - r, y: y + bubbleH });
    pts.push({ x: x + width * 0.45, y: y + bubbleH });
    pts.push({ x: x + width * 0.3, y: y + height });
    pts.push({ x: x + width * 0.25, y: y + bubbleH });
    pts.push({ x: x + r, y: y + bubbleH });
    addQuad({ x: x + r, y: y + bubbleH }, { x, y: y + bubbleH }, { x, y: y + bubbleH - r });
    pts.push({ x, y: y + r });
    addQuad({ x, y: y + r }, { x, y }, { x: x + r, y });

    return { polylines: [applyRot(pts)], isClosed: true };
  }

  if (shapeType === 'star') {
    const outerR = Math.min(Math.abs(width), Math.abs(height)) / 2;
    const innerR = outerR * 0.42;
    const pts: Point[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    pts.push(pts[0]);
    return { polylines: [applyRot(pts)], isClosed: true };
  }

  if (shapeType === 'axes_2d' || shapeType === 'coordinate_grid' || shapeType === 'function_graph') {
    const cx = x + width / 2;
    const cy = y + height / 2;
    const arrowLen = Math.max(8, Math.min(16, shape.strokeWidth * 3.5));
    const lines: Point[][] = [
      applyRot([{ x, y: cy }, { x: x + width, y: cy }]),
      applyRot([{ x: cx, y: y + height }, { x: cx, y }]),
      applyRot([{ x: x + width - arrowLen, y: cy - arrowLen * 0.5 }, { x: x + width, y: cy }, { x: x + width - arrowLen, y: cy + arrowLen * 0.5 }]),
      applyRot([{ x: cx - arrowLen * 0.5, y: y + arrowLen }, { x: cx, y }, { x: cx + arrowLen * 0.5, y: y + arrowLen }]),
    ];
    if (shapeType === 'function_graph') {
      if (shape.graphCurves && shape.graphCurves.length > 0) {
        for (const curve of shape.graphCurves) {
          for (const seg of curve.segments) {
            if (seg.length >= 2) {
              lines.push(applyRot(seg.map((pt) => ({ x: x + pt.x * width, y: y + pt.y * height }))));
            }
          }
        }
      } else if (shape.graphSegments) {
        for (const seg of shape.graphSegments) {
          if (seg.length >= 2) {
            lines.push(applyRot(seg.map((pt) => ({ x: x + pt.x * width, y: y + pt.y * height }))));
          }
        }
      }
    }
    return { polylines: lines, isClosed: false };
  }

  if (shapeType === 'number_line') {
    const cy = y + height / 2;
    const arrowLen = Math.max(8, Math.min(16, shape.strokeWidth * 3.5));
    const lines: Point[][] = [
      applyRot([{ x, y: cy }, { x: x + width, y: cy }]),
      applyRot([{ x: x + width - arrowLen, y: cy - arrowLen * 0.5 }, { x: x + width, y: cy }, { x: x + width - arrowLen, y: cy + arrowLen * 0.5 }]),
    ];
    return { polylines: lines, isClosed: false };
  }

  if (shapeType === 'curly_brace') {
    const spineX = x + width * 0.52;
    const midY = y + height * 0.5;
    const segs = 12;
    const pts: Point[] = [{ x: x + width, y }];
    for (let i = 1; i <= segs; i++) {
      pts.push(cubicBezierPoint({ x: x + width, y }, { x: spineX, y }, { x: spineX, y: y + height * 0.08 }, { x: spineX, y: y + height * 0.25 }, i / segs));
    }
    pts.push({ x: spineX, y: y + height * 0.36 });
    for (let i = 1; i <= segs; i++) {
      pts.push(cubicBezierPoint({ x: spineX, y: y + height * 0.36 }, { x: spineX, y: y + height * 0.46 }, { x: x + width * 0.22, y: midY }, { x, y: midY }, i / segs));
    }
    for (let i = 1; i <= segs; i++) {
      pts.push(cubicBezierPoint({ x, y: midY }, { x: x + width * 0.22, y: midY }, { x: spineX, y: y + height * 0.54 }, { x: spineX, y: y + height * 0.64 }, i / segs));
    }
    pts.push({ x: spineX, y: y + height * 0.75 });
    for (let i = 1; i <= segs; i++) {
      pts.push(cubicBezierPoint({ x: spineX, y: y + height * 0.75 }, { x: spineX, y: y + height * 0.92 }, { x: spineX, y: y + height }, { x: x + width, y: y + height }, i / segs));
    }
    return { polylines: [applyRot(pts)], isClosed: false };
  }

  if (shapeType === 'right_triangle') {
    const tri = applyRot([
      { x, y },
      { x, y: y + height },
      { x: x + width, y: y + height },
      { x, y },
    ]);
    return { polylines: [tri], isClosed: true };
  }

  if (shapeType === 'angle_arc') {
    const vx = x;
    const vy = y + height;
    const pEnd1 = { x: x + width, y: vy };
    const pEnd2 = { x: x + width * 0.82, y };
    const arcR = Math.max(10, Math.min(Math.abs(width), Math.abs(height)) * 0.36);
    const a1 = Math.atan2(pEnd1.y - vy, pEnd1.x - vx);
    const a2 = Math.atan2(pEnd2.y - vy, pEnd2.x - vx);
    const arcPts: Point[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = a2 + ((a1 - a2) * i) / 16;
      arcPts.push({ x: vx + arcR * Math.cos(a), y: vy + arcR * Math.sin(a) });
    }
    return {
      polylines: [applyRot([pEnd2, { x: vx, y: vy }, pEnd1]), applyRot(arcPts)],
      isClosed: false,
    };
  }

  if (shapeType === 'angle') {
    const pts =
      shape.points && shape.points.length >= 3
        ? shape.points
        : [
            { x, y },
            { x, y: y + height },
            { x: x + width, y: y + height },
          ];
    return { polylines: [applyRot(pts)], isClosed: false };
  }

  if (shapeType === 'parabola') {
    const pts: Point[] = [];
    const p0 = { x, y };
    const ctrl = { x: x + width / 2, y: y + height * 2 };
    const p2 = { x: x + width, y };
    for (let i = 0; i <= 32; i++) {
      pts.push(quadBezierPoint(p0, ctrl, p2, i / 32));
    }
    return { polylines: [applyRot(pts)], isClosed: false };
  }

  if (shapeType === 'cube_3d') {
    const ox = width * 0.28;
    const oy = height * 0.25;
    const fw = width - ox;
    const fh = height - oy;
    const fy = y + oy;
    const lines: Point[][] = [
      applyRot([{ x, y: fy }, { x: x + fw, y: fy }, { x: x + fw, y: y + height }, { x, y: y + height }, { x, y: fy }]),
      applyRot([{ x, y: fy }, { x: x + ox, y }, { x: x + width, y }, { x: x + fw, y: fy }]),
      applyRot([{ x: x + width, y }, { x: x + width, y: y + fh }, { x: x + fw, y: y + height }]),
    ];
    return { polylines: lines, isClosed: false };
  }

  if (shapeType === 'cylinder_3d') {
    const rx = Math.abs(width) / 2;
    const ry = Math.max(6, Math.min(Math.abs(height) * 0.16, Math.abs(width) * 0.22));
    const topY = y + ry;
    const botY = y + height - ry;
    const topPts: Point[] = [];
    const botPts: Point[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = (2 * Math.PI * i) / 40;
      topPts.push({ x: cx + rx * Math.cos(a), y: topY + ry * Math.sin(a) });
      botPts.push({ x: cx + rx * Math.cos(a), y: botY + ry * Math.sin(a) });
    }
    return {
      polylines: [
        applyRot(topPts),
        applyRot(botPts),
        applyRot([{ x: cx - rx, y: topY }, { x: cx - rx, y: botY }]),
        applyRot([{ x: cx + rx, y: topY }, { x: cx + rx, y: botY }]),
      ],
      isClosed: false,
    };
  }

  // Wielokąty (rectangle, square, triangle, diamond, trapezoid, parallelogram, polygon, hexagon)
  let verts = getShapeVertices(shape);
  if (!verts && shapeType === 'square') {
    const s = Math.min(Math.abs(width), Math.abs(height));
    verts = [
      { x, y },
      { x: x + s, y },
      { x: x + s, y: y + s },
      { x, y: y + s },
    ];
  }
  if (verts && verts.length >= 3) {
    const closed = [...verts, verts[0]];
    return { polylines: [applyRot(closed)], isClosed: true };
  }

  return { polylines: [], isClosed: false };
}

/**
 * Dzieli pociągnięcie pędzla / zakreślacza na niezależne obiekty po przejechaniu gumką.
 */
export function eraseStrokeWithSegment(
  stroke: StrokeElement,
  a: Point,
  b: Point,
  radius: number
): { elements: StrokeElement[]; changed: boolean } {
  // Jeśli gumka natrafiła na dawny biały element gumki (wsteczna kompatybilność), pozwól go również podzielić/usunąć
  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    let dist: number;
    if (l2 === 0) {
      dist = Math.hypot(p.x - a.x, p.y - a.y);
    } else {
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2));
      dist = Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)));
    }
    if (dist <= radius + stroke.size / 2) {
      return { elements: [], changed: true };
    }
    return { elements: [stroke], changed: false };
  }

  const effectiveRadius = radius + (stroke.size || 2) * 0.25;
  const { result, changed } = splitPolylinesByCapsule([stroke.points], a, b, effectiveRadius, false);
  if (!changed) {
    return { elements: [stroke], changed: false };
  }

  const pieces: StrokeElement[] = result.map((pts) => ({
    ...stroke,
    id: 'stroke_' + Math.random().toString(36).substring(2, 9),
    points: pts,
  }));

  return { elements: pieces, changed: true };
}

/**
 * Dzieli kształt geometryczny na niezależne obiekty (StrokeElement) wzdłuż przerwy zrobionej gumką.
 */
export function eraseShapeWithSegment(
  shape: ShapeElement,
  a: Point,
  b: Point,
  radius: number
): { elements: CanvasElement[]; changed: boolean } {
  const { polylines, isClosed } = shapeToPolylines(shape);
  if (polylines.length === 0) {
    return { elements: [shape], changed: false };
  }

  const effectiveRadius = radius + (shape.strokeWidth || 2) * 0.25;
  const { result, changed } = splitPolylinesByCapsule(polylines, a, b, effectiveRadius, isClosed);
  if (!changed) {
    return { elements: [shape], changed: false };
  }

  const isStraightShape = ![
    'circle',
    'ellipse',
    'heart',
    'parabola',
    'curly_brace',
    'cylinder_3d',
  ].includes(shape.shapeType);

  const pieces: StrokeElement[] = result.map((pts) => ({
    id: 'stroke_' + Math.random().toString(36).substring(2, 9),
    type: 'stroke',
    tool: 'pen',
    points: pts,
    color: shape.color,
    size: shape.strokeWidth,
    opacity: 1,
    straight: isStraightShape || undefined,
    timestamp: Date.now(),
    userId: shape.userId,
    groupId: shape.groupId,
  }));

  return { elements: pieces, changed: true };
}

/**
 * Zapewnia edytowalny offscreen canvas dla ImageElement w cache i zwraca go.
 */
export function ensureEditableImageCanvas(
  img: ImageElement,
  imageCache: Map<string, HTMLImageElement | HTMLCanvasElement>
): HTMLCanvasElement | null {
  const cached = imageCache.get(img.id);
  if (cached instanceof HTMLCanvasElement) {
    return cached;
  }

  if (cached instanceof HTMLImageElement && cached.complete && cached.naturalWidth > 0) {
    const off = document.createElement('canvas');
    off.width = cached.naturalWidth;
    off.height = cached.naturalHeight;
    const ctx = off.getContext('2d');
    if (ctx) {
      try {
        ctx.drawImage(cached, 0, 0, off.width, off.height);
        imageCache.set(img.id, off);
        return off;
      } catch {
        return null;
      }
    }
  }

  if (img.pixels) {
    const firstComma = img.pixels.indexOf(',');
    const secondComma = img.pixels.indexOf(',', firstComma + 1);
    if (firstComma !== -1 && secondComma !== -1) {
      const gridW = parseInt(img.pixels.substring(0, firstComma), 10);
      const gridH = parseInt(img.pixels.substring(firstComma + 1, secondComma), 10);
      const rawPayload = img.pixels.substring(secondComma + 1);
      if (gridW > 0 && gridH > 0) {
        const off = document.createElement('canvas');
        off.width = gridW;
        off.height = gridH;
        const offCtx = off.getContext('2d');
        if (offCtx) {
          const imgData = offCtx.createImageData(gridW, gridH);
          const data = imgData.data;
          const isBase64 =
            !/^[0-9a-fA-F]+$/.test(rawPayload) ||
            rawPayload.includes('=') ||
            rawPayload.length === Math.ceil((gridW * gridH * 3) / 3) * 4;
          if (isBase64) {
            try {
              const binStr = atob(rawPayload);
              let byteIdx = 0;
              const totalPixels = gridW * gridH;
              for (let p = 0; p < totalPixels && byteIdx + 2 < binStr.length; p++) {
                const dIdx = p * 4;
                data[dIdx] = binStr.charCodeAt(byteIdx++);
                data[dIdx + 1] = binStr.charCodeAt(byteIdx++);
                data[dIdx + 2] = binStr.charCodeAt(byteIdx++);
                data[dIdx + 3] = 255;
              }
            } catch {
              // ignore decode error
            }
          } else {
            let hexIdx = 0;
            const totalPixels = gridW * gridH;
            for (let p = 0; p < totalPixels && hexIdx + 5 < rawPayload.length; p++) {
              const dIdx = p * 4;
              data[dIdx] = parseInt(rawPayload.substring(hexIdx, hexIdx + 2), 16) || 0;
              data[dIdx + 1] = parseInt(rawPayload.substring(hexIdx + 2, hexIdx + 4), 16) || 0;
              data[dIdx + 2] = parseInt(rawPayload.substring(hexIdx + 4, hexIdx + 6), 16) || 0;
              data[dIdx + 3] = 255;
              hexIdx += 6;
            }
          }
          offCtx.putImageData(imgData, 0, 0);
          imageCache.set(img.id, off);
          return off;
        }
      }
    }
  }

  return null;
}

/**
 * Wymazuje fragment obrazka (w pamięci canvasu) wzdłuż odcinka `a -> b`.
 * Zwraca `true`, jeśli odcinek gumki przeciął obszar obrazka.
 */
export function eraseImageWithSegment(
  img: ImageElement,
  a: Point,
  b: Point,
  radius: number,
  imageCache: Map<string, HTMLImageElement | HTMLCanvasElement>
): boolean {
  const cx = img.x + img.width / 2;
  const cy = img.y + img.height / 2;
  const rot = img.rotation || 0;
  const localA = rot ? rotatePoint(a, cx, cy, -rot) : a;
  const localB = rot ? rotatePoint(b, cx, cy, -rot) : b;

  const minX = Math.min(localA.x, localB.x) - radius;
  const maxX = Math.max(localA.x, localB.x) + radius;
  const minY = Math.min(localA.y, localB.y) - radius;
  const maxY = Math.max(localA.y, localB.y) + radius;

  if (
    maxX < img.x ||
    minX > img.x + img.width ||
    maxY < img.y ||
    minY > img.y + img.height
  ) {
    return false;
  }

  const canvas = ensureEditableImageCanvas(img, imageCache);
  if (!canvas) return false;

  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const scaleX = canvas.width / Math.max(1, img.width);
  const scaleY = canvas.height / Math.max(1, img.height);
  const ax = (localA.x - img.x) * scaleX;
  const ay = (localA.y - img.y) * scaleY;
  const bx = (localB.x - img.x) * scaleX;
  const by = (localB.y - img.y) * scaleY;

  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,1)';
  ctx.fillStyle = 'rgba(0,0,0,1)';
  ctx.lineWidth = Math.max(2, radius * 2 * ((scaleX + scaleY) / 2));

  if (Math.hypot(bx - ax, by - ay) < 0.5) {
    ctx.beginPath();
    ctx.arc(ax, ay, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ctx.restore();
  return true;
}

/**
 * Analizuje kanał alfa po wymazaniu obrazka i dzieli go na niezależne obiekty `ImageElement`
 * dla każdej spójnej wyspy nieprzezroczystych pikseli (np. obrazek przecięty na pół daje 2 osobne obrazki).
 */
export function splitErasedImageIntoComponents(
  img: ImageElement,
  canvas: HTMLCanvasElement,
  imageCache: Map<string, HTMLImageElement | HTMLCanvasElement>
): ImageElement[] {
  const cw = canvas.width;
  const ch = canvas.height;
  if (cw <= 0 || ch <= 0) return [];

  // Downsample do lekkiej siatki analizy (max 128px na dłuższym boku)
  const maxGrid = 128;
  const scale = Math.min(1, maxGrid / Math.max(cw, ch));
  const gw = Math.max(1, Math.round(cw * scale));
  const gh = Math.max(1, Math.round(ch * scale));

  const gridCanvas = document.createElement('canvas');
  gridCanvas.width = gw;
  gridCanvas.height = gh;
  const gridCtx = gridCanvas.getContext('2d');
  if (!gridCtx) return [img];

  gridCtx.drawImage(canvas, 0, 0, gw, gh);
  let gridData: Uint8ClampedArray;
  try {
    gridData = gridCtx.getImageData(0, 0, gw, gh).data;
  } catch {
    return [img];
  }

  const total = gw * gh;
  const labels = new Int32Array(total);
  const components: {
    id: number;
    count: number;
    minGx: number;
    minGy: number;
    maxGx: number;
    maxGy: number;
  }[] = [];

  const queue = new Int32Array(total);
  let nextCompId = 1;

  for (let i = 0; i < total; i++) {
    if (labels[i] !== 0) continue;
    if (gridData[i * 4 + 3] <= 18) continue;

    const compId = nextCompId++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    labels[i] = compId;

    let minGx = gw,
      minGy = gh,
      maxGx = -1,
      maxGy = -1;
    let count = 0;

    while (head < tail) {
      const idx = queue[head++];
      const gx = idx % gw;
      const gy = (idx - gx) / gw;
      count++;
      if (gx < minGx) minGx = gx;
      if (gx > maxGx) maxGx = gx;
      if (gy < minGy) minGy = gy;
      if (gy > maxGy) maxGy = gy;

      // 4-sąsiedztwo
      if (gx > 0) {
        const n = idx - 1;
        if (labels[n] === 0 && gridData[n * 4 + 3] > 18) {
          labels[n] = compId;
          queue[tail++] = n;
        }
      }
      if (gx < gw - 1) {
        const n = idx + 1;
        if (labels[n] === 0 && gridData[n * 4 + 3] > 18) {
          labels[n] = compId;
          queue[tail++] = n;
        }
      }
      if (gy > 0) {
        const n = idx - gw;
        if (labels[n] === 0 && gridData[n * 4 + 3] > 18) {
          labels[n] = compId;
          queue[tail++] = n;
        }
      }
      if (gy < gh - 1) {
        const n = idx + gw;
        if (labels[n] === 0 && gridData[n * 4 + 3] > 18) {
          labels[n] = compId;
          queue[tail++] = n;
        }
      }
    }

    if (count >= 4) {
      components.push({ id: compId, count, minGx, minGy, maxGx, maxGy });
    }
  }

  if (components.length === 0) {
    return [];
  }

  const origCx = img.x + img.width / 2;
  const origCy = img.y + img.height / 2;
  const rot = img.rotation || 0;
  const resultElements: ImageElement[] = [];

  for (const comp of components) {
    const pxMin = Math.max(0, Math.floor((comp.minGx / gw) * cw) - 1);
    const pyMin = Math.max(0, Math.floor((comp.minGy / gh) * ch) - 1);
    const pxMax = Math.min(cw, Math.ceil(((comp.maxGx + 1) / gw) * cw) + 1);
    const pyMax = Math.min(ch, Math.ceil(((comp.maxGy + 1) / gh) * ch) + 1);
    const pw = Math.max(1, pxMax - pxMin);
    const ph = Math.max(1, pyMax - pyMin);

    const pieceCanvas = document.createElement('canvas');
    pieceCanvas.width = pw;
    pieceCanvas.height = ph;
    const pieceCtx = pieceCanvas.getContext('2d');
    if (!pieceCtx) continue;

    pieceCtx.drawImage(canvas, pxMin, pyMin, pw, ph, 0, 0, pw, ph);

    // Wyzeruj piksele nienależące do tego komponentu (ważne przy zachodzących na siebie bboxach!)
    if (components.length > 1) {
      try {
        const pieceImgData = pieceCtx.getImageData(0, 0, pw, ph);
        const pd = pieceImgData.data;
        for (let py = 0; py < ph; py++) {
          const gy = Math.min(gh - 1, Math.floor(((pyMin + py) / ch) * gh));
          const rowOff = gy * gw;
          for (let px = 0; px < pw; px++) {
            const gx = Math.min(gw - 1, Math.floor(((pxMin + px) / cw) * gw));
            if (labels[rowOff + gx] !== comp.id) {
              pd[(py * pw + px) * 4 + 3] = 0;
            }
          }
        }
        pieceCtx.putImageData(pieceImgData, 0, 0);
      } catch {
        // Bezpieczny fallback jeśli getImageData niedostępne
      }
    }

    const newW = (pw / cw) * img.width;
    const newH = (ph / ch) * img.height;
    const localCenterX = img.x + ((pxMin + pw / 2) / cw) * img.width;
    const localCenterY = img.y + ((pyMin + ph / 2) / ch) * img.height;
    const worldCenter = rot ? rotatePoint({ x: localCenterX, y: localCenterY }, origCx, origCy, rot) : { x: localCenterX, y: localCenterY };

    // Zakoduj PNG z limitem rozmiaru 720px dla sprawnego przesyłu przez sieć
    let encodeCanvas = pieceCanvas;
    if (pw > 720 || ph > 720) {
      const s = 720 / Math.max(pw, ph);
      encodeCanvas = document.createElement('canvas');
      encodeCanvas.width = Math.max(1, Math.round(pw * s));
      encodeCanvas.height = Math.max(1, Math.round(ph * s));
      const ectx = encodeCanvas.getContext('2d');
      if (ectx) {
        ectx.drawImage(pieceCanvas, 0, 0, encodeCanvas.width, encodeCanvas.height);
      } else {
        encodeCanvas = pieceCanvas;
      }
    }

    const src = encodeCanvas.toDataURL('image/png');
    const newId = 'img_' + Math.random().toString(36).substring(2, 9);
    imageCache.set(newId, pieceCanvas);

    resultElements.push({
      id: newId,
      type: 'image',
      x: worldCenter.x - newW / 2,
      y: worldCenter.y - newH / 2,
      width: newW,
      height: newH,
      src,
      aspectRatio: newW / Math.max(1, newH),
      rotation: rot,
      timestamp: Date.now(),
      userId: img.userId,
    });
  }

  return resultElements;
}
