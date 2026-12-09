import React, { useRef, useState } from 'react';
import {
  Pen,
  Highlighter,
  Sparkles,
  Square,
  Circle,
  Triangle,
  Minus,
  MoveRight,
  ArrowLeftRight,
  Diamond,
  Star,
  Hexagon,
  Heart,
  MessageSquare,
  Image as ImageIcon,
  Hand,
  MousePointer,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Share2,
  Settings,
  Trash2,
  Info,
  Lock,
  Globe,
  Wand2,
  Check,
  Compass,
  Crosshair,
  RefreshCw,
  RotateCw,
  Copy,
  ArrowUp,
  ArrowDown,
  Plus,
  Calculator,
  Type,
  Bold,
  Italic,
  Group,
  Ungroup,
} from 'lucide-react';
import type { Tool, ShapeType, BoardSettings, ToolSettings, CanvasElement } from '../types';

interface ToolbarProps {
  currentTool: Tool;
  currentShape: ShapeType;
  toolSettings: ToolSettings;
  autoShapeEnabled: boolean;
  scale: number;
  canUndo: boolean;
  canRedo: boolean;
  boardSettings: BoardSettings;
  connectedCount: number;
  selectedElementId: string | null;
  selectedElement?: CanvasElement | null;
  selectedCount: number;
  isGroupSelected?: boolean;
  canGroup?: boolean;
  canUngroup?: boolean;
  isTouchDevice: boolean;
  onToolChange: (tool: Tool) => void;
  onShapeChange: (shape: ShapeType) => void;
  onUpdateToolSetting: <T extends keyof ToolSettings>(tool: T, settings: Partial<ToolSettings[T]>) => void;
  onToggleAutoShape: () => void;
  onTogglePalmRejection: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onImageUpload: (file: File) => void;
  onClearCanvas: () => void;
  onOpenShareModal: () => void;
  onOpenSettingsModal: () => void;
  onOpenAboutModal: () => void;
  onDuplicateSelected: () => void;
  onRotateSelected: () => void;
  onDeleteSelected: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onUpdateCircleRadius?: (radius: number) => void;
  onUpdateSelectedColor?: (color: string) => void;
  onGroupSelected?: () => void;
  onUngroupSelected?: () => void;
  isCalculatorOpen?: boolean;
  onToggleCalculator?: () => void;
  isInLobby: boolean;
  isHost?: boolean;
  onHostForceRefresh?: () => void;
  onRecenterBoard?: () => void;
}

const PEN_COLORS = [
  '#0f172a',
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#9333ea',
  '#ea580c',
  '#ffffff',
  '#38bdf8',
];

const HIGHLIGHTER_COLORS = [
  '#facc15',
  '#4ade80',
  '#38bdf8',
  '#f43f5e',
  '#c084fc',
  '#fb923c',
];

const LASER_COLORS = [
  { name: 'Czerwony', value: '#f43f5e' },
  { name: 'Błękitny', value: '#38bdf8' },
  { name: 'Zielony', value: '#22c55e' },
  { name: 'Fioletowy', value: '#c084fc' },
];

const LASER_DURATIONS = [
  { label: '0.6s', value: 600 },
  { label: '1.2s', value: 1200 },
  { label: '2.0s', value: 2000 },
  { label: '3.5s', value: 3500 },
];

const PolygonIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polygon points="12 2 22 9.2 18.2 21 5.8 21 2 9.2" />
  </svg>
);

const Axes2DIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="2" y1="12" x2="22" y2="12" />
    <line x1="12" y1="22" x2="12" y2="2" />
    <polyline points="19 9 22 12 19 15" />
    <polyline points="9 5 12 2 15 5" />
    <line x1="7" y1="10.5" x2="7" y2="13.5" />
    <line x1="17" y1="10.5" x2="17" y2="13.5" />
    <line x1="10.5" y1="17" x2="13.5" y2="17" />
  </svg>
);

const CoordGridIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 7h18M3 17h18M7 3v18M17 3v18" strokeWidth="1" opacity="0.45" />
    <line x1="2" y1="12" x2="22" y2="12" strokeWidth="2" />
    <line x1="12" y1="22" x2="12" y2="2" strokeWidth="2" />
    <polyline points="19 9 22 12 19 15" strokeWidth="2" />
    <polyline points="9 5 12 2 15 5" strokeWidth="2" />
  </svg>
);

const NumberLineIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="2" y1="12" x2="22" y2="12" />
    <polyline points="19 9 22 12 19 15" />
    <line x1="5" y1="9" x2="5" y2="15" />
    <line x1="12" y1="8" x2="12" y2="16" />
    <line x1="16" y1="9.5" x2="16" y2="14.5" />
  </svg>
);

const CurlyBraceIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 3c-2.5 0-3.5 1-3.5 3.5v3c0 1.5-1.5 2.5-3.5 2.5 2 0 3.5 1 3.5 2.5v3c0 2.5 1 3.5 3.5 3.5" />
  </svg>
);

const RightTriangleIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="4 3 4 20 21 20" />
    <polyline points="4 14 10 14 10 20" />
  </svg>
);

const AngleArcIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="18 4 4 19 21 19" />
    <path d="M10.5 12a9 9 0 0 1 2.5 7" />
  </svg>
);

const ParabolaIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 4 Q 12 34 20 4" />
  </svg>
);

const Cube3DIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="8" width="12" height="12" />
    <polyline points="4 8 9 3 21 3 16 8" />
    <polyline points="21 3 21 15 16 20" />
  </svg>
);

const Cylinder3DIcon: React.FC<{ size?: number }> = ({ size = 17 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="12" cy="6" rx="7" ry="3" />
    <path d="M5 6v12c0 1.66 3.13 3 7 3s7-1.34 7-3V6" />
  </svg>
);

const RubberEraserIcon: React.FC<{ size?: number }> = ({ size = 19 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    {/* Niebieska górna część gumki */}
    <path
      d="M8.8 9.2L13.6 4.4L20.6 11.4L15.8 16.2L8.8 9.2Z"
      fill="#38bdf8"
      fillOpacity="0.88"
    />
    {/* Różowa dolna część ścierająca */}
    <path
      d="M8.8 9.2L15.8 16.2L12.0 20.0H8.8L3.4 14.6L8.8 9.2Z"
      fill="#fb7185"
      fillOpacity="0.95"
    />
    {/* Wyraźny kontur gumki */}
    <path
      d="M13.6 4.4L20.6 11.4L12.0 20.0H8.8L3.4 14.6L13.6 4.4Z"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Linia podziału między częścią różową i niebieską */}
    <line
      x1="8.8"
      y1="9.2"
      x2="15.8"
      y2="16.2"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    {/* Delikatny połysk na różowej gumie */}
    <line
      x1="6.3"
      y1="14.5"
      x2="9.3"
      y2="11.5"
      stroke="rgba(255, 255, 255, 0.72)"
      strokeWidth="1.25"
      strokeLinecap="round"
    />
    {/* Linia powierzchni ścierania */}
    <line
      x1="8.8"
      y1="20.0"
      x2="21.0"
      y2="20.0"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </svg>
);

const ToolbarGripIcon: React.FC<{ horizontal?: boolean; size?: number }> = ({ horizontal = false, size = 14 }) =>
  horizontal ? (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="4" cy="5.5" r="1.35" />
      <circle cx="8" cy="5.5" r="1.35" />
      <circle cx="12" cy="5.5" r="1.35" />
      <circle cx="4" cy="10.5" r="1.35" />
      <circle cx="8" cy="10.5" r="1.35" />
      <circle cx="12" cy="10.5" r="1.35" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="5.5" cy="4" r="1.35" />
      <circle cx="5.5" cy="8" r="1.35" />
      <circle cx="5.5" cy="12" r="1.35" />
      <circle cx="10.5" cy="4" r="1.35" />
      <circle cx="10.5" cy="8" r="1.35" />
      <circle cx="10.5" cy="12" r="1.35" />
    </svg>
  );

const getPolygonName = (sides: number): string => {
  switch (sides) {
    case 3:
      return 'Trójkąt';
    case 4:
      return 'Kwadrat';
    case 5:
      return 'Pięciokąt';
    case 6:
      return 'Sześciokąt';
    case 7:
      return 'Siedmiokąt';
    case 8:
      return 'Ośmiokąt';
    default:
      return `${sides}-kąt`;
  }
};

const getShapePolishName = (shapeType: ShapeType): string => {
  switch (shapeType) {
    case 'rectangle':
      return 'Prostokąt';
    case 'circle':
      return 'Okrąg';
    case 'triangle':
      return 'Trójkąt';
    case 'diamond':
      return 'Romb';
    case 'polygon':
      return 'Wielokąt';
    case 'star':
      return 'Gwiazda';
    case 'hexagon':
      return 'Sześciokąt';
    case 'heart':
      return 'Serce';
    case 'speech_bubble':
      return 'Dymek';
    case 'line':
      return 'Linia';
    case 'arrow':
      return 'Strzałka';
    case 'double_arrow':
      return 'Strzałka 2x';
    case 'axes_2d':
      return 'Układ 2D';
    case 'coordinate_grid':
      return 'Układ 2D z siatką';
    case 'number_line':
      return 'Oś liczbowa';
    case 'curly_brace':
      return 'Klamra {';
    case 'right_triangle':
      return 'Trójkąt prostokątny';
    case 'angle_arc':
    case 'angle':
      return 'Kąt';
    case 'parabola':
      return 'Parabola';
    case 'cube_3d':
      return 'Sześcian 3D';
    case 'cylinder_3d':
      return 'Walec 3D';
    case 'function_graph':
      return 'Wykres f(x)';
    default:
      return 'Kształt';
  }
};

const QUICK_SELECTION_COLORS = ['#0f172a', '#2563eb', '#dc2626', '#16a34a', '#9333ea', '#facc15', '#ffffff'];

const SHAPES_LIST: { type: ShapeType; label: string; icon: React.ReactNode }[] = [
  { type: 'rectangle', label: 'Prostokąt', icon: <Square size={17} /> },
  { type: 'circle', label: 'Koło / Elipsa', icon: <Circle size={17} /> },
  { type: 'triangle', label: 'Trójkąt', icon: <Triangle size={17} /> },
  { type: 'diamond', label: 'Romb', icon: <Diamond size={17} /> },
  { type: 'polygon', label: 'Wielokąt foremny (N boków)', icon: <PolygonIcon size={17} /> },
  { type: 'star', label: 'Gwiazda', icon: <Star size={17} /> },
  { type: 'hexagon', label: 'Sześciokąt', icon: <Hexagon size={17} /> },
  { type: 'heart', label: 'Serce', icon: <Heart size={17} /> },
  { type: 'speech_bubble', label: 'Dymek', icon: <MessageSquare size={17} /> },
  { type: 'line', label: 'Linia prosta', icon: <Minus size={17} /> },
  { type: 'arrow', label: 'Strzałka', icon: <MoveRight size={17} /> },
  { type: 'double_arrow', label: 'Strzałka obustronna', icon: <ArrowLeftRight size={17} /> },
];

const MATH_SHAPES_LIST: { type: ShapeType; label: string; icon: React.ReactNode }[] = [
  { type: 'axes_2d', label: 'Układ współrzędnych 2D', icon: <Axes2DIcon size={17} /> },
  { type: 'coordinate_grid', label: 'Układ współrzędnych 2D z siatką', icon: <CoordGridIcon size={17} /> },
  { type: 'number_line', label: 'Oś liczbowa', icon: <NumberLineIcon size={17} /> },
  { type: 'curly_brace', label: 'Klamra do układów równań {', icon: <CurlyBraceIcon size={17} /> },
  { type: 'right_triangle', label: 'Trójkąt prostokątny (90°)', icon: <RightTriangleIcon size={17} /> },
  { type: 'angle_arc', label: 'Kąt z łukiem', icon: <AngleArcIcon size={17} /> },
  { type: 'parabola', label: 'Parabola', icon: <ParabolaIcon size={17} /> },
  { type: 'cube_3d', label: 'Sześcian / Prostopadłościan 3D', icon: <Cube3DIcon size={17} /> },
  { type: 'cylinder_3d', label: 'Walec 3D', icon: <Cylinder3DIcon size={17} /> },
];

const renderShapeIcon = (shape: ShapeType, size = 18): React.ReactNode => {
  switch (shape) {
    case 'rectangle': return <Square size={size} />;
    case 'circle': return <Circle size={size} />;
    case 'triangle': return <Triangle size={size} />;
    case 'diamond': return <Diamond size={size} />;
    case 'polygon': return <PolygonIcon size={size} />;
    case 'star': return <Star size={size} />;
    case 'hexagon': return <Hexagon size={size} />;
    case 'heart': return <Heart size={size} />;
    case 'speech_bubble': return <MessageSquare size={size} />;
    case 'line': return <Minus size={size} />;
    case 'arrow': return <MoveRight size={size} />;
    case 'double_arrow': return <ArrowLeftRight size={size} />;
    case 'axes_2d': return <Axes2DIcon size={size} />;
    case 'coordinate_grid': return <CoordGridIcon size={size} />;
    case 'number_line': return <NumberLineIcon size={size} />;
    case 'curly_brace': return <CurlyBraceIcon size={size} />;
    case 'right_triangle': return <RightTriangleIcon size={size} />;
    case 'angle_arc': return <AngleArcIcon size={size} />;
    case 'parabola': return <ParabolaIcon size={size} />;
    case 'cube_3d': return <Cube3DIcon size={size} />;
    case 'cylinder_3d': return <Cylinder3DIcon size={size} />;
    default: return <Square size={size} />;
  }
};

export const Toolbar: React.FC<ToolbarProps> = ({
  currentTool,
  currentShape,
  toolSettings,
  autoShapeEnabled,
  scale,
  canUndo,
  canRedo,
  boardSettings,
  connectedCount,
  selectedElementId,
  selectedElement,
  selectedCount,
  isGroupSelected,
  canGroup,
  canUngroup,
  isTouchDevice,
  onToolChange,
  onShapeChange,
  onUpdateToolSetting,
  onToggleAutoShape,
  onTogglePalmRejection,
  onUndo,
  onRedo,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onImageUpload,
  onClearCanvas,
  onOpenShareModal,
  onOpenSettingsModal,
  onOpenAboutModal,
  onDuplicateSelected,
  onRotateSelected,
  onDeleteSelected,
  onBringToFront,
  onSendToBack,
  onUpdateCircleRadius,
  onUpdateSelectedColor,
  onGroupSelected,
  onUngroupSelected,
  isCalculatorOpen,
  onToggleCalculator,
  isInLobby,
  isHost,
  onHostForceRefresh,
  onRecenterBoard,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showSubMenu, setShowSubMenu] = useState<Tool | null>('pen');
  const [toolbarDock, setToolbarDock] = useState<'bottom' | 'left'>(() => {
    try {
      return localStorage.getItem('whitevoid_toolbar_dock') === 'left' ? 'left' : 'bottom';
    } catch {
      return 'bottom';
    }
  });
  const [dockDrag, setDockDrag] = useState<{
    pointerId: number;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    isDragging: boolean;
    hoverTarget: 'bottom' | 'left';
  } | null>(null);

  const persistToolbarDock = (nextDock: 'bottom' | 'left') => {
    setToolbarDock(nextDock);
    try {
      localStorage.setItem('whitevoid_toolbar_dock', nextDock);
    } catch {
      // ignore storage errors
    }
  };

  const handleDockPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture not supported
    }
    setDockDrag({
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      isDragging: false,
      hoverTarget: toolbarDock,
    });
  };

  const handleDockPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dockDrag || dockDrag.pointerId !== e.pointerId) return;
    const dx = e.clientX - dockDrag.startX;
    const dy = e.clientY - dockDrag.startY;
    const isDragging = dockDrag.isDragging || Math.hypot(dx, dy) >= 6;
    const w = window.innerWidth;
    const h = window.innerHeight;
    let hoverTarget: 'bottom' | 'left' = toolbarDock;
    if (toolbarDock === 'bottom') {
      hoverTarget =
        (e.clientX < Math.max(135, w * 0.32) && e.clientY < h - 70) ||
        (dx < -90 && e.clientX < w * 0.42)
          ? 'left'
          : 'bottom';
    } else {
      hoverTarget =
        e.clientX > Math.max(150, w * 0.28) || e.clientY > h * 0.78
          ? 'bottom'
          : 'left';
    }
    setDockDrag({
      pointerId: dockDrag.pointerId,
      startX: dockDrag.startX,
      startY: dockDrag.startY,
      dx,
      dy,
      isDragging,
      hoverTarget,
    });
  };

  const handleDockPointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dockDrag || dockDrag.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (dockDrag.isDragging) {
      persistToolbarDock(dockDrag.hoverTarget);
    }
    setDockDrag(null);
  };

  const handleDockDoubleClick = () => {
    persistToolbarDock(toolbarDock === 'left' ? 'bottom' : 'left');
  };

  const isLeftDock = toolbarDock === 'left';
  const hasOpenPopover =
    (showSubMenu === 'pen' && currentTool === 'pen') ||
    (showSubMenu === 'highlighter' && currentTool === 'highlighter') ||
    (showSubMenu === 'eraser' && currentTool === 'eraser') ||
    (showSubMenu === 'laser' && currentTool === 'laser') ||
    (showSubMenu === 'shape' && currentTool === 'shape') ||
    (showSubMenu === 'text' && currentTool === 'text');

  const handleToolClick = (tool: Tool) => {
    if (currentTool === tool) {
      setShowSubMenu(showSubMenu === tool ? null : tool);
    } else {
      onToolChange(tool);
      if (['pen', 'highlighter', 'shape', 'eraser', 'laser', 'text'].includes(tool)) {
        setShowSubMenu(tool);
      } else {
        setShowSubMenu(null);
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      onImageUpload(e.target.files[0]);
      e.target.value = '';
    }
  };

  return (
    <>
      {/* Top Bar: Logo, Lobby Code, Palm Rejection & Share */}
      <header
        style={{
          position: 'absolute',
          top: 'max(8px, env(safe-area-inset-top))',
          left: 'max(8px, env(safe-area-inset-left))',
          right: 'max(8px, env(safe-area-inset-right))',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'none',
          zIndex: 35,
          gap: 6,
        }}
      >
        <div
          className="glass-panel"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 12px',
            borderRadius: 14,
            pointerEvents: 'auto',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              background: 'linear-gradient(135deg, #38bdf8, #818cf8)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 'bold',
              color: '#0f172a',
              fontSize: 15,
            }}
          >
            ∞
          </div>
          <div>
            {isInLobby ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: 13, color: '#f8fafc' }}>
                    WhiteVoid
                  </span>
                  <span style={{ color: '#475569', fontSize: 12 }}>•</span>
                  <span style={{ fontWeight: 600, fontSize: 12, color: '#cbd5e1' }}>
                    Lobby:
                  </span>
                  <span
                    style={{
                      fontWeight: 800,
                      fontSize: 13,
                      color: '#38bdf8',
                      letterSpacing: 1.5,
                      background: 'rgba(56, 189, 248, 0.15)',
                      padding: '1px 6px',
                      borderRadius: 6,
                    }}
                  >
                    {boardSettings.roomCode}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 10,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    color: boardSettings.isPasswordProtected ? '#fbbf24' : '#4ade80',
                  }}
                >
                  {boardSettings.isPasswordProtected ? <Lock size={10} /> : <Globe size={10} />}
                  <span>{boardSettings.isPasswordProtected ? 'Hasło' : 'Publiczne'}</span>
                  <span style={{ color: '#64748b' }}>•</span>
                  <span style={{ color: '#94a3b8' }}>
                    {connectedCount > 1 ? `${connectedCount} os. online` : 'Tylko Ty'}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#f8fafc', lineHeight: 1.15 }}>
                  WhiteVoid
                </div>
                <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 1 }}>
                  Tryb Solo
                </div>
              </>
            )}
          </div>
        </div>

        {isTouchDevice && (
          <button
            className={`glass-panel glass-btn ${boardSettings.palmRejection ? 'active' : ''}`}
            onClick={onTogglePalmRejection}
            title={
              boardSettings.palmRejection
                ? 'Ochrona przed dłonią: WŁĄCZONA (Tylko rysik rysuje, dłoń przesuwa)'
                : 'Ochrona przed dłonią: WYŁĄCZONA'
            }
            style={{
              pointerEvents: 'auto',
              padding: '6px 12px',
              borderRadius: 12,
              fontSize: 12,
              fontWeight: 600,
              gap: 6,
              display: 'flex',
              alignItems: 'center',
              color: boardSettings.palmRejection ? '#38bdf8' : '#94a3b8',
            }}
          >
            <span>✍️</span>
            <span className="hidden-mobile">
              {boardSettings.palmRejection ? 'Rysik rysuje / Dłoń przesuwa' : 'Tryb dotyku'}
            </span>
          </button>
        )}

        <div
          className="glass-panel"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: 4,
            borderRadius: 14,
            pointerEvents: 'auto',
            flexShrink: 0,
          }}
        >
          {/* Przycisk wyśrodkowania na środek tablicy */}
          <button
            className="glass-btn"
            onClick={onRecenterBoard || onResetZoom}
            title="Powrót na środek tablicy (Wyśrodkuj widok / Home)"
            style={{
              padding: '6px 10px',
              gap: 5,
              color: '#38bdf8',
              fontWeight: 600,
              fontSize: 12,
            }}
          >
            <Compass size={15} />
            <span className="hidden-mobile">Środek</span>
          </button>

          {/* Opcja dla Hosta w lobby: Wymuszenie pełnego odświeżenia całej tablicy dla wszystkich */}
          {isInLobby && isHost && onHostForceRefresh && (
            <button
              className="glass-btn"
              onClick={onHostForceRefresh}
              title="Odśwież całą tablicę u wszystkich uczestników (Host)"
              style={{
                padding: '6px 10px',
                gap: 5,
                background: 'rgba(234, 179, 8, 0.18)',
                color: '#facc15',
                border: '1px solid rgba(250, 204, 21, 0.4)',
                fontWeight: 600,
                fontSize: 12,
              }}
            >
              <RefreshCw size={14} />
              <span className="hidden-mobile">Odśwież wszystko</span>
            </button>
          )}

          <button
            className="glass-btn"
            onClick={onOpenShareModal}
            title={isInLobby ? 'Lobby i kod pokoju' : 'Utwórz lub dołącz do lobby'}
            style={{
              padding: '6px 11px',
              gap: 5,
              background: 'rgba(56, 189, 248, 0.2)',
              color: '#38bdf8',
              fontWeight: 600,
              fontSize: 12,
            }}
          >
            <Share2 size={15} />
            <span className="hidden-mobile">{isInLobby ? 'Lobby / Kod' : 'Lobby'}</span>
          </button>

          <button
            className="glass-btn"
            onClick={onOpenSettingsModal}
            title="Ustawienia tablicy"
            style={{ padding: 6 }}
          >
            <Settings size={17} />
          </button>

          <button
            className="glass-btn"
            onClick={onOpenAboutModal}
            title="O aplikacji i licencja (Informacje)"
            style={{ padding: 6, color: '#38bdf8' }}
          >
            <Info size={17} />
          </button>

          <button
            className="glass-btn"
            onClick={onClearCanvas}
            title="Wyczyść tablicę"
            style={{ padding: 6, color: '#f87171' }}
          >
            <Trash2 size={17} />
          </button>
        </div>
      </header>

      {/* Floating Selection Controls */}
      {selectedElementId && currentTool === 'select' && (
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            top: 'max(68px, calc(env(safe-area-inset-top) + 60px))',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 6,
            padding: '6px 10px',
            borderRadius: 16,
            background: 'rgba(15, 23, 42, 0.88)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            zIndex: 40,
            animation: 'fadeIn 0.15s ease-out',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)',
            maxWidth: '94vw',
          }}
        >
          {/* Etykieta typu zaznaczonego obiektu */}
          <span
            style={{
              fontSize: 11,
              color: '#38bdf8',
              fontWeight: 700,
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(56, 189, 248, 0.25)',
              padding: '4px 8px',
              borderRadius: 8,
              letterSpacing: '0.02em',
              whiteSpace: 'nowrap',
            }}
          >
            {isGroupSelected
              ? `Grupa (${selectedCount})`
              : selectedCount > 1
                ? `${selectedCount} zaznaczonych`
                : selectedElement?.type === 'image'
                ? 'Obrazek'
                : selectedElement?.type === 'text'
                  ? 'Tekst'
                  : selectedElement?.type === 'stroke'
                    ? 'Kreska'
                    : selectedElement?.type === 'shape'
                      ? getShapePolishName(selectedElement.shapeType)
                      : 'Obiekt'}
          </span>

          {/* Promień dla okręgu lub wymiary dla pozostałych kształtów/obrazków */}
          {selectedCount === 1 && selectedElement?.type === 'shape' && selectedElement.shapeType === 'circle' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                paddingLeft: 6,
                paddingRight: 4,
                borderLeft: '1px solid rgba(255, 255, 255, 0.12)',
              }}
            >
              <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>R:</span>
              <button
                className="glass-btn"
                onClick={() => onUpdateCircleRadius?.(Math.max(5, selectedElement.width / 2 - 10))}
                title="Zmniejsz promień o 10px"
                style={{ width: 24, height: 24, padding: 0, borderRadius: 7 }}
              >
                <Minus size={12} />
              </button>
              <input
                type="number"
                className="no-spin-input"
                min="5"
                max="5000"
                value={Math.round(selectedElement.width / 2)}
                onChange={(e) => onUpdateCircleRadius?.(Math.max(5, parseInt(e.target.value, 10) || 10))}
                style={{
                  width: 50,
                  height: 24,
                  background: 'rgba(0, 0, 0, 0.45)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: 7,
                  color: '#f8fafc',
                  textAlign: 'center',
                  fontSize: 12,
                  fontWeight: 600,
                  outline: 'none',
                }}
              />
              <span style={{ fontSize: 11, color: '#94a3b8' }}>px</span>
              <button
                className="glass-btn"
                onClick={() => onUpdateCircleRadius?.(selectedElement.width / 2 + 10)}
                title="Zwiększ promień o 10px"
                style={{ width: 24, height: 24, padding: 0, borderRadius: 7 }}
              >
                <Plus size={12} />
              </button>
            </div>
          )}

          {selectedCount === 1 &&
            selectedElement &&
            ((selectedElement.type === 'shape' && selectedElement.shapeType !== 'circle') ||
              selectedElement.type === 'image') && (
              <span
                style={{
                  fontSize: 11,
                  color: '#cbd5e1',
                  background: 'rgba(255, 255, 255, 0.06)',
                  padding: '4px 8px',
                  borderRadius: 7,
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                }}
                title="Aktualne wymiary elementu"
              >
                {Math.round(selectedElement.width)} × {Math.round(selectedElement.height)} px
              </span>
            )}

          {selectedCount === 1 && selectedElement?.type === 'text' && (
            <span
              style={{
                fontSize: 11,
                color: '#cbd5e1',
                background: 'rgba(255, 255, 255, 0.06)',
                padding: '4px 8px',
                borderRadius: 7,
                fontWeight: 500,
                whiteSpace: 'nowrap',
              }}
              title="Rozmiar czcionki"
            >
              {Math.round(selectedElement.fontSize)} px
            </span>
          )}

          {/* Szybka zmiana koloru dla kształtów, kresek i tekstu */}
          {onUpdateSelectedColor &&
            (selectedCount > 1 ||
              selectedElement?.type === 'shape' ||
              selectedElement?.type === 'stroke' ||
              selectedElement?.type === 'text') && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  paddingLeft: 6,
                  paddingRight: 2,
                  borderLeft: '1px solid rgba(255, 255, 255, 0.12)',
                }}
              >
                {QUICK_SELECTION_COLORS.map((col) => {
                  const isActiveColor =
                    selectedCount === 1 &&
                    selectedElement &&
                    selectedElement.type !== 'image' &&
                    selectedElement.color.toLowerCase() === col.toLowerCase();
                  return (
                    <button
                      key={col}
                      onClick={() => onUpdateSelectedColor(col)}
                      title={`Zmień kolor na ${col}`}
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: '50%',
                        backgroundColor: col,
                        border: isActiveColor ? '2px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.35)',
                        cursor: 'pointer',
                        padding: 0,
                        transform: isActiveColor ? 'scale(1.15)' : 'scale(1)',
                        transition: 'transform 0.12s ease',
                      }}
                    />
                  );
                })}
              </div>
            )}

          <div style={{ width: 1, height: 18, background: 'rgba(255, 255, 255, 0.12)' }} />

          <button
            className="glass-btn"
            onClick={onRotateSelected}
            title="Obróć o 90° (lub przeciągnij niebieski punkt u góry, by obrócić o dowolny kąt)"
            style={{ padding: '5px 9px', fontSize: 12, gap: 5, borderRadius: 9 }}
          >
            <RotateCw size={14} color="#38bdf8" />
            <span>Obróć 90°</span>
          </button>

          {canGroup && onGroupSelected && (
            <button
              className="glass-btn"
              onClick={onGroupSelected}
              title="Grupuj zaznaczone obiekty w jeden (Ctrl+G)"
              style={{ padding: '5px 9px', fontSize: 12, gap: 5, borderRadius: 9 }}
            >
              <Group size={14} color="#38bdf8" />
              <span>Grupuj</span>
            </button>
          )}

          {canUngroup && onUngroupSelected && (
            <button
              className="glass-btn"
              onClick={onUngroupSelected}
              title="Rozgrupuj obiekty (Ctrl+Shift+G)"
              style={{ padding: '5px 9px', fontSize: 12, gap: 5, borderRadius: 9 }}
            >
              <Ungroup size={14} color="#fbbf24" />
              <span>Rozgrupuj</span>
            </button>
          )}

          <button
            className="glass-btn"
            onClick={onDuplicateSelected}
            title="Duplikuj element"
            style={{ padding: '5px 9px', fontSize: 12, gap: 5, borderRadius: 9 }}
          >
            <Copy size={14} color="#cbd5e1" />
            <span>Duplikuj</span>
          </button>

          <button
            className="glass-btn"
            onClick={onBringToFront}
            title="Przesuń na wierzch"
            style={{ padding: '5px 9px', fontSize: 12, gap: 4, borderRadius: 9 }}
          >
            <ArrowUp size={14} color="#cbd5e1" />
            <span className="hidden-mobile">Na wierzch</span>
          </button>

          <button
            className="glass-btn"
            onClick={onSendToBack}
            title="Przesuń pod spód"
            style={{ padding: '5px 9px', fontSize: 12, gap: 4, borderRadius: 9 }}
          >
            <ArrowDown size={14} color="#cbd5e1" />
            <span className="hidden-mobile">Pod spód</span>
          </button>

          <div style={{ width: 1, height: 18, background: 'rgba(255, 255, 255, 0.12)' }} />

          <button
            className="glass-btn"
            onClick={onDeleteSelected}
            title="Usuń obiekt"
            style={{
              padding: '5px 10px',
              fontSize: 12,
              gap: 5,
              borderRadius: 9,
              color: '#fca5a5',
              background: 'rgba(248, 113, 113, 0.14)',
              border: '1px solid rgba(248, 113, 113, 0.25)',
            }}
          >
            <Trash2 size={14} />
            <span>Usuń</span>
          </button>
        </div>
      )}

      {/* Drop-Zone Preview While Dragging Toolbar */}
      {dockDrag?.isDragging && (
        <div
          style={{
            position: 'absolute',
            pointerEvents: 'none',
            zIndex: 34,
            borderRadius: 20,
            border: '2px dashed #38bdf8',
            background: 'rgba(56, 189, 248, 0.14)',
            boxShadow: '0 0 24px rgba(56, 189, 248, 0.28)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#7dd3fc',
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.02em',
            transition: 'all 0.12s ease',
            ...(dockDrag.hoverTarget === 'left'
              ? {
                  left: 'max(8px, env(safe-area-inset-left))',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: 54,
                  height: 'min(420px, 60dvh)',
                  writingMode: 'vertical-rl' as const,
                }
              : {
                  bottom: 'max(12px, env(safe-area-inset-bottom))',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: 'min(440px, 76vw)',
                  height: 50,
                }),
          }}
        >
          {dockDrag.hoverTarget === 'left' ? 'Lewa strona' : 'Dół ekranu'}
        </div>
      )}

      {/* Main Floating Dock (Bottom or Left) */}
      <div
        style={{
          position: 'absolute',
          ...(isLeftDock
            ? {
                left: 'max(8px, env(safe-area-inset-left))',
                top: '50%',
                transform: dockDrag?.isDragging
                  ? `translate(${dockDrag.dx}px, calc(-50% + ${dockDrag.dy}px))`
                  : 'translateY(-50%)',
                flexDirection: 'row' as const,
                maxWidth: 'calc(100vw - 16px)',
                maxHeight: 'calc(100dvh - 136px)',
              }
            : {
                bottom: 'max(12px, env(safe-area-inset-bottom))',
                left: '50%',
                transform: dockDrag?.isDragging
                  ? `translate(calc(-50% + ${dockDrag.dx}px), ${dockDrag.dy}px)`
                  : 'translateX(-50%)',
                flexDirection: 'column' as const,
                maxWidth: '96vw',
              }),
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          zIndex: 35,
          transition: dockDrag?.isDragging ? 'none' : 'opacity 0.15s ease',
        }}
      >
        {hasOpenPopover && (
          <div
            style={{
              order: isLeftDock ? 1 : 0,
              maxWidth: isLeftDock ? 'min(420px, calc(100vw - 82px))' : '100%',
              maxHeight: isLeftDock ? 'calc(100dvh - 136px)' : undefined,
              overflowY: isLeftDock ? 'auto' : undefined,
            }}
          >
        {/* 1. PEN SETTINGS POPOVER */}
        {showSubMenu === 'pen' && currentTool === 'pen' && (
          <div
            className="glass-panel"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '8px 14px',
              borderRadius: 16,
              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700 }}>Długopis:</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {PEN_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => onUpdateToolSetting('pen', { color: c })}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    backgroundColor: c,
                    border: toolSettings.pen.color === c ? '2px solid #38bdf8' : '2px solid rgba(255,255,255,0.2)',
                    cursor: 'pointer',
                    transform: toolSettings.pen.color === c ? 'scale(1.2)' : 'scale(1)',
                    transition: 'all 0.15s ease',
                  }}
                  title={c}
                />
              ))}

              <label
                style={{
                  position: 'relative',
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)',
                  cursor: 'pointer',
                  border: '2px solid rgba(255,255,255,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="Własny kolor"
              >
                <input
                  type="color"
                  value={toolSettings.pen.color}
                  onChange={(e) => onUpdateToolSetting('pen', { color: e.target.value })}
                  style={{ opacity: 0, position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                />
              </label>
            </div>

            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.15)' }} />

            {/* Pretty Slider + Live Preview Circle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="range"
                min="1"
                max="36"
                className="pretty-slider"
                value={toolSettings.pen.size}
                onChange={(e) => onUpdateToolSetting('pen', { size: Number(e.target.value) })}
                style={{ width: 75 }}
              />
              <div
                style={{
                  width: Math.min(22, Math.max(4, toolSettings.pen.size)),
                  height: Math.min(22, Math.max(4, toolSettings.pen.size)),
                  borderRadius: '50%',
                  backgroundColor: toolSettings.pen.color,
                  boxShadow: `0 0 6px ${toolSettings.pen.color}`,
                }}
                title={`Grubość: ${toolSettings.pen.size}px`}
              />
              <span style={{ fontSize: 11, color: '#f8fafc', minWidth: 20 }}>
                {toolSettings.pen.size}px
              </span>
            </div>
          </div>
        )}

        {/* 2. HIGHLIGHTER SETTINGS POPOVER (Okrągły) */}
        {showSubMenu === 'highlighter' && currentTool === 'highlighter' && (
          <div
            className="glass-panel"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '8px 14px',
              borderRadius: 16,
              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: 11, color: '#facc15', fontWeight: 700 }}>Zakreślacz (okrągły):</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {HIGHLIGHTER_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => onUpdateToolSetting('highlighter', { color: c })}
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    backgroundColor: c,
                    border: toolSettings.highlighter.color === c ? '2px solid #ffffff' : '2px solid rgba(255,255,255,0.2)',
                    cursor: 'pointer',
                    transform: toolSettings.highlighter.color === c ? 'scale(1.2)' : 'scale(1)',
                    transition: 'all 0.15s ease',
                  }}
                  title={c}
                />
              ))}
            </div>

            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.15)' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="range"
                min="8"
                max="60"
                className="pretty-slider"
                value={toolSettings.highlighter.size}
                onChange={(e) => onUpdateToolSetting('highlighter', { size: Number(e.target.value) })}
                style={{ width: 75 }}
              />
              <div
                style={{
                  width: Math.min(24, Math.max(8, toolSettings.highlighter.size / 2)),
                  height: Math.min(24, Math.max(8, toolSettings.highlighter.size / 2)),
                  borderRadius: '50%',
                  backgroundColor: toolSettings.highlighter.color,
                  opacity: 0.6,
                }}
              />
              <span style={{ fontSize: 11, color: '#f8fafc', minWidth: 20 }}>
                {toolSettings.highlighter.size}px
              </span>
            </div>
          </div>
        )}

        {/* 3. ERASER SETTINGS POPOVER (Pędzel wycierający + suwak grubości) */}
        {showSubMenu === 'eraser' && currentTool === 'eraser' && (
          <div
            className="glass-panel"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '8px 14px',
              borderRadius: 16,
              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700 }}>Gumka:</span>
            <button
              className={`glass-btn ${toolSettings.eraser.mode === 'brush' ? 'active' : ''}`}
              onClick={() => onUpdateToolSetting('eraser', { mode: 'brush' })}
              style={{ padding: '5px 9px', fontSize: 11, gap: 5 }}
            >
              <RubberEraserIcon size={15} />
              <span>Pędzel wycierający</span>
              {toolSettings.eraser.mode === 'brush' && <Check size={12} />}
            </button>
            <button
              className={`glass-btn ${toolSettings.eraser.mode === 'stroke' ? 'active' : ''}`}
              onClick={() => onUpdateToolSetting('eraser', { mode: 'stroke' })}
              style={{ padding: '5px 9px', fontSize: 11, gap: 5 }}
            >
              <Trash2 size={13} />
              <span>Całe linie</span>
              {toolSettings.eraser.mode === 'stroke' && <Check size={12} />}
            </button>

            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.15)' }} />

            {/* Eraser Width Slider & Preview Circle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="range"
                min="8"
                max="80"
                className="pretty-slider"
                value={toolSettings.eraser.size}
                onChange={(e) => onUpdateToolSetting('eraser', { size: Number(e.target.value) })}
                style={{ width: 75 }}
              />
              <div
                style={{
                  width: Math.min(22, Math.max(6, toolSettings.eraser.size / 3)),
                  height: Math.min(22, Math.max(6, toolSettings.eraser.size / 3)),
                  borderRadius: '50%',
                  border: '2px dashed #38bdf8',
                  background: 'rgba(56, 189, 248, 0.2)',
                }}
              />
              <span style={{ fontSize: 11, color: '#f8fafc', minWidth: 20 }}>
                {toolSettings.eraser.size}px
              </span>
            </div>
          </div>
        )}

        {/* 4. LASER SETTINGS POPOVER (Kolor + Długość pojawiania się + Lekki i gładki) */}
        {showSubMenu === 'laser' && currentTool === 'laser' && (
          <div
            className="glass-panel"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '8px 14px',
              borderRadius: 16,
              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: 11, color: toolSettings.laser.color, fontWeight: 700 }}>Laser:</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              {LASER_COLORS.map((lc) => (
                <button
                  key={lc.value}
                  onClick={() => onUpdateToolSetting('laser', { color: lc.value })}
                  style={{
                    padding: '3px 7px',
                    borderRadius: 7,
                    backgroundColor: 'rgba(15, 23, 42, 0.7)',
                    border: toolSettings.laser.color === lc.value ? `2px solid ${lc.value}` : '1px solid rgba(255,255,255,0.15)',
                    color: lc.value,
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <div style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: lc.value }} />
                  <span>{lc.name}</span>
                </button>
              ))}
            </div>

            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.15)' }} />

            {/* Długość pojawiania się lasera */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>Czas zanikania:</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {LASER_DURATIONS.map((dur) => (
                  <button
                    key={dur.value}
                    onClick={() => onUpdateToolSetting('laser', { duration: dur.value })}
                    className={`glass-btn ${toolSettings.laser.duration === dur.value ? 'active' : ''}`}
                    style={{ padding: '2px 7px', fontSize: 10, fontWeight: 600 }}
                  >
                    {dur.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 5. SHAPES SELECTION POPOVER */}
        {showSubMenu === 'shape' && currentTool === 'shape' && (
          <div
            className="glass-panel"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '10px 14px',
              borderRadius: 16,
              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
              Kształty podstawowe
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
              {SHAPES_LIST.map((s) => (
                <button
                  key={s.type}
                  className={`glass-btn ${currentShape === s.type ? 'active' : ''}`}
                  onClick={() => onShapeChange(s.type)}
                  title={s.label}
                  style={{ width: 34, height: 34 }}
                >
                  {s.icon}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 10, fontWeight: 700, color: '#38bdf8', letterSpacing: '0.04em', textTransform: 'uppercase', marginTop: 2 }}>
              Matematyczne
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
              {MATH_SHAPES_LIST.map((s) => (
                <button
                  key={s.type}
                  className={`glass-btn ${currentShape === s.type ? 'active' : ''}`}
                  onClick={() => onShapeChange(s.type)}
                  title={s.label}
                  style={{ width: 34, height: 34 }}
                >
                  {s.icon}
                </button>
              ))}
            </div>

            {currentShape === 'polygon' && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  borderTop: '1px solid rgba(255,255,255,0.1)',
                  paddingTop: 8,
                }}
              >
                <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 600 }}>
                  Boki wielokąta:
                </span>
                <button
                  className="glass-btn"
                  onClick={() =>
                    onUpdateToolSetting('shape', {
                      polygonSides: Math.max(3, (toolSettings.shape.polygonSides || 5) - 1),
                    })
                  }
                  title="Zmniejsz liczbę boków"
                  style={{ width: 24, height: 24, fontSize: 13, fontWeight: 700 }}
                >
                  -
                </button>
                <input
                  type="number"
                  min={3}
                  max={24}
                  value={toolSettings.shape.polygonSides || 5}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!Number.isNaN(val)) {
                      onUpdateToolSetting('shape', {
                        polygonSides: Math.max(3, Math.min(24, val)),
                      });
                    }
                  }}
                  style={{
                    width: 44,
                    height: 24,
                    background: 'rgba(0, 0, 0, 0.45)',
                    border: '1px solid #38bdf8',
                    borderRadius: 6,
                    color: '#ffffff',
                    textAlign: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    outline: 'none',
                  }}
                />
                <button
                  className="glass-btn"
                  onClick={() =>
                    onUpdateToolSetting('shape', {
                      polygonSides: Math.min(24, (toolSettings.shape.polygonSides || 5) + 1),
                    })
                  }
                  title="Zwiększ liczbę boków"
                  style={{ width: 24, height: 24, fontSize: 13, fontWeight: 700 }}
                >
                  +
                </button>
                <span style={{ fontSize: 11, color: '#cbd5e1', marginLeft: 4 }}>
                  ({getPolygonName(toolSettings.shape.polygonSides || 5)})
                </span>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 8 }}>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>Kolor:</span>
              <div style={{ display: 'flex', gap: 5 }}>
                {PEN_COLORS.slice(0, 6).map((c) => (
                  <button
                    key={c}
                    onClick={() => onUpdateToolSetting('shape', { color: c })}
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      backgroundColor: c,
                      border: toolSettings.shape.color === c ? '2px solid #38bdf8' : '1px solid rgba(255,255,255,0.2)',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
              <span style={{ fontSize: 11, color: '#94a3b8', marginLeft: 'auto' }}>Grubość:</span>
              <input
                type="range"
                min="1"
                max="24"
                className="pretty-slider"
                value={toolSettings.shape.size}
                onChange={(e) => onUpdateToolSetting('shape', { size: Number(e.target.value) })}
                style={{ width: 60 }}
              />
            </div>
          </div>
        )}

        {/* Text Settings Popover */}
        {showSubMenu === 'text' && currentTool === 'text' && (
          <div
            className="glass-panel"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 14px',
              borderRadius: 16,
              boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: 11, color: '#38bdf8', fontWeight: 700 }}>Tekst:</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              {PEN_COLORS.map((c) => (
                <button
                  key={c}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onUpdateToolSetting('text', { color: c })}
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    backgroundColor: c,
                    border: toolSettings.text.color === c ? '2px solid #38bdf8' : '2px solid rgba(255,255,255,0.2)',
                    cursor: 'pointer',
                    transform: toolSettings.text.color === c ? 'scale(1.18)' : 'scale(1)',
                    transition: 'all 0.15s ease',
                  }}
                  title={c}
                />
              ))}

              <label
                onMouseDown={(e) => e.preventDefault()}
                style={{
                  position: 'relative',
                  width: 20,
                  height: 20,
                  borderRadius: '50%',
                  background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)',
                  cursor: 'pointer',
                  border: '2px solid rgba(255,255,255,0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="Własny kolor tekstu"
              >
                <input
                  type="color"
                  value={toolSettings.text.color}
                  onChange={(e) => onUpdateToolSetting('text', { color: e.target.value })}
                  style={{ opacity: 0, position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'pointer' }}
                />
              </label>
            </div>

            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.15)' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, color: '#94a3b8' }}>Rozmiar:</span>
              <input
                type="range"
                min="14"
                max="72"
                className="pretty-slider"
                value={toolSettings.text.fontSize}
                onChange={(e) => onUpdateToolSetting('text', { fontSize: Number(e.target.value) })}
                style={{ width: 70 }}
              />
              <span style={{ fontSize: 11, color: '#f8fafc', fontWeight: 600, minWidth: 32 }}>
                {toolSettings.text.fontSize}px
              </span>
            </div>

            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.15)' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                className={`glass-btn ${toolSettings.text.bold ? 'active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onUpdateToolSetting('text', { bold: !toolSettings.text.bold })}
                title="Pogrubienie"
                style={{ width: 28, height: 28 }}
              >
                <Bold size={14} />
              </button>
              <button
                className={`glass-btn ${toolSettings.text.italic ? 'active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onUpdateToolSetting('text', { italic: !toolSettings.text.italic })}
                title="Kursywa"
                style={{ width: 28, height: 28 }}
              >
                <Italic size={14} />
              </button>
            </div>

            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.15)' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {(
                [
                  { id: 'sans', label: 'Sans' },
                  { id: 'serif', label: 'Serif' },
                  { id: 'mono', label: 'Mono' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  className={`glass-btn ${toolSettings.text.fontFamily === f.id ? 'active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onUpdateToolSetting('text', { fontFamily: f.id })}
                  title={`Czcionka ${f.label}`}
                  style={{
                    padding: '4px 8px',
                    fontSize: 11,
                    fontWeight: 600,
                    fontFamily:
                      f.id === 'serif'
                        ? 'Georgia, serif'
                        : f.id === 'mono'
                          ? 'Consolas, monospace'
                          : 'inherit',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}
          </div>
        )}

        {/* Primary Floating Toolbar */}
        <div
          className="glass-panel"
          style={{
            order: isLeftDock ? 0 : 1,
            display: 'flex',
            flexDirection: isLeftDock ? 'column' : 'row',
            alignItems: 'center',
            gap: 4,
            padding: isLeftDock ? '7px 5px' : '5px 7px',
            borderRadius: 20,
            overflowX: isLeftDock ? 'hidden' : 'auto',
            overflowY: isLeftDock ? 'auto' : 'hidden',
            maxWidth: isLeftDock ? undefined : '100%',
            maxHeight: isLeftDock ? 'calc(100dvh - 136px)' : undefined,
            flexShrink: 0,
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {/* Uchwyt do przeciągania paska narzędzi (dół <-> lewa strona) */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Przeciągnij pasek narzędzi"
            title={
              isLeftDock
                ? 'Przeciągnij pasek na dół ekranu (lub kliknij dwukrotnie)'
                : 'Przeciągnij pasek na lewą stronę (lub kliknij dwukrotnie)'
            }
            onPointerDown={handleDockPointerDown}
            onPointerMove={handleDockPointerMove}
            onPointerUp={handleDockPointerUpOrCancel}
            onPointerCancel={handleDockPointerUpOrCancel}
            onDoubleClick={handleDockDoubleClick}
            style={{
              width: isLeftDock ? 36 : 22,
              height: isLeftDock ? 22 : 36,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: dockDrag?.isDragging ? '#38bdf8' : '#94a3b8',
              background: dockDrag?.isDragging
                ? 'rgba(56, 189, 248, 0.16)'
                : 'rgba(255, 255, 255, 0.04)',
              cursor: dockDrag?.isDragging ? 'grabbing' : 'grab',
              touchAction: 'none',
              userSelect: 'none',
              flexShrink: 0,
              transition: 'background 0.15s ease, color 0.15s ease',
            }}
          >
            <ToolbarGripIcon horizontal={isLeftDock} />
          </div>

          <button
            className={`glass-btn ${currentTool === 'select' ? 'active' : ''}`}
            onClick={() => handleToolClick('select')}
            title="Zaznaczanie, skalowanie i obracanie"
            style={{ width: 38, height: 38, flexShrink: 0 }}
          >
            <MousePointer size={18} />
          </button>

          <button
            className={`glass-btn ${currentTool === 'hand' ? 'active' : ''}`}
            onClick={() => handleToolClick('hand')}
            title="Rączka (przesuwanie tablicy)"
            style={{ width: 38, height: 38, flexShrink: 0 }}
          >
            <Hand size={18} />
          </button>

          <div
            style={
              isLeftDock
                ? { width: 22, height: 1, background: 'rgba(255,255,255,0.15)', flexShrink: 0 }
                : { width: 1, height: 22, background: 'rgba(255,255,255,0.15)', flexShrink: 0 }
            }
          />

          <button
            className={`glass-btn ${currentTool === 'pen' ? 'active' : ''}`}
            onClick={() => handleToolClick('pen')}
            title="Długopis"
            style={{ width: 38, height: 38, position: 'relative', flexShrink: 0 }}
          >
            <Pen size={18} />
            <div
              style={{
                position: 'absolute',
                bottom: 3,
                right: 3,
                width: 6,
                height: 6,
                borderRadius: '50%',
                backgroundColor: toolSettings.pen.color,
                border: '1px solid rgba(255,255,255,0.6)',
              }}
            />
          </button>

          <button
            className={`glass-btn ${currentTool === 'highlighter' ? 'active' : ''}`}
            onClick={() => handleToolClick('highlighter')}
            title="Zakreślacz (okrągły)"
            style={{ width: 38, height: 38, position: 'relative', flexShrink: 0 }}
          >
            <Highlighter size={18} />
            <div
              style={{
                position: 'absolute',
                bottom: 3,
                right: 3,
                width: 6,
                height: 6,
                borderRadius: '50%',
                backgroundColor: toolSettings.highlighter.color,
                border: '1px solid rgba(255,255,255,0.6)',
              }}
            />
          </button>

          <button
            className={`glass-btn ${currentTool === 'eraser' ? 'active' : ''}`}
            onClick={() => handleToolClick('eraser')}
            title="Gumka"
            style={{ width: 38, height: 38, position: 'relative', flexShrink: 0 }}
          >
            <RubberEraserIcon size={19} />
            <span
              style={{
                position: 'absolute',
                bottom: 2,
                right: 2,
                fontSize: 8,
                fontWeight: 800,
                color: '#38bdf8',
              }}
            >
              {toolSettings.eraser.mode === 'brush' ? 'px' : 'obj'}
            </span>
          </button>

          <button
            className={`glass-btn ${currentTool === 'laser' ? 'active laser-active-glow' : ''}`}
            onClick={() => handleToolClick('laser')}
            title="Płynny wskaźnik laserowy"
            style={{
              width: 38,
              height: 38,
              color: toolSettings.laser.color,
              flexShrink: 0,
            }}
          >
            <Sparkles size={18} />
          </button>

          <button
            className={`glass-btn ${currentTool === 'shape' ? 'active' : ''}`}
            onClick={() => handleToolClick('shape')}
            title="Kształty i symbole matematyczne"
            style={{ width: 38, height: 38, flexShrink: 0 }}
          >
            {renderShapeIcon(currentShape, 18)}
          </button>

          <button
            className={`glass-btn ${currentTool === 'text' ? 'active' : ''}`}
            onClick={() => handleToolClick('text')}
            title="Tekst (pisanie na klawiaturze)"
            style={{ width: 38, height: 38, position: 'relative', flexShrink: 0 }}
          >
            <Type size={18} />
            <div
              style={{
                position: 'absolute',
                bottom: 3,
                right: 3,
                width: 6,
                height: 6,
                borderRadius: '50%',
                backgroundColor: toolSettings.text.color,
                border: '1px solid rgba(255,255,255,0.6)',
              }}
            />
          </button>

          <div
            style={
              isLeftDock
                ? { width: 22, height: 1, background: 'rgba(255,255,255,0.15)', flexShrink: 0 }
                : { width: 1, height: 22, background: 'rgba(255,255,255,0.15)', flexShrink: 0 }
            }
          />

          <button
            className={`glass-btn ${autoShapeEnabled ? 'active' : ''}`}
            onClick={onToggleAutoShape}
            title={
              autoShapeEnabled
                ? 'Automatyczne kształty: WŁĄCZONE (przytrzymaj koniec kreski)'
                : 'Automatyczne kształty: WYŁĄCZONE'
            }
            style={{
              width: 38,
              height: 38,
              color: autoShapeEnabled ? '#38bdf8' : '#94a3b8',
              flexShrink: 0,
            }}
          >
            <Wand2 size={18} />
          </button>

          {onToggleCalculator && (
            <button
              className={`glass-btn ${isCalculatorOpen ? 'active' : ''}`}
              onClick={onToggleCalculator}
              title="Kalkulator (Prosty i Naukowy)"
              style={{
                width: 38,
                height: 38,
                color: isCalculatorOpen ? '#38bdf8' : undefined,
                flexShrink: 0,
              }}
            >
              <Calculator size={18} />
            </button>
          )}

          {/* Wstawianie zdjęcia — zaraz obok kalkulatora po prawo (rozdzielony label i input dla kompatybilności z mobile) */}
          <label
            htmlFor="whiteboard-image-file-input"
            className="glass-btn"
            title="Wstaw zdjęcie z galerii lub aparatu"
            style={{
              width: 38,
              height: 38,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ImageIcon size={18} />
          </label>
          <input
            id="whiteboard-image-file-input"
            ref={fileInputRef}
            type="file"
            accept="image/*"
            tabIndex={-1}
            aria-hidden="true"
            style={{
              position: 'fixed',
              top: -9999,
              left: -9999,
              width: 1,
              height: 1,
              opacity: 0,
              pointerEvents: 'none',
            }}
            onChange={handleFileChange}
          />

          <div
            style={
              isLeftDock
                ? { width: 22, height: 1, background: 'rgba(255,255,255,0.15)', flexShrink: 0 }
                : { width: 1, height: 22, background: 'rgba(255,255,255,0.15)', flexShrink: 0 }
            }
          />

          <button
            className="glass-btn"
            onClick={onUndo}
            disabled={!canUndo}
            title="Cofnij"
            style={{ width: 36, height: 36, opacity: canUndo ? 1 : 0.35, flexShrink: 0 }}
          >
            <Undo2 size={17} />
          </button>

          <button
            className="glass-btn"
            onClick={onRedo}
            disabled={!canRedo}
            title="Ponów"
            style={{ width: 36, height: 36, opacity: canRedo ? 1 : 0.35, flexShrink: 0 }}
          >
            <Redo2 size={17} />
          </button>
        </div>
      </div>

      {/* Floating Bottom-Right: Zoom Controls */}
      <div
        className="glass-panel"
        style={{
          position: 'absolute',
          bottom: 'max(12px, env(safe-area-inset-bottom))',
          right: 'max(8px, env(safe-area-inset-right))',
          display: 'flex',
          alignItems: 'center',
          gap: 3,
          padding: '3px 6px',
          borderRadius: 12,
          zIndex: 35,
        }}
      >
        <button
          className="glass-btn"
          onClick={onZoomOut}
          title="Oddal (lub scrolluj w dół)"
          style={{ width: 28, height: 28 }}
        >
          <ZoomOut size={15} />
        </button>

        <button
          className="glass-btn"
          onClick={onResetZoom}
          title="Przywróć 100%"
          style={{
            padding: '2px 6px',
            fontSize: 11,
            fontWeight: 600,
            color: '#e2e8f0',
          }}
        >
          {Math.round(scale * 100)}%
        </button>

        <button
          className="glass-btn"
          onClick={onZoomIn}
          title="Przybliż (lub scrolluj w górę)"
          style={{ width: 28, height: 28 }}
        >
          <ZoomIn size={15} />
        </button>

        <button
          className="glass-btn"
          onClick={onRecenterBoard || onResetZoom}
          title="Środek tablicy (Wyśrodkuj na rysunkach lub środku)"
          style={{ width: 28, height: 28, color: '#38bdf8' }}
        >
          <Crosshair size={15} />
        </button>
      </div>
    </>
  );
};
