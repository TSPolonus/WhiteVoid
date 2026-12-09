import type { Point, ShapeType } from '../types';

function distance(p1: Point, p2: Point): number {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}

function pathLength(points: Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += distance(points[i - 1], points[i]);
  }
  return len;
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (l2 === 0) return distance(p, a);
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)));
}

function rdp(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points;

  let maxDist = 0;
  let index = 0;
  const start = points[0];
  const end = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = distanceToSegment(points[i], start, end);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdp(points.slice(0, index + 1), epsilon);
    const right = rdp(points.slice(index), epsilon);
    return left.slice(0, left.length - 1).concat(right);
  } else {
    return [start, end];
  }
}

/**
 * Obliczenie kąta wewnętrznego w wierzchołku p2 między (p1->p2) a (p2->p3) w stopniach (0 do 180).
 */
export function getVertexAngle(p1: Point, p2: Point, p3: Point): number {
  const a1 = Math.atan2(p1.y - p2.y, p1.x - p2.x);
  const a2 = Math.atan2(p3.y - p2.y, p3.x - p2.x);
  let angle = Math.abs(a1 - a2) * (180 / Math.PI);
  if (angle > 180) angle = 360 - angle;
  return angle;
}

function signedArea(pts: Point[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s * 0.5;
}

function resampleClosedLoop(points: Point[], count: number): Point[] {
  const closed = [...points, points[0]];
  const cum: number[] = [0];
  for (let i = 1; i < closed.length; i++) {
    cum.push(cum[i - 1] + distance(closed[i - 1], closed[i]));
  }
  const total = cum[cum.length - 1];
  if (total < 1e-3) return points.slice(0, count);

  const out: Point[] = [];
  let segIdx = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    while (segIdx < cum.length - 2 && cum[segIdx + 1] < target) {
      segIdx++;
    }
    const segLen = cum[segIdx + 1] - cum[segIdx];
    const t = segLen > 1e-6 ? (target - cum[segIdx]) / segLen : 0;
    const p1 = closed[segIdx];
    const p2 = closed[segIdx + 1];
    out.push({
      x: p1.x + (p2.x - p1.x) * t,
      y: p1.y + (p2.y - p1.y) * t,
    });
  }
  return out;
}

function fitCircleKasa(pts: Point[], fallbackCx: number, fallbackCy: number): { cx: number; cy: number; r: number } {
  const n = pts.length;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxxx = 0, syyy = 0, sxyy = 0, sxxy = 0;
  for (const p of pts) {
    const x = p.x;
    const y = p.y;
    const xx = x * x;
    const yy = y * y;
    sx += x;
    sy += y;
    sxx += xx;
    syy += yy;
    sxy += x * y;
    sxxx += xx * x;
    syyy += yy * y;
    sxyy += x * yy;
    sxxy += xx * y;
  }

  const A = n * sxx - sx * sx;
  const B = n * sxy - sx * sy;
  const C = n * syy - sy * sy;
  const D = 0.5 * (n * (sxxx + sxyy) - sx * (sxx + syy));
  const E = 0.5 * (n * (sxxy + syyy) - sy * (sxx + syy));
  const denom = A * C - B * B;

  if (Math.abs(denom) < 1e-6) {
    const avgR = pts.reduce((acc, p) => acc + Math.hypot(p.x - fallbackCx, p.y - fallbackCy), 0) / Math.max(1, n);
    return { cx: fallbackCx, cy: fallbackCy, r: avgR };
  }

  const cx = (D * C - B * E) / denom;
  const cy = (A * E - B * D) / denom;
  const r = pts.reduce((acc, p) => acc + Math.hypot(p.x - cx, p.y - cy), 0) / Math.max(1, n);
  return { cx, cy, r };
}

function vectorAngleBetweenDeg(v1: Point, v2: Point): number {
  const m1 = Math.hypot(v1.x, v1.y);
  const m2 = Math.hypot(v2.x, v2.y);
  if (m1 < 1e-6 || m2 < 1e-6) return 180;
  const dot = Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / (m1 * m2)));
  return Math.acos(dot) * (180 / Math.PI);
}

function isNearAxis(vec: Point, tolDeg: number): boolean {
  const len = Math.hypot(vec.x, vec.y);
  if (len < 1e-6) return true;
  let deg = Math.abs(Math.atan2(vec.y, vec.x) * (180 / Math.PI));
  deg = deg % 90;
  const distToAxis = Math.min(deg, 90 - deg);
  return distToAxis <= tolDeg;
}

function snapVecToAxis(vec: Point): Point {
  const len = Math.hypot(vec.x, vec.y);
  if (len < 1e-6) return vec;
  if (Math.abs(vec.x) >= Math.abs(vec.y)) {
    return { x: Math.sign(vec.x) * len, y: 0 };
  }
  return { x: 0, y: Math.sign(vec.y) * len };
}

function bboxFromPoints(pts: Point[]): { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

function computePolygonRmsErr(samples: Point[], poly: Point[], normScale: number): number {
  if (poly.length < 3 || samples.length === 0) return Infinity;
  let sumSq = 0;
  for (const p of samples) {
    let minD = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const d = distanceToSegment(p, poly[i], poly[(i + 1) % poly.length]);
      if (d < minD) minD = d;
    }
    sumSq += minD * minD;
  }
  return Math.sqrt(sumSq / samples.length) / Math.max(1, normScale);
}

function detectCyclicCorners(res: Point[]): { corners: { idx: number; pt: Point; angle: number }[]; angles: number[] } {
  const n = res.length;
  const k = 5;
  const angles: number[] = [];
  for (let i = 0; i < n; i++) {
    const pPrev = res[(i - k + n) % n];
    const pCurr = res[i];
    const pNext = res[(i + k) % n];
    angles.push(getVertexAngle(pPrev, pCurr, pNext));
  }

  const candidates: { idx: number; pt: Point; angle: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = angles[i];
    if (a >= 138) continue;
    let isMin = true;
    for (let j = -6; j <= 6; j++) {
      if (j !== 0 && angles[(i + j + n) % n] < a) {
        isMin = false;
        break;
      }
    }
    if (isMin) {
      candidates.push({ idx: i, pt: res[i], angle: a });
    }
  }

  // Filtracja minimalnego odstępu wzdłuż obwodu (zachowujemy najostrzejsze rogi)
  candidates.sort((a, b) => a.angle - b.angle);
  const kept: { idx: number; pt: Point; angle: number }[] = [];
  for (const c of candidates) {
    const tooClose = kept.some((existing) => {
      const diff = Math.abs(existing.idx - c.idx);
      const cyclicDiff = Math.min(diff, n - diff);
      return cyclicDiff < 8;
    });
    if (!tooClose) {
      kept.push(c);
    }
  }
  kept.sort((a, b) => a.idx - b.idx);
  return { corners: kept, angles };
}

function cyclicRdpCorners(res: Point[], angles: number[], bboxDiag: number): Point[] {
  const n = res.length;
  let startIdx = 0;
  let bestAng = Infinity;
  for (let i = 0; i < n; i++) {
    if (angles[i] < bestAng) {
      bestAng = angles[i];
      startIdx = i;
    }
  }

  const rotated: Point[] = [];
  for (let i = 0; i < n; i++) {
    rotated.push(res[(startIdx + i) % n]);
  }
  rotated.push(rotated[0]);

  const eps = Math.max(6, bboxDiag * 0.042);
  let simp = rdp(rotated, eps);
  if (simp.length > 1) {
    simp = simp.slice(0, simp.length - 1);
  }

  // Scal bliskie wierzchołki
  const minVertDist = bboxDiag * 0.13;
  let merged = true;
  while (merged && simp.length > 3) {
    merged = false;
    for (let i = 0; i < simp.length; i++) {
      const nextIdx = (i + 1) % simp.length;
      if (distance(simp[i], simp[nextIdx]) < minVertDist) {
        const mid = {
          x: (simp[i].x + simp[nextIdx].x) / 2,
          y: (simp[i].y + simp[nextIdx].y) / 2,
        };
        if (nextIdx === 0) {
          simp[0] = mid;
          simp.pop();
        } else {
          simp.splice(i, 2, mid);
        }
        merged = true;
        break;
      }
    }
  }

  // Usuń punkty niemal współliniowe (> 152°)
  let pruned = true;
  while (pruned && simp.length > 3) {
    pruned = false;
    for (let i = 0; i < simp.length; i++) {
      const prev = simp[(i - 1 + simp.length) % simp.length];
      const curr = simp[i];
      const next = simp[(i + 1) % simp.length];
      if (getVertexAngle(prev, curr, next) > 152) {
        simp.splice(i, 1);
        pruned = true;
        break;
      }
    }
  }

  return simp;
}

export interface DetectedShapeResult {
  shapeType: ShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  points?: Point[];
}

function simplifyOpenPath(pts: Point[], bboxDiag: number): Point[] {
  if (pts.length <= 2) return pts;
  const eps = Math.max(10, bboxDiag * 0.065);
  const simp = rdp(pts, eps);

  // Odrzuć mikro-haczyki na początku lub końcu kreski od oderwania rysika
  const minEndSeg = Math.max(10, bboxDiag * 0.055);
  while (simp.length > 3 && distance(simp[0], simp[1]) < minEndSeg) {
    simp.shift();
  }
  while (simp.length > 3 && distance(simp[simp.length - 1], simp[simp.length - 2]) < minEndSeg) {
    simp.pop();
  }

  let pruned = true;
  while (pruned && simp.length > 3) {
    pruned = false;
    for (let i = 1; i < simp.length - 1; i++) {
      if (getVertexAngle(simp[i - 1], simp[i], simp[i + 1]) > 162) {
        simp.splice(i, 1);
        pruned = true;
        break;
      }
    }
  }
  return simp;
}

function detectOpenAngle(pts: Point[], bboxDiag: number): DetectedShapeResult | null {
  if (pts.length < 4) return null;
  const p0 = pts[0];
  const pn = pts[pts.length - 1];

  const candidateIndices: number[] = [];
  let maxDist = 0;
  let farthestIdx = -1;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distanceToSegment(pts[i], p0, pn);
    if (d > maxDist) {
      maxDist = d;
      farthestIdx = i;
    }
  }
  if (farthestIdx > 0 && farthestIdx < pts.length - 1 && maxDist >= Math.max(10, bboxDiag * 0.10)) {
    candidateIndices.push(farthestIdx);
  }

  const openRdp = simplifyOpenPath(pts, bboxDiag);
  if (openRdp.length === 3) {
    let bestRdpIdx = -1;
    let bestRdpD = Infinity;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = distance(pts[i], openRdp[1]);
      if (d < bestRdpD) {
        bestRdpD = d;
        bestRdpIdx = i;
      }
    }
    if (bestRdpIdx > 0 && bestRdpIdx < pts.length - 1 && !candidateIndices.includes(bestRdpIdx)) {
      candidateIndices.push(bestRdpIdx);
    }
  }

  for (const cornerIdx of candidateIndices) {
    const corner = pts[cornerIdx];
    const arm1 = pts.slice(0, cornerIdx + 1);
    const arm2 = pts.slice(cornerIdx);
    const arm1Len = distance(p0, corner);
    const arm2Len = distance(corner, pn);
    if (arm1Len < 18 || arm2Len < 18) continue;

    // Zabezpieczenie przed rozpoznaniem w pełni domkniętej pętli jako kąta otwartego
    if (distance(p0, pn) < Math.max(16, Math.min(arm1Len, arm2Len) * 0.12)) {
      continue;
    }

    const cornerAngle = getVertexAngle(p0, corner, pn);
    if (cornerAngle < 10 || cornerAngle > 168) continue;

    let maxDev1 = 0;
    let sqSum1 = 0;
    for (const p of arm1) {
      const d = distanceToSegment(p, p0, corner);
      if (d > maxDev1) maxDev1 = d;
      sqSum1 += d * d;
    }
    const rmsDev1 = Math.sqrt(sqSum1 / Math.max(1, arm1.length));

    let maxDev2 = 0;
    let sqSum2 = 0;
    for (const p of arm2) {
      const d = distanceToSegment(p, corner, pn);
      if (d > maxDev2) maxDev2 = d;
      sqSum2 += d * d;
    }
    const rmsDev2 = Math.sqrt(sqSum2 / Math.max(1, arm2.length));

    if (
      maxDev1 >= Math.max(22, arm1Len * 0.22) ||
      rmsDev1 >= Math.max(12, arm1Len * 0.13) ||
      pathLength(arm1) / Math.max(1, arm1Len) >= 1.32 ||
      maxDev2 >= Math.max(22, arm2Len * 0.22) ||
      rmsDev2 >= Math.max(12, arm2Len * 0.13) ||
      pathLength(arm2) / Math.max(1, arm2Len) >= 1.32
    ) {
      continue;
    }

    // Nie przechwytuj typowej strzałki (bardzo mały grot na końcu długiego ramienia)
    if (cornerAngle < 48 && arm2Len < arm1Len * 0.28 && arm2Len < bboxDiag * 0.28) {
      continue;
    }

    const verts = [p0, corner, pn];
    const vbb = bboxFromPoints(verts);
    return {
      shapeType: 'angle',
      x: vbb.minX,
      y: vbb.minY,
      width: vbb.width,
      height: vbb.height,
      points: verts,
    };
  }
  return null;
}

export function detectShape(rawPoints: Point[]): DetectedShapeResult | null {
  if (rawPoints.length < 5) return null;

  // 1. Filtrowanie mikroskopijnych drgań rysika / palca
  const points: Point[] = [rawPoints[0]];
  for (let i = 1; i < rawPoints.length; i++) {
    if (distance(rawPoints[i], points[points.length - 1]) >= 2.5) {
      points.push(rawPoints[i]);
    }
  }

  if (points.length < 5) return null;

  const totalLen = pathLength(points);
  if (totalLen < 40) return null;

  let bb = bboxFromPoints(points);
  let bboxDiag = Math.hypot(bb.width, bb.height);

  // Sprawdź prostą linię lub otwarty kąt ZANIM przycinanie ogona lub test domknięcia zamkną go w trójkąt
  const rawP0 = points[0];
  const rawPn = points[points.length - 1];
  const rawStartEnd = distance(rawP0, rawPn);

  let rawMaxLineDist = 0;
  for (const p of points) {
    const d = distanceToSegment(p, rawP0, rawPn);
    if (d > rawMaxLineDist) rawMaxLineDist = d;
  }
  if (
    rawMaxLineDist < Math.max(14, rawStartEnd * 0.15) &&
    totalLen / Math.max(1, rawStartEnd) < 1.25
  ) {
    return {
      shapeType: 'line',
      x: Math.min(rawP0.x, rawPn.x),
      y: Math.min(rawP0.y, rawPn.y),
      width: Math.max(1, Math.abs(rawPn.x - rawP0.x)),
      height: Math.max(1, Math.abs(rawPn.y - rawP0.y)),
      points: [rawP0, rawPn],
    };
  }

  const preOpenAngle = detectOpenAngle(points, bboxDiag);
  if (preOpenAngle) {
    return preOpenAngle;
  }

  // Przycinanie ogona (overshoot): jeśli ostatnie 25% punktów przechodzi blisko p0, obetnij ogon
  let trimmedPoints = points;
  let hasOvershoot = false;
  if (points.length >= 10) {
    const checkStart = Math.floor(points.length * 0.72);
    const snapTol = Math.max(22, bboxDiag * 0.14);
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = checkStart; i < points.length; i++) {
      const d = distance(points[i], points[0]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1 && bestDist < snapTol && bestIdx >= 5) {
      hasOvershoot = true;
      trimmedPoints = points.slice(0, bestIdx + 1);
      bb = bboxFromPoints(trimmedPoints);
      bboxDiag = Math.hypot(bb.width, bb.height);
    }
  }

  const p0 = trimmedPoints[0];
  const pn = trimmedPoints[trimmedPoints.length - 1];
  const startEndDist = distance(p0, pn);

  // Sprawdź otwarty kąt (dwa proste ramiona połączone w wierzchołku) przed testem domknięcia,
  // aby ostry kąt (np. 25°-45°) nie został błędnie domknięty w trójkąt
  if (!hasOvershoot) {
    const preAngle = detectOpenAngle(trimmedPoints, bboxDiag);
    if (preAngle && preAngle.points && preAngle.points.length >= 3) {
      const arm1Len = distance(preAngle.points[0], preAngle.points[1]);
      const arm2Len = distance(preAngle.points[1], preAngle.points[2]);
      if (startEndDist > Math.max(24, Math.min(arm1Len, arm2Len) * 0.30)) {
        return preAngle;
      }
    }
  }

  const isClosed =
    hasOvershoot ||
    startEndDist < Math.max(45, bboxDiag * 0.35, totalLen * 0.28);

  // 2. ŚCIEŻKA OTWARTA: Prosta Linia, Kąt (2 ramiona) lub Strzałka
  if (!isClosed) {
    let maxLineDist = 0;
    for (const p of trimmedPoints) {
      const d = distanceToSegment(p, p0, pn);
      if (d > maxLineDist) maxLineDist = d;
    }

    if (
      maxLineDist < Math.max(14, startEndDist * 0.15) &&
      pathLength(trimmedPoints) / Math.max(1, startEndDist) < 1.25
    ) {
      return {
        shapeType: 'line',
        x: Math.min(p0.x, pn.x),
        y: Math.min(p0.y, pn.y),
        width: Math.max(1, Math.abs(pn.x - p0.x)),
        height: Math.max(1, Math.abs(pn.y - p0.y)),
        points: [p0, pn],
      };
    }

    const openAngle = detectOpenAngle(trimmedPoints, bboxDiag);
    if (openAngle) {
      return openAngle;
    }

    // Sprawdź grot strzałki
    const simp = rdp(trimmedPoints, bboxDiag * 0.08);
    if (simp.length >= 3 && simp.length <= 6) {
      const pStemStart = simp[0];
      const pTip = simp[simp.length - 2];
      const pWing = simp[simp.length - 1];
      const stemDist = distance(pStemStart, pTip);
      const wingDist = distance(pTip, pWing);
      if (
        getVertexAngle(pStemStart, pTip, pWing) < 62 &&
        stemDist > wingDist * 2.0 &&
        wingDist < bboxDiag * 0.45
      ) {
        return {
          shapeType: 'arrow',
          x: Math.min(pStemStart.x, pTip.x),
          y: Math.min(pStemStart.y, pTip.y),
          width: Math.max(1, Math.abs(pTip.x - pStemStart.x)),
          height: Math.max(1, Math.abs(pTip.y - pStemStart.y)),
          points: [pStemStart, pTip],
        };
      }
    }

    return null;
  }

  // 3. ŚCIEŻKA ZAMKNIĘTA: Równomierne próbkowanie M = 96 + stały kierunek CCW
  let res = resampleClosedLoop(trimmedPoints, 96);
  const rawArea = signedArea(res);
  if (rawArea < 0) {
    res = res.slice().reverse();
  }
  const area = Math.abs(rawArea);
  let perim = 0;
  for (let i = 0; i < res.length; i++) {
    perim += distance(res[i], res[(i + 1) % res.length]);
  }
  const compactness = perim > 1 ? (4 * Math.PI * area) / (perim * perim) : 0;

  let cx = 0;
  let cy = 0;
  for (const p of res) {
    cx += p.x;
    cy += p.y;
  }
  cx /= res.length;
  cy /= res.length;

  // PCA (niezależne od obrotu osie główne i stosunek wymiarów)
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of res) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  sxx /= res.length;
  syy /= res.length;
  sxy /= res.length;

  const trace = sxx + syy;
  const diff = sxx - syy;
  const disc = Math.sqrt(diff * diff + 4 * sxy * sxy);
  const lam1 = Math.max(1e-3, (trace + disc) / 2);
  const lam2 = Math.max(1e-3, (trace - disc) / 2);
  const majorAxis = Math.sqrt(lam1);
  const minorAxis = Math.sqrt(lam2);
  const pcaAspect = minorAxis / majorAxis;

  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  // Dopasowanie okręgu (Kåsa least-squares)
  const kasa = fitCircleKasa(res, cx, cy);
  let circleSqErr = 0;
  for (const p of res) {
    const d = Math.hypot(p.x - kasa.cx, p.y - kasa.cy) - kasa.r;
    circleSqErr += d * d;
  }
  const circleRmsErr = Math.sqrt(circleSqErr / res.length) / Math.max(1, kasa.r);

  // Dopasowanie elipsy w układzie PCA
  const semiA = Math.max(1, Math.SQRT2 * majorAxis);
  const semiB = Math.max(1, Math.SQRT2 * minorAxis);
  let ellipseSqErr = 0;
  for (const p of res) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const u = dx * cosT + dy * sinT;
    const v = -dx * sinT + dy * cosT;
    const eNorm = Math.sqrt((u * u) / (semiA * semiA) + (v * v) / (semiB * semiB)) - 1;
    ellipseSqErr += eNorm * eNorm;
  }
  const ellipseRmsErr = Math.sqrt(ellipseSqErr / res.length);

  // Detekcja narożników (cykliczna + cykliczny RDP)
  const { corners: realSharpCorners, angles } = detectCyclicCorners(res);
  const rdpVerts = cyclicRdpCorners(res, angles, bboxDiag);
  const polyRmsErr = computePolygonRmsErr(res, rdpVerts, bboxDiag / 2);

  // 4. DECYZJA: OKRĄG / ELIPSA vs WIELOKĄT
  const isSmoothCircleOrEllipse =
    (realSharpCorners.length <= 1 &&
      (circleRmsErr < 0.15 || ellipseRmsErr < 0.17 || compactness > 0.84)) ||
    (compactness > 0.88 &&
      circleRmsErr < 0.09 &&
      circleRmsErr < polyRmsErr * 1.15 &&
      pcaAspect >= 0.80);

  if (isSmoothCircleOrEllipse) {
    if (pcaAspect >= 0.78 && circleRmsErr < 0.14) {
      const r = Math.max(6, kasa.r);
      return {
        shapeType: 'circle',
        x: kasa.cx - r,
        y: kasa.cy - r,
        width: r * 2,
        height: r * 2,
        points: [
          { x: kasa.cx, y: kasa.cy },
          { x: kasa.cx + r, y: kasa.cy },
        ],
      };
    }
    return {
      shapeType: 'ellipse',
      x: bb.minX,
      y: bb.minY,
      width: Math.max(12, bb.width),
      height: Math.max(12, bb.height),
    };
  }

  // Wybór wierzchołków wielokąta
  let verts: Point[];
  if (rdpVerts.length >= 3 && rdpVerts.length <= 8 && polyRmsErr < 0.12) {
    verts = rdpVerts;
  } else if (realSharpCorners.length >= 3) {
    verts = realSharpCorners.map((c) => c.pt);
  } else {
    verts = rdpVerts;
  }

  // 5. TRÓJKĄT (nigdy nie domykaj otwartego 2-ramiennego kąta w trójkąt!)
  if (verts.length === 3) {
    const openRdp = simplifyOpenPath(points, bboxDiag);
    const isTrulyClosedTriangle =
      openRdp.length >= 4 && (hasOvershoot || startEndDist < Math.max(38, totalLen * 0.16));
    if (!isTrulyClosedTriangle) {
      let angleVerts: Point[];
      if (openRdp.length === 3) {
        angleVerts = openRdp;
      } else {
        let cornerIdx = Math.floor(points.length / 2);
        let maxDist = -1;
        for (let i = 1; i < points.length - 1; i++) {
          const d = distanceToSegment(points[i], rawP0, rawPn);
          if (d > maxDist) {
            maxDist = d;
            cornerIdx = i;
          }
        }
        angleVerts = [rawP0, points[cornerIdx], rawPn];
      }
      const abb = bboxFromPoints(angleVerts);
      return {
        shapeType: 'angle',
        x: abb.minX,
        y: abb.minY,
        width: abb.width,
        height: abb.height,
        points: angleVerts,
      };
    }

    const vbb = bboxFromPoints(verts);
    return {
      shapeType: 'triangle',
      x: vbb.minX,
      y: vbb.minY,
      width: vbb.width,
      height: vbb.height,
      points: verts,
    };
  }

  // 6. CZWOROKĄTY (Kwadrat, Prostokąt, Romb, Równoległobok, Trapez)
  if (verts.length === 4) {
    // Uporządkuj wierzchołki zgodnie z ruchem wskazówek / CCW wokół środka
    const qCx = verts.reduce((s, v) => s + v.x, 0) / 4;
    const qCy = verts.reduce((s, v) => s + v.y, 0) / 4;
    const quad = verts.slice().sort(
      (a, b) => Math.atan2(a.y - qCy, a.x - qCx) - Math.atan2(b.y - qCy, b.x - qCx)
    );

    const edges: Point[] = [];
    const lens: number[] = [];
    const angs: number[] = [];
    for (let i = 0; i < 4; i++) {
      const curr = quad[i];
      const next = quad[(i + 1) % 4];
      const prev = quad[(i + 3) % 4];
      edges.push({ x: next.x - curr.x, y: next.y - curr.y });
      lens.push(distance(curr, next));
      angs.push(getVertexAngle(prev, curr, next));
    }

    const par02 = vectorAngleBetweenDeg(edges[0], { x: -edges[2].x, y: -edges[2].y });
    const par13 = vectorAngleBetweenDeg(edges[1], { x: -edges[3].x, y: -edges[3].y });
    const opp02 = Math.min(lens[0], lens[2]) / Math.max(1, Math.max(lens[0], lens[2]));
    const opp13 = Math.min(lens[1], lens[3]) / Math.max(1, Math.max(lens[1], lens[3]));
    const allSidesRatio = Math.min(...lens) / Math.max(1, Math.max(...lens));

    const allRight = angs.every((ang) => ang >= 76 && ang <= 104);
    const d1 = { x: quad[2].x - quad[0].x, y: quad[2].y - quad[0].y };
    const d2 = { x: quad[3].x - quad[1].x, y: quad[3].y - quad[1].y };
    const diagAngle = vectorAngleBetweenDeg(d1, d2);
    const diagsAxisAligned = isNearAxis(d1, 18) && isNearAxis(d2, 18);
    const sidesAxisAligned = edges.every((e) => isNearAxis(e, 15));

    // A. ROMB (diament osiowy lub pochylony)
    if (
      allSidesRatio >= 0.76 &&
      ((par02 < 24 && par13 < 24) || (diagAngle >= 72 && diagAngle <= 108)) &&
      !(allRight && !diagsAxisAligned)
    ) {
      if (diagsAxisAligned) {
        const horizDiag = Math.abs(d1.x) >= Math.abs(d2.x) ? d1 : d2;
        const vertDiag = horizDiag === d1 ? d2 : d1;
        const rx = Math.max(10, Math.hypot(horizDiag.x, horizDiag.y) / 2);
        const ry = Math.max(10, Math.hypot(vertDiag.x, vertDiag.y) / 2);
        const pts: Point[] = [
          { x: qCx, y: qCy - ry },
          { x: qCx + rx, y: qCy },
          { x: qCx, y: qCy + ry },
          { x: qCx - rx, y: qCy },
        ];
        const dbb = bboxFromPoints(pts);
        return {
          shapeType: 'diamond',
          x: dbb.minX,
          y: dbb.minY,
          width: dbb.width,
          height: dbb.height,
          points: pts,
        };
      } else {
        // Romb pochylony: równoboczny równoległobok
        let u = { x: (edges[0].x - edges[2].x) / 2, y: (edges[0].y - edges[2].y) / 2 };
        let v = { x: (edges[1].x - edges[3].x) / 2, y: (edges[1].y - edges[3].y) / 2 };
        if (isNearAxis(u, 14)) u = snapVecToAxis(u);
        if (isNearAxis(v, 14)) v = snapVecToAxis(v);
        const uLen = Math.hypot(u.x, u.y) || 1;
        const vLen = Math.hypot(v.x, v.y) || 1;
        const sideLen = (uLen + vLen) / 2;
        u = { x: (u.x / uLen) * sideLen, y: (u.y / uLen) * sideLen };
        v = { x: (v.x / vLen) * sideLen, y: (v.y / vLen) * sideLen };
        const pts: Point[] = [
          { x: qCx - u.x / 2 - v.x / 2, y: qCy - u.y / 2 - v.y / 2 },
          { x: qCx + u.x / 2 - v.x / 2, y: qCy + u.y / 2 - v.y / 2 },
          { x: qCx + u.x / 2 + v.x / 2, y: qCy + u.y / 2 + v.y / 2 },
          { x: qCx - u.x / 2 + v.x / 2, y: qCy - u.y / 2 + v.y / 2 },
        ];
        const dbb = bboxFromPoints(pts);
        return {
          shapeType: 'diamond',
          x: dbb.minX,
          y: dbb.minY,
          width: dbb.width,
          height: dbb.height,
          points: pts,
        };
      }
    }

    // B. KWADRAT
    if (allRight && allSidesRatio >= 0.78) {
      const s = (lens[0] + lens[1] + lens[2] + lens[3]) / 4;
      if (sidesAxisAligned) {
        const pts: Point[] = [
          { x: qCx - s / 2, y: qCy - s / 2 },
          { x: qCx + s / 2, y: qCy - s / 2 },
          { x: qCx + s / 2, y: qCy + s / 2 },
          { x: qCx - s / 2, y: qCy + s / 2 },
        ];
        return {
          shapeType: 'square',
          x: qCx - s / 2,
          y: qCy - s / 2,
          width: s,
          height: s,
          points: pts,
        };
      } else {
        // Obrócony kwadrat
        const uRaw = { x: (edges[0].x - edges[2].x) / 2, y: (edges[0].y - edges[2].y) / 2 };
        const uLen = Math.hypot(uRaw.x, uRaw.y) || 1;
        const ux = uRaw.x / uLen;
        const uy = uRaw.y / uLen;
        // Prostopadła zgodna z orientacją v
        const vRaw = { x: (edges[1].x - edges[3].x) / 2, y: (edges[1].y - edges[3].y) / 2 };
        let vx = -uy;
        let vy = ux;
        if (vx * vRaw.x + vy * vRaw.y < 0) {
          vx = -vx;
          vy = -vy;
        }
        const hs = s / 2;
        const pts: Point[] = [
          { x: qCx - ux * hs - vx * hs, y: qCy - uy * hs - vy * hs },
          { x: qCx + ux * hs - vx * hs, y: qCy + uy * hs - vy * hs },
          { x: qCx + ux * hs + vx * hs, y: qCy + uy * hs + vy * hs },
          { x: qCx - ux * hs + vx * hs, y: qCy - uy * hs + vy * hs },
        ];
        const sbb = bboxFromPoints(pts);
        return {
          shapeType: 'square',
          x: sbb.minX,
          y: sbb.minY,
          width: sbb.width,
          height: sbb.height,
          points: pts,
        };
      }
    }

    // C. PROSTOKĄT
    if (allRight) {
      if (sidesAxisAligned) {
        const qbb = bboxFromPoints(quad);
        return {
          shapeType: 'rectangle',
          x: qbb.minX,
          y: qbb.minY,
          width: qbb.width,
          height: qbb.height,
          points: [
            { x: qbb.minX, y: qbb.minY },
            { x: qbb.maxX, y: qbb.minY },
            { x: qbb.maxX, y: qbb.maxY },
            { x: qbb.minX, y: qbb.maxY },
          ],
        };
      } else {
        const uRaw = { x: (edges[0].x - edges[2].x) / 2, y: (edges[0].y - edges[2].y) / 2 };
        const vRaw = { x: (edges[1].x - edges[3].x) / 2, y: (edges[1].y - edges[3].y) / 2 };
        const w = (lens[0] + lens[2]) / 2;
        const h = (lens[1] + lens[3]) / 2;
        const uLen = Math.hypot(uRaw.x, uRaw.y) || 1;
        const ux = uRaw.x / uLen;
        const uy = uRaw.y / uLen;
        let vx = -uy;
        let vy = ux;
        if (vx * vRaw.x + vy * vRaw.y < 0) {
          vx = -vx;
          vy = -vy;
        }
        const hw = w / 2;
        const hh = h / 2;
        const pts: Point[] = [
          { x: qCx - ux * hw - vx * hh, y: qCy - uy * hw - vy * hh },
          { x: qCx + ux * hw - vx * hh, y: qCy + uy * hw - vy * hh },
          { x: qCx + ux * hw + vx * hh, y: qCy + uy * hw + vy * hh },
          { x: qCx - ux * hw + vx * hh, y: qCy - uy * hw + vy * hh },
        ];
        const rbb = bboxFromPoints(pts);
        return {
          shapeType: 'rectangle',
          x: rbb.minX,
          y: rbb.minY,
          width: rbb.width,
          height: rbb.height,
          points: pts,
        };
      }
    }

    // D. RÓWNOLEGŁOBOK
    if (par02 < 25 && par13 < 25 && opp02 >= 0.70 && opp13 >= 0.70) {
      let u = { x: (edges[0].x - edges[2].x) / 2, y: (edges[0].y - edges[2].y) / 2 };
      let v = { x: (edges[1].x - edges[3].x) / 2, y: (edges[1].y - edges[3].y) / 2 };
      if (isNearAxis(u, 14)) u = snapVecToAxis(u);
      if (isNearAxis(v, 14)) v = snapVecToAxis(v);
      const pts: Point[] = [
        { x: qCx - u.x / 2 - v.x / 2, y: qCy - u.y / 2 - v.y / 2 },
        { x: qCx + u.x / 2 - v.x / 2, y: qCy + u.y / 2 - v.y / 2 },
        { x: qCx + u.x / 2 + v.x / 2, y: qCy + u.y / 2 + v.y / 2 },
        { x: qCx - u.x / 2 + v.x / 2, y: qCy - u.y / 2 + v.y / 2 },
      ];
      const pbb = bboxFromPoints(pts);
      return {
        shapeType: 'parallelogram',
        x: pbb.minX,
        y: pbb.minY,
        width: pbb.width,
        height: pbb.height,
        points: pts,
      };
    }

    // E. TRAPEZ (dokładnie jedna para boków równoległa)
    const pair02Parallel = par02 < 20;
    const pair13Parallel = par13 < 20;
    if (pair02Parallel !== pair13Parallel) {
      const snappedQuad = quad.map((p) => ({ ...p }));
      if (pair02Parallel) {
        let dir = { x: edges[0].x - edges[2].x, y: edges[0].y - edges[2].y };
        if (isNearAxis(dir, 14)) dir = snapVecToAxis(dir);
        const dLen = Math.hypot(dir.x, dir.y) || 1;
        const ux = dir.x / dLen;
        const uy = dir.y / dLen;
        const midTop = { x: (quad[0].x + quad[1].x) / 2, y: (quad[0].y + quad[1].y) / 2 };
        const midBot = { x: (quad[2].x + quad[3].x) / 2, y: (quad[2].y + quad[3].y) / 2 };
        snappedQuad[0] = { x: midTop.x - ux * (lens[0] / 2), y: midTop.y - uy * (lens[0] / 2) };
        snappedQuad[1] = { x: midTop.x + ux * (lens[0] / 2), y: midTop.y + uy * (lens[0] / 2) };
        snappedQuad[2] = { x: midBot.x + ux * (lens[2] / 2), y: midBot.y + uy * (lens[2] / 2) };
        snappedQuad[3] = { x: midBot.x - ux * (lens[2] / 2), y: midBot.y - uy * (lens[2] / 2) };
      } else {
        let dir = { x: edges[1].x - edges[3].x, y: edges[1].y - edges[3].y };
        if (isNearAxis(dir, 14)) dir = snapVecToAxis(dir);
        const dLen = Math.hypot(dir.x, dir.y) || 1;
        const vx = dir.x / dLen;
        const vy = dir.y / dLen;
        const midRight = { x: (quad[1].x + quad[2].x) / 2, y: (quad[1].y + quad[2].y) / 2 };
        const midLeft = { x: (quad[3].x + quad[0].x) / 2, y: (quad[3].y + quad[0].y) / 2 };
        snappedQuad[1] = { x: midRight.x - vx * (lens[1] / 2), y: midRight.y - vy * (lens[1] / 2) };
        snappedQuad[2] = { x: midRight.x + vx * (lens[1] / 2), y: midRight.y + vy * (lens[1] / 2) };
        snappedQuad[3] = { x: midLeft.x + vx * (lens[3] / 2), y: midLeft.y + vy * (lens[3] / 2) };
        snappedQuad[0] = { x: midLeft.x - vx * (lens[3] / 2), y: midLeft.y - vy * (lens[3] / 2) };
      }
      const tbb = bboxFromPoints(snappedQuad);
      return {
        shapeType: 'trapezoid',
        x: tbb.minX,
        y: tbb.minY,
        width: tbb.width,
        height: tbb.height,
        points: snappedQuad,
      };
    }

    // F. Inny czworokąt
    const qbb = bboxFromPoints(quad);
    return {
      shapeType: 'polygon',
      x: qbb.minX,
      y: qbb.minY,
      width: qbb.width,
      height: qbb.height,
      points: quad,
    };
  }

  // 7. PIĘCIOKĄT (5 wierzchołków)
  if (verts.length === 5) {
    const vbb = bboxFromPoints(verts);
    return {
      shapeType: 'polygon',
      x: vbb.minX,
      y: vbb.minY,
      width: vbb.width,
      height: vbb.height,
      points: verts,
    };
  }

  // 8. SZEŚCIOKĄT (6 wierzchołków)
  if (verts.length === 6) {
    const vbb = bboxFromPoints(verts);
    return {
      shapeType: 'hexagon',
      x: vbb.minX,
      y: vbb.minY,
      width: vbb.width,
      height: vbb.height,
      points: verts,
    };
  }

  // 9. GWIAZDA lub WIELOKĄT (7–10 wierzchołków)
  if (verts.length >= 7 && verts.length <= 10) {
    const dFromCenter = verts.map((pt) => distance(pt, { x: cx, y: cy }));
    const maxR = Math.max(...dFromCenter);
    const minR = Math.min(...dFromCenter);
    if (minR / (maxR || 1) < 0.65) {
      return {
        shapeType: 'star',
        x: bb.minX,
        y: bb.minY,
        width: bb.width,
        height: bb.height,
      };
    }
    const vbb = bboxFromPoints(verts);
    return {
      shapeType: 'polygon',
      x: vbb.minX,
      y: vbb.minY,
      width: vbb.width,
      height: vbb.height,
      points: verts,
    };
  }

  // 10. FALLBACK: Okrąg lub Elipsa
  if (circleRmsErr < 0.20 && pcaAspect >= 0.75) {
    const r = Math.max(6, kasa.r);
    return {
      shapeType: 'circle',
      x: kasa.cx - r,
      y: kasa.cy - r,
      width: r * 2,
      height: r * 2,
      points: [
        { x: kasa.cx, y: kasa.cy },
        { x: kasa.cx + r, y: kasa.cy },
      ],
    };
  }

  if (ellipseRmsErr < 0.24) {
    return {
      shapeType: 'ellipse',
      x: bb.minX,
      y: bb.minY,
      width: Math.max(12, bb.width),
      height: Math.max(12, bb.height),
    };
  }

  if (verts.length >= 3) {
    const vbb = bboxFromPoints(verts);
    return {
      shapeType: 'polygon',
      x: vbb.minX,
      y: vbb.minY,
      width: vbb.width,
      height: vbb.height,
      points: verts,
    };
  }

  return null;
}
