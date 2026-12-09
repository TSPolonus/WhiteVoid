import type {
  CanvasElement,
  StrokeElement,
  ShapeElement,
  ImageElement,
  TextElement,
  TextFontFamily,
  ViewportTransform,
  LaserPoint,
  RemoteCursor,
  Point,
} from '../types';

export type ResizeHandle =
  | 'tl'
  | 'tr'
  | 'bl'
  | 'br'
  | 't'
  | 'b'
  | 'l'
  | 'r'
  | 'rotate'
  | 'radius'
  | string;

export function screenToWorld(
  screenX: number,
  screenY: number,
  transform: ViewportTransform
): Point {
  return {
    x: (screenX - transform.x) / transform.scale,
    y: (screenY - transform.y) / transform.scale,
  };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  transform: ViewportTransform
): Point {
  return {
    x: worldX * transform.scale + transform.x,
    y: worldY * transform.scale + transform.y,
  };
}

function parseHexOrRgbColor(color: string): { r: number; g: number; b: number } {
  const trimmed = (color || '').trim();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16) || 0,
        g: parseInt(hex[1] + hex[1], 16) || 0,
        b: parseInt(hex[2] + hex[2], 16) || 0,
      };
    }
    if (hex.length >= 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16) || 0,
        g: parseInt(hex.slice(2, 4), 16) || 0,
        b: parseInt(hex.slice(4, 6), 16) || 0,
      };
    }
  }
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return {
      r: Math.min(255, Math.max(0, Number(rgbMatch[1]))),
      g: Math.min(255, Math.max(0, Number(rgbMatch[2]))),
      b: Math.min(255, Math.max(0, Number(rgbMatch[3]))),
    };
  }
  return { r: 255, g: 255, b: 255 };
}

function getAdaptiveGridColor(backgroundColor: string, gridType: 'dots' | 'lines'): string {
  const { r, g, b } = parseHexOrRgbColor(backgroundColor);
  const brightness = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

  if (brightness < 0.06) {
    return gridType === 'dots' ? 'rgba(255, 255, 255, 0.38)' : 'rgba(255, 255, 255, 0.22)';
  }
  if (brightness < 0.35) {
    return gridType === 'dots' ? 'rgba(226, 232, 240, 0.34)' : 'rgba(226, 232, 240, 0.18)';
  }
  if (brightness < 0.62) {
    const contrastWhite = 1.05 / (luminance + 0.05);
    const contrastDark = (luminance + 0.05) / 0.065;
    if (contrastWhite >= contrastDark) {
      return gridType === 'dots' ? 'rgba(255, 255, 255, 0.42)' : 'rgba(255, 255, 255, 0.26)';
    }
    return gridType === 'dots' ? 'rgba(15, 23, 42, 0.38)' : 'rgba(15, 23, 42, 0.24)';
  }
  if (brightness < 0.85) {
    return gridType === 'dots' ? 'rgba(15, 23, 42, 0.30)' : 'rgba(15, 23, 42, 0.17)';
  }
  return gridType === 'dots' ? 'rgba(15, 23, 42, 0.24)' : 'rgba(15, 23, 42, 0.12)';
}

export function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  transform: ViewportTransform,
  gridType: 'dots' | 'lines' | 'none',
  gridSize: number = 32,
  backgroundColorOrIsDark: string | boolean = '#ffffff'
) {
  if (gridType === 'none') return;

  ctx.save();
  const scaledGrid = gridSize * transform.scale;

  if (scaledGrid < 10) {
    ctx.restore();
    return;
  }

  const offsetX = ((transform.x % scaledGrid) + scaledGrid) % scaledGrid;
  const offsetY = ((transform.y % scaledGrid) + scaledGrid) % scaledGrid;

  const bgColor =
    typeof backgroundColorOrIsDark === 'boolean'
      ? backgroundColorOrIsDark
        ? '#0f172a'
        : '#ffffff'
      : backgroundColorOrIsDark;
  const color = getAdaptiveGridColor(bgColor, gridType);

  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;

  if (gridType === 'dots') {
    const dotRadius = Math.max(1.15, Math.min(2.6, 1.35 * transform.scale));
    for (let x = offsetX; x < width; x += scaledGrid) {
      for (let y = offsetY; y < height; y += scaledGrid) {
        ctx.beginPath();
        ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (gridType === 'lines') {
    ctx.beginPath();
    for (let x = offsetX; x < width; x += scaledGrid) {
      const px = Math.round(x) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    for (let y = offsetY; y < height; y += scaledGrid) {
      const py = Math.round(y) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();
  }

  ctx.restore();
}

export function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: StrokeElement,
  currentBgColor?: string
) {
  if (stroke.points.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const effectiveColor = stroke.tool === 'eraser' ? (currentBgColor || stroke.color || '#ffffff') : stroke.color;
  ctx.strokeStyle = effectiveColor;

  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = stroke.opacity || 0.40;
    ctx.lineWidth = stroke.size * 1.6;
  } else if (stroke.tool === 'eraser') {
    ctx.globalAlpha = 1.0;
    ctx.lineWidth = stroke.size;
  } else {
    ctx.globalAlpha = stroke.opacity || 1.0;
    ctx.lineWidth = stroke.size;
  }

  const points = stroke.points;
  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = effectiveColor;
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  if (points.length === 2 || stroke.straight) {
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
  } else {
    for (let i = 1; i < points.length - 1; i++) {
      const xc = (points[i].x + points[i + 1].x) / 2;
      const yc = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
    }
    ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y);
  }

  ctx.stroke();
  ctx.restore();
}

export function getShapeVertices(shape: ShapeElement): Point[] | null {
  if (shape.points && shape.points.length >= 3) {
    return shape.points;
  }
  const { x, y, width, height, shapeType } = shape;
  if (shapeType === 'triangle') {
    return [
      { x: x + width / 2, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ];
  }
  if (shapeType === 'rectangle' || shapeType === 'square') {
    return [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ];
  }
  if (shapeType === 'diamond') {
    return [
      { x: x + width / 2, y },
      { x: x + width, y: y + height / 2 },
      { x: x + width / 2, y: y + height },
      { x, y: y + height / 2 },
    ];
  }
  if (shapeType === 'trapezoid') {
    return [
      { x: x + width * 0.2, y },
      { x: x + width * 0.8, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ];
  }
  if (shapeType === 'parallelogram') {
    return [
      { x: x + width * 0.25, y },
      { x: x + width, y },
      { x: x + width * 0.75, y: y + height },
      { x, y: y + height },
    ];
  }
  if (shapeType === 'hexagon') {
    const cx = x + width / 2;
    const cy = y + height / 2;
    const rx = Math.abs(width) / 2;
    const ry = Math.abs(height) / 2;
    const pts: Point[] = [];
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 6;
      pts.push({ x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) });
    }
    return pts;
  }
  if (shapeType === 'polygon') {
    const n = Math.max(3, Math.min(24, Math.round(shape.sides || 5)));
    const cx = x + width / 2;
    const cy = y + height / 2;
    const rx = Math.abs(width) / 2;
    const ry = Math.abs(height) / 2;
    const startAngle = n === 4 ? -Math.PI / 4 : -Math.PI / 2;
    const pts: Point[] = [];
    for (let i = 0; i < n; i++) {
      const angle = startAngle + (2 * Math.PI * i) / n;
      pts.push({ x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) });
    }
    return pts;
  }
  return null;
}

export function drawShape(ctx: CanvasRenderingContext2D, shape: ShapeElement) {
  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.lineWidth = shape.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (shape.fillColor) {
    ctx.fillStyle = shape.fillColor;
  }

  const { x, y, width, height, shapeType, rotation = 0 } = shape;

  if (rotation !== 0) {
    const cx = x + width / 2;
    const cy = y + height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  // If shape has custom polygon vertices (triangle, square, rect, trapezoid, parallelogram, polygon, etc.)
  // UWAGA: 'angle' (kąt z dwóch ramion) jest ścieżką OTWARTĄ — nigdy nie domykaj go w trójkąt!
  if (
    shape.points &&
    shape.points.length >= 3 &&
    shapeType !== 'line' &&
    shapeType !== 'arrow' &&
    shapeType !== 'double_arrow' &&
    shapeType !== 'circle' &&
    shapeType !== 'ellipse' &&
    shapeType !== 'angle'
  ) {
    ctx.beginPath();
    ctx.moveTo(shape.points[0].x, shape.points[0].y);
    for (let i = 1; i < shape.points.length; i++) {
      ctx.lineTo(shape.points[i].x, shape.points[i].y);
    }
    ctx.closePath();
    if (shape.fillColor) ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.beginPath();

  switch (shapeType) {
    case 'square': {
      const size = Math.min(Math.abs(width), Math.abs(height));
      ctx.rect(x, y, size, size);
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'rectangle': {
      ctx.rect(x, y, width, height);
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'circle':
    case 'ellipse': {
      ctx.beginPath();
      const rx = Math.abs(width) / 2;
      const ry = Math.abs(height) / 2;
      const cx = x + width / 2;
      const cy = y + height / 2;
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'triangle': {
      if (shape.points && shape.points.length >= 3) {
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        ctx.lineTo(shape.points[1].x, shape.points[1].y);
        ctx.lineTo(shape.points[2].x, shape.points[2].y);
        ctx.closePath();
      } else {
        ctx.moveTo(x + width / 2, y);
        ctx.lineTo(x + width, y + height);
        ctx.lineTo(x, y + height);
        ctx.closePath();
      }
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'diamond': {
      ctx.moveTo(x + width / 2, y);
      ctx.lineTo(x + width, y + height / 2);
      ctx.lineTo(x + width / 2, y + height);
      ctx.lineTo(x, y + height / 2);
      ctx.closePath();
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'trapezoid': {
      ctx.moveTo(x + width * 0.2, y);
      ctx.lineTo(x + width * 0.8, y);
      ctx.lineTo(x + width, y + height);
      ctx.lineTo(x, y + height);
      ctx.closePath();
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'parallelogram': {
      ctx.moveTo(x + width * 0.25, y);
      ctx.lineTo(x + width, y);
      ctx.lineTo(x + width * 0.75, y + height);
      ctx.lineTo(x, y + height);
      ctx.closePath();
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'polygon': {
      if (shape.points && shape.points.length >= 3) {
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        for (let i = 1; i < shape.points.length; i++) {
          ctx.lineTo(shape.points[i].x, shape.points[i].y);
        }
        ctx.closePath();
        if (shape.fillColor) ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case 'hexagon': {
      const cx = x + width / 2;
      const cy = y + height / 2;
      const rx = Math.abs(width) / 2;
      const ry = Math.abs(height) / 2;
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const px = cx + rx * Math.cos(angle);
        const py = cy + ry * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'star': {
      const cx = x + width / 2;
      const cy = y + height / 2;
      const outerR = Math.min(Math.abs(width), Math.abs(height)) / 2;
      const innerR = outerR * 0.42;
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = (Math.PI / 5) * i - Math.PI / 2;
        const px = cx + r * Math.cos(angle);
        const py = cy + r * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'heart': {
      const topCurveHeight = height * 0.3;
      ctx.moveTo(x + width / 2, y + topCurveHeight);
      ctx.bezierCurveTo(x + width / 2, y, x, y, x, y + topCurveHeight);
      ctx.bezierCurveTo(
        x, y + (height + topCurveHeight) / 2,
        x + width / 2, y + (height + topCurveHeight) / 1.5,
        x + width / 2, y + height
      );
      ctx.bezierCurveTo(
        x + width / 2, y + (height + topCurveHeight) / 1.5,
        x + width, y + (height + topCurveHeight) / 2,
        x + width, y + topCurveHeight
      );
      ctx.bezierCurveTo(x + width, y, x + width / 2, y, x + width / 2, y + topCurveHeight);
      ctx.closePath();
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'speech_bubble': {
      const r = Math.min(16, Math.abs(width) / 5, Math.abs(height) / 5);
      const bubbleH = height * 0.8;
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + width - r, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + r);
      ctx.lineTo(x + width, y + bubbleH - r);
      ctx.quadraticCurveTo(x + width, y + bubbleH, x + width - r, y + bubbleH);
      ctx.lineTo(x + width * 0.45, y + bubbleH);
      ctx.lineTo(x + width * 0.3, y + height);
      ctx.lineTo(x + width * 0.25, y + bubbleH);
      ctx.lineTo(x + r, y + bubbleH);
      ctx.quadraticCurveTo(x, y + bubbleH, x, y + bubbleH - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      if (shape.fillColor) ctx.fill();
      ctx.stroke();
      break;
    }
    case 'line': {
      if (shape.points && shape.points.length >= 2) {
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        ctx.lineTo(shape.points[1].x, shape.points[1].y);
      } else {
        ctx.moveTo(x, y);
        ctx.lineTo(x + width, y + height);
      }
      ctx.stroke();
      break;
    }
    case 'angle': {
      if (shape.points && shape.points.length >= 3) {
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        ctx.lineTo(shape.points[1].x, shape.points[1].y);
        ctx.lineTo(shape.points[2].x, shape.points[2].y);
      } else {
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + height);
        ctx.lineTo(x + width, y + height);
      }
      ctx.stroke();
      break;
    }
    case 'arrow': {
      const p1 = shape.points && shape.points[0] ? shape.points[0] : { x, y };
      const p2 =
        shape.points && shape.points[1] ? shape.points[1] : { x: x + width, y: y + height };
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = Math.max(14, shape.strokeWidth * 3.5);
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle - Math.PI / 6),
        p2.y - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle + Math.PI / 6),
        p2.y - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.stroke();
      break;
    }
    case 'double_arrow': {
      const p1 = shape.points && shape.points[0] ? shape.points[0] : { x, y };
      const p2 =
        shape.points && shape.points[1] ? shape.points[1] : { x: x + width, y: y + height };
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = Math.max(14, shape.strokeWidth * 3.5);

      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle - Math.PI / 6),
        p2.y - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(
        p2.x - headLen * Math.cos(angle + Math.PI / 6),
        p2.y - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(
        p1.x + headLen * Math.cos(angle - Math.PI / 6),
        p1.y + headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(
        p1.x + headLen * Math.cos(angle + Math.PI / 6),
        p1.y + headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.stroke();
      break;
    }
    case 'function_graph':
    case 'coordinate_grid':
    case 'axes_2d': {
      const cx = x + width / 2;
      const cy = y + height / 2;
      const step = Math.max(16, Math.min(Math.abs(width), Math.abs(height)) / 8);

      // Opcjonalna siatka kratkowa dla układu współrzędnych i wykresów funkcji
      if (shapeType === 'coordinate_grid' || shapeType === 'function_graph') {
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = Math.max(1, shape.strokeWidth * 0.45);
        ctx.beginPath();
        for (let gx = cx; gx <= x + width; gx += step) {
          ctx.moveTo(gx, y);
          ctx.lineTo(gx, y + height);
        }
        for (let gx = cx - step; gx >= x; gx -= step) {
          ctx.moveTo(gx, y);
          ctx.lineTo(gx, y + height);
        }
        for (let gy = cy; gy <= y + height; gy += step) {
          ctx.moveTo(x, gy);
          ctx.lineTo(x + width, gy);
        }
        for (let gy = cy - step; gy >= y; gy -= step) {
          ctx.moveTo(x, gy);
          ctx.lineTo(x + width, gy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Osie X i Y
      ctx.beginPath();
      ctx.moveTo(x, cy);
      ctx.lineTo(x + width, cy);
      ctx.moveTo(cx, y + height);
      ctx.lineTo(cx, y);

      // Podziałki (ticks)
      const tickSize = Math.max(3, Math.min(7, step * 0.22));
      for (let gx = cx + step; gx < x + width - 12; gx += step) {
        ctx.moveTo(gx, cy - tickSize);
        ctx.lineTo(gx, cy + tickSize);
      }
      for (let gx = cx - step; gx > x + 4; gx -= step) {
        ctx.moveTo(gx, cy - tickSize);
        ctx.lineTo(gx, cy + tickSize);
      }
      for (let gy = cy + step; gy < y + height - 4; gy += step) {
        ctx.moveTo(cx - tickSize, gy);
        ctx.lineTo(cx + tickSize, gy);
      }
      for (let gy = cy - step; gy > y + 12; gy -= step) {
        ctx.moveTo(cx - tickSize, gy);
        ctx.lineTo(cx + tickSize, gy);
      }

      // Groty strzałek na osi X (prawo) i Y (góra)
      const arrowLen = Math.max(8, Math.min(16, shape.strokeWidth * 3.5));
      ctx.moveTo(x + width, cy);
      ctx.lineTo(x + width - arrowLen, cy - arrowLen * 0.5);
      ctx.moveTo(x + width, cy);
      ctx.lineTo(x + width - arrowLen, cy + arrowLen * 0.5);

      ctx.moveTo(cx, y);
      ctx.lineTo(cx - arrowLen * 0.5, y + arrowLen);
      ctx.moveTo(cx, y);
      ctx.lineTo(cx + arrowLen * 0.5, y + arrowLen);
      ctx.stroke();

      // Etykiety x, y, 0
      const fontSize = Math.max(10, Math.min(18, Math.min(Math.abs(width), Math.abs(height)) * 0.09));
      ctx.fillStyle = shape.color;
      ctx.font = `italic 600 ${fontSize}px sans-serif`;
      ctx.fillText('x', x + width - fontSize * 0.9, cy + fontSize * 1.1);
      ctx.fillText('y', cx + fontSize * 0.55, y + fontSize * 0.95);
      ctx.font = `600 ${Math.max(9, fontSize * 0.85)}px sans-serif`;
      ctx.fillText('0', cx - fontSize * 0.95, cy + fontSize * 1.05);

      if (shapeType === 'function_graph') {
        const curvesToDraw =
          shape.graphCurves && shape.graphCurves.length > 0
            ? shape.graphCurves
            : shape.graphSegments && shape.graphSegments.length > 0
              ? [
                  {
                    segments: shape.graphSegments,
                    color: shape.graphCurveColor || '#2563eb',
                    label: shape.graphLabel,
                  },
                ]
              : [];

        if (curvesToDraw.length > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(x, y, width, height);
          ctx.clip();
          ctx.lineWidth = Math.max(2, shape.strokeWidth * 1.45);
          for (const curve of curvesToDraw) {
            ctx.strokeStyle = curve.color || '#2563eb';
            for (const seg of curve.segments) {
              if (seg.length < 2) continue;
              ctx.beginPath();
              ctx.moveTo(x + seg[0].x * width, y + seg[0].y * height);
              for (let i = 1; i < seg.length; i++) {
                ctx.lineTo(x + seg[i].x * width, y + seg[i].y * height);
              }
              ctx.stroke();
            }
          }
          ctx.restore();

          const labelFontSize = Math.max(10, Math.min(14, Math.min(Math.abs(width), Math.abs(height)) * 0.05));
          let labelIdx = 0;
          for (const curve of curvesToDraw) {
            if (!curve.label) continue;
            ctx.save();
            ctx.fillStyle = curve.color || '#2563eb';
            ctx.font = `600 ${labelFontSize}px sans-serif`;
            ctx.fillText(curve.label, x + 8, y + 18 + labelIdx * (labelFontSize + 4));
            ctx.restore();
            labelIdx++;
          }
        }
      }
      break;
    }
    case 'number_line': {
      const cy = y + height / 2;
      const cx = x + width / 2;
      const step = Math.max(18, Math.abs(width) / 10);
      const tickH = Math.max(4, Math.min(10, Math.abs(height) * 0.28));
      const arrowLen = Math.max(8, Math.min(16, shape.strokeWidth * 3.5));

      ctx.beginPath();
      ctx.moveTo(x, cy);
      ctx.lineTo(x + width, cy);
      // Grot na końcu
      ctx.moveTo(x + width, cy);
      ctx.lineTo(x + width - arrowLen, cy - arrowLen * 0.5);
      ctx.moveTo(x + width, cy);
      ctx.lineTo(x + width - arrowLen, cy + arrowLen * 0.5);

      // Środkowa kreska "0"
      ctx.moveTo(cx, cy - tickH * 1.25);
      ctx.lineTo(cx, cy + tickH * 1.25);

      for (let gx = cx + step; gx < x + width - arrowLen - 4; gx += step) {
        ctx.moveTo(gx, cy - tickH);
        ctx.lineTo(gx, cy + tickH);
      }
      for (let gx = cx - step; gx > x + 4; gx -= step) {
        ctx.moveTo(gx, cy - tickH);
        ctx.lineTo(gx, cy + tickH);
      }
      ctx.stroke();

      const fontSize = Math.max(10, Math.min(16, Math.abs(width) * 0.05));
      ctx.fillStyle = shape.color;
      ctx.font = `600 ${fontSize}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('0', cx, cy + tickH * 1.25 + fontSize);
      ctx.font = `italic 600 ${fontSize}px sans-serif`;
      ctx.fillText('x', x + width - fontSize * 0.6, cy + tickH + fontSize);
      ctx.textAlign = 'start';
      break;
    }
    case 'curly_brace': {
      const w = width;
      const h = height;
      const spineX = x + w * 0.52;
      const midY = y + h * 0.5;
      ctx.beginPath();
      ctx.moveTo(x + w, y);
      ctx.bezierCurveTo(spineX, y, spineX, y + h * 0.08, spineX, y + h * 0.25);
      ctx.lineTo(spineX, y + h * 0.36);
      ctx.bezierCurveTo(spineX, y + h * 0.46, x + w * 0.22, midY, x, midY);
      ctx.bezierCurveTo(x + w * 0.22, midY, spineX, y + h * 0.54, spineX, y + h * 0.64);
      ctx.lineTo(spineX, y + h * 0.75);
      ctx.bezierCurveTo(spineX, y + h * 0.92, spineX, y + h, x + w, y + h);
      ctx.stroke();
      break;
    }
    case 'right_triangle': {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + height);
      ctx.lineTo(x + width, y + height);
      ctx.closePath();
      if (shape.fillColor) ctx.fill();
      ctx.stroke();

      // Znak kąta prostego 90° w lewym dolnym narożniku
      const sq = Math.max(8, Math.min(24, Math.abs(width) * 0.2, Math.abs(height) * 0.2));
      const sx = width >= 0 ? x + sq : x - sq;
      const sy = height >= 0 ? y + height - sq : y + height + sq;
      ctx.beginPath();
      ctx.moveTo(x, sy);
      ctx.lineTo(sx, sy);
      ctx.lineTo(sx, y + height);
      ctx.stroke();
      break;
    }
    case 'angle_arc': {
      const vx = x;
      const vy = y + height;
      const pEnd1 = { x: x + width, y: vy };
      const pEnd2 = { x: x + width * 0.82, y };
      ctx.beginPath();
      ctx.moveTo(pEnd2.x, pEnd2.y);
      ctx.lineTo(vx, vy);
      ctx.lineTo(pEnd1.x, pEnd1.y);
      ctx.stroke();

      const a1 = Math.atan2(pEnd1.y - vy, pEnd1.x - vx);
      const a2 = Math.atan2(pEnd2.y - vy, pEnd2.x - vx);
      const arcR = Math.max(10, Math.min(Math.abs(width), Math.abs(height)) * 0.36);
      ctx.beginPath();
      ctx.arc(vx, vy, arcR, a2, a1, false);
      ctx.stroke();
      break;
    }
    case 'parabola': {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + width / 2, y + height * 2, x + width, y);
      ctx.stroke();
      break;
    }
    case 'cube_3d': {
      const ox = width * 0.28;
      const oy = height * 0.25;
      const fw = width - ox;
      const fh = height - oy;
      const fy = y + oy;

      // Widoczne krawędzie ciągłe
      ctx.beginPath();
      ctx.rect(x, fy, fw, fh);
      // Górna ściana i prawa ściana
      ctx.moveTo(x, fy);
      ctx.lineTo(x + ox, y);
      ctx.lineTo(x + width, y);
      ctx.lineTo(x + fw, fy);
      ctx.moveTo(x + width, y);
      ctx.lineTo(x + width, y + fh);
      ctx.lineTo(x + fw, y + height);
      if (shape.fillColor) ctx.fill();
      ctx.stroke();

      // Ukryte krawędzie z tyłu (przerywane)
      ctx.save();
      const dashLen = Math.max(4, shape.strokeWidth * 2.2);
      ctx.setLineDash([dashLen, dashLen]);
      ctx.beginPath();
      ctx.moveTo(x + ox, y);
      ctx.lineTo(x + ox, y + fh);
      ctx.lineTo(x, y + height);
      ctx.moveTo(x + ox, y + fh);
      ctx.lineTo(x + width, y + fh);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'cylinder_3d': {
      const rx = Math.abs(width) / 2;
      const ry = Math.max(6, Math.min(Math.abs(height) * 0.16, Math.abs(width) * 0.22));
      const cx = x + width / 2;
      const topY = y + ry;
      const botY = y + height - ry;

      // Górna pełna elipsa + boki + dolna przednia półelipsa
      ctx.beginPath();
      ctx.ellipse(cx, topY, rx, ry, 0, 0, Math.PI * 2);
      ctx.moveTo(cx - rx, topY);
      ctx.lineTo(cx - rx, botY);
      ctx.moveTo(cx + rx, topY);
      ctx.lineTo(cx + rx, botY);
      if (shape.fillColor) ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(cx, botY, rx, ry, 0, 0, Math.PI, false);
      ctx.stroke();

      // Tylna połowa dolnej elipsy (przerywana)
      ctx.save();
      const dashLen = Math.max(4, shape.strokeWidth * 2.2);
      ctx.setLineDash([dashLen, dashLen]);
      ctx.beginPath();
      ctx.ellipse(cx, botY, rx, ry, 0, Math.PI, Math.PI * 2, false);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }

  ctx.restore();
}

// Cache offscreen canvases for pixel-grid rendered images
const pixelCanvasCache = new Map<string, HTMLCanvasElement>();

export function clearPixelCache() {
  pixelCanvasCache.clear();
}

export function drawImageElement(
  ctx: CanvasRenderingContext2D,
  imgElem: ImageElement,
  imageCache: Map<string, HTMLImageElement | HTMLCanvasElement>
) {
  ctx.save();
  const rotation = imgElem.rotation || 0;
  if (rotation !== 0) {
    const cx = imgElem.x + imgElem.width / 2;
    const cy = imgElem.y + imgElem.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  // 1. Direct In-Memory HTMLCanvasElement (fastest, zero lag, immune to base64 decoding on tablets!)
  const cachedSource = imageCache.get(imgElem.id);
  if (cachedSource instanceof HTMLCanvasElement) {
    ctx.drawImage(cachedSource, imgElem.x, imgElem.y, imgElem.width, imgElem.height);
    ctx.restore();
    return;
  }

  // 1. Pixel-by-pixel drawn image (100% data-safe, immune to WebRTC buffer & image loading issues)
  if (imgElem.pixels) {
    let offscreen = pixelCanvasCache.get(imgElem.id);
    if (!offscreen) {
      // Decode "W,H,data" (obsługuje zarówno nowszy, ostry format Base64 RGB jak i format Hex)
      const firstComma = imgElem.pixels.indexOf(',');
      const secondComma = imgElem.pixels.indexOf(',', firstComma + 1);
      if (firstComma !== -1 && secondComma !== -1) {
        const gridW = parseInt(imgElem.pixels.substring(0, firstComma), 10);
        const gridH = parseInt(imgElem.pixels.substring(firstComma + 1, secondComma), 10);
        const rawPayload = imgElem.pixels.substring(secondComma + 1);

        offscreen = document.createElement('canvas');
        offscreen.width = gridW;
        offscreen.height = gridH;
        const offCtx = offscreen.getContext('2d');
        if (offCtx) {
          const imgData = offCtx.createImageData(gridW, gridH);
          const data = imgData.data;

          // Sprawdzenie czy format to Base64 czy Hex
          const isBase64 = !/^[0-9a-fA-F]+$/.test(rawPayload) || rawPayload.includes('=') || rawPayload.length === Math.ceil((gridW * gridH * 3) / 3) * 4;

          if (isBase64) {
            try {
              const binStr = atob(rawPayload);
              let byteIdx = 0;
              const totalPixels = gridW * gridH;
              for (let p = 0; p < totalPixels && byteIdx + 2 < binStr.length; p++) {
                const dIdx = p * 4;
                data[dIdx] = binStr.charCodeAt(byteIdx++);     // R
                data[dIdx + 1] = binStr.charCodeAt(byteIdx++); // G
                data[dIdx + 2] = binStr.charCodeAt(byteIdx++); // B
                data[dIdx + 3] = 255;
              }
            } catch (err) {
              console.warn('Błąd dekodowania pikseli base64:', err);
            }
          } else {
            // Hex fallback
            let hexIdx = 0;
            const totalPixels = gridW * gridH;
            for (let p = 0; p < totalPixels && hexIdx + 5 < rawPayload.length; p++) {
              const r = parseInt(rawPayload.substring(hexIdx, hexIdx + 2), 16) || 0;
              const g = parseInt(rawPayload.substring(hexIdx + 2, hexIdx + 4), 16) || 0;
              const b = parseInt(rawPayload.substring(hexIdx + 4, hexIdx + 6), 16) || 0;
              const dIdx = p * 4;
              data[dIdx] = r;
              data[dIdx + 1] = g;
              data[dIdx + 2] = b;
              data[dIdx + 3] = 255;
              hexIdx += 6;
            }
          }

          offCtx.putImageData(imgData, 0, 0);
          pixelCanvasCache.set(imgElem.id, offscreen);
        }
      }
    }

    if (offscreen) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(offscreen, imgElem.x, imgElem.y, imgElem.width, imgElem.height);
      ctx.restore();
      return;
    }
  }

  // 2. Fallback to classic src Image
  if (imgElem.src) {
    let img = imageCache.get(imgElem.id);
    if (!img) {
      img = new Image();
      img.src = imgElem.src;
      imageCache.set(imgElem.id, img);
    }

    if (img instanceof HTMLImageElement) {
      if (img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, imgElem.x, imgElem.y, imgElem.width, imgElem.height);
        ctx.restore();
        return;
      }
    } else if (img instanceof HTMLCanvasElement) {
      ctx.drawImage(img, imgElem.x, imgElem.y, imgElem.width, imgElem.height);
      ctx.restore();
      return;
    }
  }

  // Placeholder while loading
  ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(imgElem.x, imgElem.y, imgElem.width, imgElem.height);
  ctx.fillRect(imgElem.x, imgElem.y, imgElem.width, imgElem.height);
  ctx.restore();
}

export function resolveTextFontStack(fontFamily: TextFontFamily): string {
  switch (fontFamily) {
    case 'serif':
      return 'Georgia, "Times New Roman", serif';
    case 'mono':
      return '"JetBrains Mono", "Fira Code", Consolas, monospace';
    case 'sans':
    default:
      return '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
  }
}

export function measureTextDimensions(
  text: string,
  fontSize: number,
  fontFamily: TextFontFamily,
  bold: boolean,
  italic: boolean
): { width: number; height: number } {
  const safeFontSize = Math.max(8, fontSize || 24);
  const lineHeight = safeFontSize * 1.35;
  const lines = (text || ' ').split('\n');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let maxWidth = 0;
  if (ctx) {
    const fontStyle = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${safeFontSize}px ${resolveTextFontStack(fontFamily)}`;
    ctx.font = fontStyle;
    for (const line of lines) {
      const m = ctx.measureText(line || ' ');
      if (m.width > maxWidth) maxWidth = m.width;
    }
  } else {
    for (const line of lines) {
      maxWidth = Math.max(maxWidth, line.length * safeFontSize * 0.6);
    }
  }
  return {
    width: Math.max(40, Math.ceil(maxWidth) + 12),
    height: Math.max(Math.ceil(lineHeight) + 6, Math.ceil(lines.length * lineHeight) + 6),
  };
}

export function drawTextElement(ctx: CanvasRenderingContext2D, textEl: TextElement) {
  if (!textEl.text) return;
  ctx.save();
  const rotation = textEl.rotation || 0;
  if (rotation !== 0) {
    const cx = textEl.x + textEl.width / 2;
    const cy = textEl.y + textEl.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }
  const safeFontSize = Math.max(8, textEl.fontSize || 24);
  const lineHeight = safeFontSize * 1.35;
  const fontStack = resolveTextFontStack(textEl.fontFamily);
  ctx.font = `${textEl.italic ? 'italic ' : ''}${textEl.bold ? 'bold ' : ''}${safeFontSize}px ${fontStack}`;
  ctx.fillStyle = textEl.color || '#ffffff';
  ctx.textBaseline = 'top';

  const lines = textEl.text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], textEl.x + 6, textEl.y + 3 + i * lineHeight);
  }
  ctx.restore();
}

// Synchronized, Smooth, Ultra-Vivid Laser Beam (Gładka wstęga neonowa bez kropek)
export function drawLaserTrails(
  ctx: CanvasRenderingContext2D,
  laserPoints: LaserPoint[],
  now: number
) {
  if (laserPoints.length === 0) return;

  ctx.save();
  const defaultDuration = 2400;

  // Grupowanie punktów na niezależne pociągnięcia lasera
  const strokes: LaserPoint[][] = [];
  let current: LaserPoint[] = [];

  for (let i = 0; i < laserPoints.length; i++) {
    const pt = laserPoints[i];
    const prev = current.length > 0 ? current[current.length - 1] : null;
    const isNewStroke =
      pt.break ||
      !prev ||
      (pt.userId && prev.userId && pt.userId !== prev.userId) ||
      Math.abs((pt.receivedAt || pt.timestamp) - (prev.receivedAt || prev.timestamp)) > 250 ||
      Math.hypot(pt.x - prev.x, pt.y - prev.y) > 400;

    if (isNewStroke) {
      if (current.length > 0) strokes.push(current);
      current = [pt];
    } else {
      current.push(pt);
    }
  }
  if (current.length > 0) strokes.push(current);

  for (const rawStroke of strokes) {
    // Odfiltruj wygasłe punkty
    const pts = rawStroke.filter((p) => {
      const dur = p.duration || defaultDuration;
      const age = now - (p.receivedAt || p.timestamp);
      return age >= 0 && age < dur;
    });
    if (pts.length === 0) continue;

    const lastPt = pts[pts.length - 1];
    const laserColor = lastPt.color || '#f43f5e';
    const baseSize = Math.max(4, lastPt.size || 8);

    const getProgress = (p: LaserPoint) => {
      const dur = p.duration || defaultDuration;
      const age = Math.max(0, now - (p.receivedAt || p.timestamp));
      return Math.max(0, 1 - age / dur);
    };

    // Pojedyncza miękka kropka dla 1 punktu (np. kliknięcie)
    if (pts.length === 1) {
      const prog = getProgress(pts[0]);
      const r = baseSize * 1.45 * prog;
      const grad = ctx.createRadialGradient(pts[0].x, pts[0].y, 0, pts[0].x, pts[0].y, r * 2);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, laserColor);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = Math.pow(prog, 1.1);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, r * 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    // Wygładzenie krzywą kwadratową Beziera przez punkty środkowe (4 podkroki na odcinek)
    interface SmoothSample {
      x: number;
      y: number;
      progress: number;
    }
    const samples: SmoothSample[] = [];
    const pStartProg = getProgress(pts[0]);
    samples.push({ x: pts[0].x, y: pts[0].y, progress: pStartProg });

    const SUBSTEPS = 4;
    if (pts.length === 2) {
      const p0 = pts[0];
      const p1 = pts[1];
      const pr0 = getProgress(p0);
      const pr1 = getProgress(p1);
      for (let s = 1; s <= SUBSTEPS; s++) {
        const t = s / SUBSTEPS;
        samples.push({
          x: p0.x + (p1.x - p0.x) * t,
          y: p0.y + (p1.y - p0.y) * t,
          progress: pr0 + (pr1 - pr0) * t,
        });
      }
    } else {
      let prevMidX = pts[0].x;
      let prevMidY = pts[0].y;
      let prevMidProg = pStartProg;

      for (let i = 1; i < pts.length - 1; i++) {
        const curr = pts[i];
        const next = pts[i + 1];
        const midX = (curr.x + next.x) * 0.5;
        const midY = (curr.y + next.y) * 0.5;
        const currProg = getProgress(curr);
        const midProg = (currProg + getProgress(next)) * 0.5;

        for (let s = 1; s <= SUBSTEPS; s++) {
          const t = s / SUBSTEPS;
          const mt = 1 - t;
          samples.push({
            x: mt * mt * prevMidX + 2 * mt * t * curr.x + t * t * midX,
            y: mt * mt * prevMidY + 2 * mt * t * curr.y + t * t * midY,
            progress: mt * mt * prevMidProg + 2 * mt * t * currProg + t * t * midProg,
          });
        }
        prevMidX = midX;
        prevMidY = midY;
        prevMidProg = midProg;
      }

      // Ostatni odcinek do końcowego punktu
      const endPt = pts[pts.length - 1];
      const endProg = getProgress(endPt);
      for (let s = 1; s <= SUBSTEPS; s++) {
        const t = s / SUBSTEPS;
        samples.push({
          x: prevMidX + (endPt.x - prevMidX) * t,
          y: prevMidY + (endPt.y - prevMidY) * t,
          progress: prevMidProg + (endProg - prevMidProg) * t,
        });
      }
    }

    // Wyznacz wektory normalne w każdym próbkowanym punkcie
    const K = samples.length;
    if (K < 2) continue;
    const normals: { nx: number; ny: number }[] = [];
    for (let k = 0; k < K; k++) {
      const prev = samples[Math.max(0, k - 1)];
      const next = samples[Math.min(K - 1, k + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty);
      if (len < 1e-4) {
        normals.push(normals.length > 0 ? normals[normals.length - 1] : { nx: 0, ny: 1 });
      } else {
        tx /= len;
        ty /= len;
        normals.push({ nx: -ty, ny: tx });
      }
    }

    // Rysowanie ciągłej zwężającej się wstęgi (tapered ribbon) w 3 warstwach
    const drawRibbonLayer = (
      fillStyle: string,
      widthScale: number,
      widthExp: number,
      alphaScale: number,
      alphaExp: number,
      glowBlur: number
    ) => {
      ctx.save();
      ctx.fillStyle = fillStyle;
      if (glowBlur > 0) {
        ctx.shadowColor = fillStyle;
        ctx.shadowBlur = glowBlur;
      }

      for (let k = 0; k < K - 1; k++) {
        const a = samples[k];
        const b = samples[k + 1];
        const avgProg = (a.progress + b.progress) * 0.5;
        if (avgProg <= 0.01) continue;

        const wA = Math.max(0.25, baseSize * widthScale * Math.pow(a.progress, widthExp));
        const wB = Math.max(0.25, baseSize * widthScale * Math.pow(b.progress, widthExp));
        const nA = normals[k];
        const nB = normals[k + 1];

        ctx.globalAlpha = Math.min(1, alphaScale * Math.pow(avgProg, alphaExp));
        ctx.beginPath();
        ctx.moveTo(a.x + nA.nx * wA, a.y + nA.ny * wA);
        ctx.lineTo(b.x + nB.nx * wB, b.y + nB.ny * wB);
        ctx.lineTo(b.x - nB.nx * wB, b.y - nB.ny * wB);
        ctx.lineTo(a.x - nA.nx * wA, a.y - nA.ny * wA);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    };

    // Warstwa 1: Miękka zewnętrzna neonowa poświata
    drawRibbonLayer(laserColor, 1.15, 0.75, 0.28, 1.15, baseSize * 1.4);
    // Warstwa 2: Nasycony kolorowy korpus
    drawRibbonLayer(laserColor, 0.52, 0.85, 0.92, 1.1, 0);
    // Warstwa 3: Gorący biały rdzeń
    drawRibbonLayer('#ffffff', 0.22, 0.9, 0.95, 1.15, 0);

    // Miękka świecąca głowica na samym końcu wskaźnika (bez kropek na ogonie)
    const headAge = now - (lastPt.receivedAt || lastPt.timestamp);
    if (headAge >= 0 && headAge < 220) {
      const headSample = samples[K - 1];
      const headAlpha = (1 - headAge / 220) * headSample.progress;
      const tipR = Math.max(4, baseSize * 1.65);
      const grad = ctx.createRadialGradient(
        headSample.x,
        headSample.y,
        0,
        headSample.x,
        headSample.y,
        tipR
      );
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.28, laserColor);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = headAlpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(headSample.x, headSample.y, tipR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

// Marquee Selection Box (Multi-selection on PC & Tablet)
export function drawMarqueeBox(
  ctx: CanvasRenderingContext2D,
  p1: Point,
  p2: Point,
  transform: ViewportTransform
) {
  const minX = Math.min(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const width = Math.abs(p2.x - p1.x);
  const height = Math.abs(p2.y - p1.y);

  ctx.save();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.fillRect(minX, minY, width, height);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5 / transform.scale;
  ctx.setLineDash([4 / transform.scale, 4 / transform.scale]);
  ctx.strokeRect(minX, minY, width, height);
  ctx.restore();
}

// Multi-element or single-element selection box
export function drawSelectionBox(
  ctx: CanvasRenderingContext2D,
  elements: CanvasElement[],
  transform: ViewportTransform
) {
  if (elements.length === 0) return;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for (const el of elements) {
    const bbox = getElementBBox(el);
    if (bbox) {
      if (bbox.minX < minX) minX = bbox.minX;
      if (bbox.minY < minY) minY = bbox.minY;
      if (bbox.maxX > maxX) maxX = bbox.maxX;
      if (bbox.maxY > maxY) maxY = bbox.maxY;
    }
  }

  if (minX === Infinity) return;

  const pad = 8;
  const x = minX - pad;
  const y = minY - pad;
  const w = maxX - minX + pad * 2;
  const h = maxY - minY + pad * 2;

  ctx.save();

  // If exactly one element has rotation
  const singleRotation = elements.length === 1 ? (elements[0] as any).rotation || 0 : 0;
  if (singleRotation !== 0) {
    const cx = minX + (maxX - minX) / 2;
    const cy = minY + (maxY - minY) / 2;
    ctx.translate(cx, cy);
    ctx.rotate((singleRotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  const isGrouped =
    elements.length > 1 &&
    !!elements[0].groupId &&
    elements.every((el) => el.groupId === elements[0].groupId);

  if (elements.length > 1) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.fillRect(x, y, w, h);
  }

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5 / transform.scale;
  ctx.setLineDash(isGrouped ? [] : [4 / transform.scale, 4 / transform.scale]);
  ctx.strokeRect(x, y, w, h);

  // Resize handles
  const handleSize = 10 / transform.scale;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0284c7';
  ctx.setLineDash([]);
  ctx.lineWidth = 2 / transform.scale;

  const handles = [
    { x: x, y: y },
    { x: x + w / 2, y: y },
    { x: x + w, y: y },
    { x: x + w, y: y + h / 2 },
    { x: x + w, y: y + h },
    { x: x + w / 2, y: y + h },
    { x: x, y: y + h },
    { x: x, y: y + h / 2 },
  ];

  for (const hPos of handles) {
    ctx.fillRect(hPos.x - handleSize / 2, hPos.y - handleSize / 2, handleSize, handleSize);
    ctx.strokeRect(hPos.x - handleSize / 2, hPos.y - handleSize / 2, handleSize, handleSize);
  }

  // Top Rotation Handle
  const rotDist = 26 / transform.scale;
  const rotX = x + w / 2;
  const rotY = y - rotDist;

  ctx.beginPath();
  ctx.setLineDash([2 / transform.scale, 2 / transform.scale]);
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(rotX, rotY);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(rotX, rotY, handleSize * 0.7, 0, Math.PI * 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.stroke();

  // SPECIAL INTERACTIVE HANDLES & ANNOTATIONS FOR SINGLE SHAPE
  if (elements.length === 1 && elements[0].type === 'shape') {
    const shape = elements[0] as ShapeElement;

    // A) Okrąg: Interactive Radius Handle & Dimension Label
    if (shape.shapeType === 'circle') {
      const cx = shape.x + shape.width / 2;
      const cy = shape.y + shape.height / 2;
      const r = shape.width / 2;
      const hx = cx + r;
      const hy = cy;

      // Radius line
      ctx.beginPath();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5 / transform.scale;
      ctx.setLineDash([3 / transform.scale, 3 / transform.scale]);
      ctx.moveTo(cx, cy);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      // Center point
      ctx.beginPath();
      ctx.setLineDash([]);
      ctx.arc(cx, cy, 3.5 / transform.scale, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();

      // Interactive Radius Handle (punkt kontrolny promienia)
      const radHandleSize = 8.5 / transform.scale;
      ctx.beginPath();
      ctx.arc(hx, hy, radHandleSize, 0, Math.PI * 2);
      ctx.fillStyle = '#0284c7';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 / transform.scale;
      ctx.stroke();

      // Text "R" inside handle
      ctx.font = `bold ${Math.max(8, Math.round(9 / transform.scale))}px sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('R', hx, hy);

      // Radius dimension badge above line
      const badgeText = `R = ${Math.round(r)} px`;
      const badgeX = cx + r / 2;
      const badgeY = cy - 13 / transform.scale;
      ctx.font = `bold ${Math.max(9, Math.round(11 / transform.scale))}px sans-serif`;
      const textWidth = ctx.measureText(badgeText).width;
      const padH = 5 / transform.scale;
      const padV = 2.5 / transform.scale;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
      ctx.lineWidth = 1 / transform.scale;
      ctx.beginPath();
      ctx.rect(badgeX - textWidth / 2 - padH, badgeY - 7 / transform.scale - padV, textWidth + padH * 2, 14 / transform.scale + padV * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.fillText(badgeText, badgeX, badgeY);
    }

    // B) Wielokąty: Punkty zaczepu na każdy róg i informacje o kątach między bokami!
    const vertices = getShapeVertices(shape);
    if (vertices && vertices.length >= 3 && shape.shapeType !== 'circle' && shape.shapeType !== 'ellipse') {
      const N = vertices.length;
      const handleR = 7.5 / transform.scale;

      for (let i = 0; i < N; i++) {
        const pCurr = vertices[i];
        const showAngleBadge = shape.shapeType !== 'angle' || i === 1;

        if (showAngleBadge) {
          const pPrev = vertices[(i - 1 + N) % N];
          const pNext = vertices[(i + 1) % N];

          // Oblicz kąt przy tym wierzchołku
          const a1 = Math.atan2(pPrev.y - pCurr.y, pPrev.x - pCurr.x);
          const a2 = Math.atan2(pNext.y - pCurr.y, pNext.x - pCurr.x);
          let angleDeg = Math.round(Math.abs(a1 - a2) * (180 / Math.PI));
          if (angleDeg > 180) angleDeg = 360 - angleDeg;

          // Łuk kąta przy narożniku
          const arcR = 15 / transform.scale;
          ctx.beginPath();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
          ctx.lineWidth = 1.5 / transform.scale;
          ctx.setLineDash([2 / transform.scale, 2 / transform.scale]);
          ctx.arc(pCurr.x, pCurr.y, arcR, Math.min(a1, a2), Math.max(a1, a2));
          ctx.stroke();
          ctx.setLineDash([]);

          // Etykieta kąta w stopniach (np. 90°, 60°, 120°)
          const angleText = `${angleDeg}°`;
          ctx.font = `bold ${Math.max(9, Math.round(10 / transform.scale))}px sans-serif`;
          const tWidth = ctx.measureText(angleText).width;

          let bisect = (a1 + a2) / 2;
          if (Math.abs(a1 - a2) > Math.PI) bisect += Math.PI;
          const badgeDist = 24 / transform.scale;
          const bx = pCurr.x + Math.cos(bisect) * badgeDist;
          const by = pCurr.y + Math.sin(bisect) * badgeDist;

          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
          ctx.lineWidth = 1 / transform.scale;
          ctx.beginPath();
          ctx.rect(bx - tWidth / 2 - 3 / transform.scale, by - 6 / transform.scale, tWidth + 6 / transform.scale, 13 / transform.scale);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#38bdf8';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(angleText, bx, by);
        }

        // Punkt zaczepu na róg (Corner Anchor Point)
        ctx.beginPath();
        ctx.arc(pCurr.x, pCurr.y, handleR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2.5 / transform.scale;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pCurr.x, pCurr.y, handleR * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

export function getCombinedBBox(elements: CanvasElement[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} | null {
  if (elements.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const el of elements) {
    const bbox = getElementBBox(el);
    if (bbox) {
      if (bbox.minX < minX) minX = bbox.minX;
      if (bbox.minY < minY) minY = bbox.minY;
      if (bbox.maxX > maxX) maxX = bbox.maxX;
      if (bbox.maxY > maxY) maxY = bbox.maxY;
    }
  }
  if (minX === Infinity) return null;
  return { minX, minY, maxX, maxY };
}

export function getHandleAtPoint(
  worldPos: Point,
  elements: CanvasElement[],
  transform: ViewportTransform
): ResizeHandle | null {
  const threshold = 16 / transform.scale;

  // 1. Sprawdź punkt zaczepu promienia dla pojedynczego okręgu
  if (elements.length === 1 && elements[0].type === 'shape') {
    const shape = elements[0] as ShapeElement;
    if (shape.shapeType === 'circle') {
      const cx = shape.x + shape.width / 2;
      const cy = shape.y + shape.height / 2;
      const r = shape.width / 2;
      if (Math.hypot(worldPos.x - (cx + r), worldPos.y - cy) <= threshold * 1.35) {
        return 'radius';
      }
    }

    // 2. Sprawdź punkty zaczepu na rogi dla wielokątów
    const vertices = getShapeVertices(shape);
    if (vertices && vertices.length >= 3 && shape.shapeType !== 'circle' && shape.shapeType !== 'ellipse') {
      for (let i = 0; i < vertices.length; i++) {
        if (Math.hypot(worldPos.x - vertices[i].x, worldPos.y - vertices[i].y) <= threshold * 1.35) {
          return `vertex_${i}`;
        }
      }
    }
  }

  const bbox = getCombinedBBox(elements);
  if (!bbox) return null;

  const pad = 8;
  const x = bbox.minX - pad;
  const y = bbox.minY - pad;
  const w = bbox.maxX - bbox.minX + pad * 2;
  const h = bbox.maxY - bbox.minY + pad * 2;

  let testPos = worldPos;
  const rotation = elements.length === 1 ? (elements[0] as any).rotation || 0 : 0;
  if (rotation !== 0) {
    const cx = bbox.minX + (bbox.maxX - bbox.minX) / 2;
    const cy = bbox.minY + (bbox.maxY - bbox.minY) / 2;
    const rad = (-rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = worldPos.x - cx;
    const dy = worldPos.y - cy;
    testPos = {
      x: cx + dx * cos - dy * sin,
      y: cy + dx * sin + dy * cos,
    };
  }

  const rotDist = 26 / transform.scale;
  const rotX = x + w / 2;
  const rotY = y - rotDist;
  if (Math.hypot(testPos.x - rotX, testPos.y - rotY) <= threshold) {
    return 'rotate';
  }

  const handles: { handle: ResizeHandle; x: number; y: number }[] = [
    { handle: 'tl', x: x, y: y },
    { handle: 't', x: x + w / 2, y: y },
    { handle: 'tr', x: x + w, y: y },
    { handle: 'r', x: x + w, y: y + h / 2 },
    { handle: 'br', x: x + w, y: y + h },
    { handle: 'b', x: x + w / 2, y: y + h },
    { handle: 'bl', x: x, y: y + h },
    { handle: 'l', x: x, y: y + h / 2 },
  ];

  for (const hPos of handles) {
    if (Math.hypot(testPos.x - hPos.x, testPos.y - hPos.y) <= threshold) {
      return hPos.handle;
    }
  }

  return null;
}

export function drawRemoteCursor(
  ctx: CanvasRenderingContext2D,
  cursor: RemoteCursor
) {
  ctx.save();
  const color = cursor.color || '#3b82f6';

  if (cursor.isDrawing) {
    // Glowing active writing ring
    ctx.beginPath();
    ctx.arc(cursor.x, cursor.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = color + '44';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(cursor.x, cursor.y);
  ctx.lineTo(cursor.x + 14, cursor.y + 14);
  ctx.lineTo(cursor.x + 6, cursor.y + 15);
  ctx.lineTo(cursor.x, cursor.y + 20);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 11px sans-serif';
  const tagPad = 6;
  const labelText = cursor.isDrawing ? `${cursor.userName} ✏️` : cursor.userName;
  const metrics = ctx.measureText(labelText);
  const tagW = metrics.width + tagPad * 2;
  const tagH = 18;

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(cursor.x + 14, cursor.y + 14, tagW, tagH, 5);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.fillText(labelText, cursor.x + 14 + tagPad, cursor.y + 14 + 13);

  ctx.restore();
}

export function getElementBBox(element: CanvasElement): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} | null {
  if (element.type === 'stroke') {
    if (element.points.length === 0) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of element.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  } else if (element.type === 'shape') {
    return {
      minX: Math.min(element.x, element.x + element.width),
      minY: Math.min(element.y, element.y + element.height),
      maxX: Math.max(element.x, element.x + element.width),
      maxY: Math.max(element.y, element.y + element.height),
    };
  } else if (element.type === 'image' || element.type === 'text') {
    return {
      minX: element.x,
      minY: element.y,
      maxX: element.x + element.width,
      maxY: element.y + element.height,
    };
  }
  return null;
}

export function isPointInsideElement(point: Point, element: CanvasElement): boolean {
  const bbox = getElementBBox(element);
  if (!bbox) return false;
  const margin = 14;
  if (
    point.x < bbox.minX - margin ||
    point.x > bbox.maxX + margin ||
    point.y < bbox.minY - margin ||
    point.y > bbox.maxY + margin
  ) {
    return false;
  }

  if (element.type === 'image' || element.type === 'shape' || element.type === 'text') {
    return true;
  }

  for (let i = 0; i < element.points.length - 1; i++) {
    const p1 = element.points[i];
    const p2 = element.points[i + 1];
    const d = distToSegment(point, p1, p2);
    if (d <= Math.max(14, element.size / 2 + 8)) {
      return true;
    }
  }

  return false;
}

export function isElementInsideBox(
  element: CanvasElement,
  p1: Point,
  p2: Point
): boolean {
  const bbox = getElementBBox(element);
  if (!bbox) return false;

  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);

  // Check intersection
  return (
    bbox.minX <= maxX &&
    bbox.maxX >= minX &&
    bbox.minY <= maxY &&
    bbox.maxY >= minY
  );
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (l2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)));
}

// Continuous Freehand Brush Eraser
export function eraseStrokePixels(
  stroke: StrokeElement,
  erasePoint: Point,
  radius: number
): StrokeElement[] {
  const newStrokes: StrokeElement[] = [];
  let currentSegment: Point[] = [];

  for (const p of stroke.points) {
    const d = Math.hypot(p.x - erasePoint.x, p.y - erasePoint.y);
    if (d > radius) {
      currentSegment.push(p);
    } else {
      if (currentSegment.length >= 2) {
        newStrokes.push({
          ...stroke,
          id: 'stroke_' + Math.random().toString(36).substring(2, 9),
          points: currentSegment,
        });
      }
      currentSegment = [];
    }
  }

  if (currentSegment.length >= 2) {
    newStrokes.push({
      ...stroke,
      id: 'stroke_' + Math.random().toString(36).substring(2, 9),
      points: currentSegment,
    });
  }

  return newStrokes;
}

function drawSnappedVertexDot(
  ctx: CanvasRenderingContext2D,
  p: Point,
  handleR: number,
  scale: number,
  isActive: boolean
) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, isActive ? handleR * 1.35 : handleR, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 6 / scale;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = isActive ? '#38bdf8' : '#0284c7';
  ctx.lineWidth = 3 / scale;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(p.x, p.y, handleR * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = isActive ? '#0284c7' : '#38bdf8';
  ctx.fill();
}

function getSnappedNonPolyHandles(shape: ShapeElement): { center?: Point; handles: Point[] } | null {
  if (shape.shapeType === 'ellipse') {
    const cx = shape.x + shape.width / 2;
    const cy = shape.y + shape.height / 2;
    const rx = Math.abs(shape.width) / 2;
    const ry = Math.abs(shape.height) / 2;
    return {
      center: { x: cx, y: cy },
      handles: [
        { x: cx, y: cy - ry }, // 0: góra
        { x: cx + rx, y: cy }, // 1: prawo
        { x: cx, y: cy + ry }, // 2: dół
        { x: cx - rx, y: cy }, // 3: lewo
      ],
    };
  }
  if (
    shape.shapeType === 'star' ||
    shape.shapeType === 'heart' ||
    shape.shapeType === 'speech_bubble' ||
    shape.shapeType === 'axes_2d' ||
    shape.shapeType === 'coordinate_grid' ||
    shape.shapeType === 'number_line' ||
    shape.shapeType === 'curly_brace' ||
    shape.shapeType === 'right_triangle' ||
    shape.shapeType === 'angle_arc' ||
    shape.shapeType === 'parabola' ||
    shape.shapeType === 'cube_3d' ||
    shape.shapeType === 'cylinder_3d' ||
    shape.shapeType === 'function_graph'
  ) {
    return {
      handles: [
        { x: shape.x, y: shape.y }, // 0: TL
        { x: shape.x + shape.width, y: shape.y }, // 1: TR
        { x: shape.x + shape.width, y: shape.y + shape.height }, // 2: BR
        { x: shape.x, y: shape.y + shape.height }, // 3: BL
      ],
    };
  }
  return null;
}

/**
 * Rysuje interaktywne wskaźniki wierzchołków dla dopasowanego kształtu (styl Starnote / Procreate)
 * Pozwala użytkownikowi widzieć wszystkie wierzchołki kształtu i modyfikować każdy z nich przed zatwierdzeniem.
 */
export function drawSnappedShapeEditHandles(
  ctx: CanvasRenderingContext2D,
  shape: ShapeElement,
  transform: ViewportTransform,
  activeVertexIdx: number | null = null
) {
  const handleR = 9.5 / transform.scale;
  ctx.save();

  if (shape.shapeType === 'line' || shape.shapeType === 'arrow' || shape.shapeType === 'double_arrow') {
    const pts =
      shape.points && shape.points.length >= 2
        ? shape.points
        : [
            { x: shape.x, y: shape.y },
            { x: shape.x + shape.width, y: shape.y + shape.height },
          ];
    pts.forEach((p, idx) => drawSnappedVertexDot(ctx, p, handleR, transform.scale, activeVertexIdx === idx));
  } else if (shape.shapeType === 'circle') {
    const cx = shape.points?.[0]?.x ?? shape.x + shape.width / 2;
    const cy = shape.points?.[0]?.y ?? shape.y + shape.height / 2;
    const r = shape.width / 2;
    const rimPt = shape.points?.[1] ?? { x: cx + r, y: cy };

    // Kotwica środka okręgu (idx 0)
    ctx.beginPath();
    ctx.arc(cx, cy, 5 / transform.scale, 0, Math.PI * 2);
    ctx.fillStyle = activeVertexIdx === 0 ? '#0284c7' : '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5 / transform.scale;
    ctx.fill();
    ctx.stroke();

    // Uchwyt promienia na krawędzi (idx 1)
    drawSnappedVertexDot(ctx, rimPt, handleR, transform.scale, activeVertexIdx === 1);
  } else {
    const nonPoly = getSnappedNonPolyHandles(shape);
    if (nonPoly) {
      if (nonPoly.center) {
        ctx.beginPath();
        ctx.arc(nonPoly.center.x, nonPoly.center.y, 5 / transform.scale, 0, Math.PI * 2);
        ctx.fillStyle = activeVertexIdx === 4 ? '#0284c7' : '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5 / transform.scale;
        ctx.fill();
        ctx.stroke();
      }
      nonPoly.handles.forEach((p, idx) =>
        drawSnappedVertexDot(ctx, p, handleR, transform.scale, activeVertexIdx === idx)
      );
    } else {
      // Wielokąty: Trójkąt, Kwadrat, Prostokąt, Romb, Równoległobok, Pięciokąt, itp.
      const vertices = getShapeVertices(shape);
      if (vertices && vertices.length >= 3) {
        vertices.forEach((p, idx) =>
          drawSnappedVertexDot(ctx, p, handleR, transform.scale, activeVertexIdx === idx)
        );
      }
    }
  }

  ctx.restore();
}

/**
 * Sprawdza, czy punkt kliknięcia/dotknięcia trafił w którykolwiek wierzchołek dopasowanego kształtu
 */
export function getSnappedShapeVertexAtPoint(
  worldPos: Point,
  shape: ShapeElement,
  transform: ViewportTransform
): number | null {
  const threshold = 26 / transform.scale;

  if (shape.shapeType === 'line' || shape.shapeType === 'arrow' || shape.shapeType === 'double_arrow') {
    const pts =
      shape.points && shape.points.length >= 2
        ? shape.points
        : [
            { x: shape.x, y: shape.y },
            { x: shape.x + shape.width, y: shape.y + shape.height },
          ];
    for (let i = 0; i < pts.length; i++) {
      if (Math.hypot(worldPos.x - pts[i].x, worldPos.y - pts[i].y) <= threshold) {
        return i;
      }
    }
    return null;
  }

  if (shape.shapeType === 'circle') {
    const cx = shape.points?.[0]?.x ?? shape.x + shape.width / 2;
    const cy = shape.points?.[0]?.y ?? shape.y + shape.height / 2;
    const r = shape.width / 2;
    const rimPt = shape.points?.[1] ?? { x: cx + r, y: cy };
    // Uchwyt promienia (krawędź)
    if (Math.hypot(worldPos.x - rimPt.x, worldPos.y - rimPt.y) <= threshold) {
      return 1;
    }
    // Uchwyt środka
    if (Math.hypot(worldPos.x - cx, worldPos.y - cy) <= threshold) {
      return 0;
    }
    return null;
  }

  const nonPoly = getSnappedNonPolyHandles(shape);
  if (nonPoly) {
    for (let i = 0; i < nonPoly.handles.length; i++) {
      if (Math.hypot(worldPos.x - nonPoly.handles[i].x, worldPos.y - nonPoly.handles[i].y) <= threshold) {
        return i;
      }
    }
    if (nonPoly.center && Math.hypot(worldPos.x - nonPoly.center.x, worldPos.y - nonPoly.center.y) <= threshold) {
      return 4;
    }
    return null;
  }

  const vertices = getShapeVertices(shape);
  if (vertices && vertices.length >= 3) {
    for (let i = 0; i < vertices.length; i++) {
      if (Math.hypot(worldPos.x - vertices[i].x, worldPos.y - vertices[i].y) <= threshold) {
        return i;
      }
    }
  }

  return null;
}
