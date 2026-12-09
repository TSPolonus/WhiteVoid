export type Tool = 'select' | 'pen' | 'highlighter' | 'eraser' | 'laser' | 'hand' | 'shape' | 'text';

export type ShapeType =
  | 'rectangle'
  | 'square'
  | 'circle'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'trapezoid'
  | 'parallelogram'
  | 'polygon'
  | 'line'
  | 'arrow'
  | 'double_arrow'
  | 'star'
  | 'hexagon'
  | 'heart'
  | 'speech_bubble'
  | 'axes_2d'
  | 'coordinate_grid'
  | 'number_line'
  | 'curly_brace'
  | 'right_triangle'
  | 'angle_arc'
  | 'angle'
  | 'parabola'
  | 'cube_3d'
  | 'cylinder_3d'
  | 'function_graph';

export type EraserMode = 'stroke' | 'brush';

export interface Point {
  x: number;
  y: number;
  pressure?: number;
}

export interface StrokeElement {
  id: string;
  type: 'stroke';
  tool: 'pen' | 'highlighter' | 'eraser';
  points: Point[];
  color: string;
  size: number;
  opacity: number;
  straight?: boolean;
  timestamp: number;
  userId?: string;
  groupId?: string;
}

export interface GraphCurve {
  segments: Point[][];
  color: string;
  label?: string;
}

export interface BoardPlotPayload {
  curves: GraphCurve[];
  toastLabel: string;
}

export interface ShapeElement {
  id: string;
  type: 'shape';
  shapeType: ShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  fillColor?: string;
  strokeWidth: number;
  points?: Point[];
  sides?: number;
  rotation?: number;
  graphSegments?: Point[][];
  graphLabel?: string;
  graphCurveColor?: string;
  graphCurves?: GraphCurve[];
  timestamp: number;
  userId?: string;
  groupId?: string;
}

export interface ImageElement {
  id: string;
  type: 'image';
  x: number;
  y: number;
  width: number;
  height: number;
  src?: string;
  pixels?: string; // Format: "W,H,hexhexhex..." - pixel-drawn raster without <img> dependency
  gridSize?: number;
  aspectRatio: number;
  rotation?: number;
  timestamp: number;
  userId?: string;
  groupId?: string;
}

export type TextFontFamily = 'sans' | 'serif' | 'mono';

export interface TextElement {
  id: string;
  type: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  color: string;
  fontSize: number;
  fontFamily: TextFontFamily;
  bold: boolean;
  italic: boolean;
  rotation?: number;
  timestamp: number;
  userId?: string;
  groupId?: string;
}

export type CanvasElement = StrokeElement | ShapeElement | ImageElement | TextElement;

export interface ViewportTransform {
  x: number;
  y: number;
  scale: number;
}

export interface LaserPoint {
  x: number;
  y: number;
  timestamp: number;
  receivedAt?: number;
  color: string;
  size: number;
  duration?: number;
  userId?: string;
  break?: boolean; // true = początek nowego pociągnięcia, nie rysuj segmentu od poprzedniego punktu
}

export interface RemoteCursor {
  userId: string;
  userName: string;
  color: string;
  x: number;
  y: number;
  lastActive: number;
  isDrawing?: boolean;
}

export interface ToolSettings {
  pen: { color: string; size: number };
  highlighter: { color: string; size: number };
  shape: { color: string; size: number; polygonSides: number };
  laser: { color: string; size: number; duration: number };
  eraser: { mode: EraserMode; size: number };
  text: { color: string; fontSize: number; fontFamily: TextFontFamily; bold: boolean; italic: boolean };
}

export interface BoardSettings {
  id: string;
  roomCode: string;
  title: string;
  isPasswordProtected: boolean;
  passwordHash?: string;
  backgroundColor: string;
  gridType: 'dots' | 'lines' | 'none';
  gridSize: number;
  palmRejection: boolean;
}

export type NetworkMessage =
  | { type: 'ping' }
  | { type: 'pong' }
  | { type: 'chunk'; msgId: string; chunkIndex: number; totalChunks: number; data: string }
  | { type: 'join'; userId: string; userName: string; password?: string }
  | { type: 'join_ack'; success: boolean; error?: string; board?: { elements: CanvasElement[]; settings: BoardSettings } }
  | { type: 'element_add'; element: CanvasElement }
  | { type: 'element_update'; element: CanvasElement }
  | { type: 'element_delete'; id: string }
  | { type: 'board_sync'; elements: CanvasElement[]; settings: BoardSettings }
  | { type: 'laser_stroke'; points: LaserPoint[] }
  | { type: 'cursor_move'; cursor: RemoteCursor }
  | { type: 'force_refresh_images' }
  | { type: 'force_refresh_all'; elements: CanvasElement[]; settings: BoardSettings; isRequested?: boolean }
  | { type: 'request_sync'; requesterId: string }
  | { type: 'board_settings_update'; settings: Partial<BoardSettings> };
