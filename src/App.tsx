import React, { useRef, useState, useEffect, useCallback } from 'react';
import type {
  Tool,
  ShapeType,
  CanvasElement,
  StrokeElement,
  ShapeElement,
  ImageElement,
  TextElement,
  TextFontFamily,
  ViewportTransform,
  Point,
  BoardSettings,
  LaserPoint,
  RemoteCursor,
  ToolSettings,
  BoardPlotPayload,
} from './types';
import {
  screenToWorld,
  worldToScreen,
  drawGrid,
  drawStroke,
  drawShape,
  drawImageElement,
  drawTextElement,
  measureTextDimensions,
  resolveTextFontStack,
  drawLaserTrails,
  drawSelectionBox,
  drawMarqueeBox,
  drawRemoteCursor,
  isPointInsideElement,
  isElementInsideBox,
  getCombinedBBox,
  getHandleAtPoint,
  getShapeVertices,
  clearPixelCache,
  drawSnappedShapeEditHandles,
  getSnappedShapeVertexAtPoint,
} from './utils/canvasRenderer';
import type { ResizeHandle } from './utils/canvasRenderer';
import { detectShape } from './utils/shapeDetection';
import {
  createRegularPolygonPoints,
  eraseStrokeWithSegment,
  eraseShapeWithSegment,
  eraseImageWithSegment,
  splitErasedImageIntoComponents,
  shapeToPolylines,
} from './utils/eraserSplitter';
import { BoardNetworkManager, generateRoomCode } from './utils/webrtc';
import { loadSoloBoard, saveSoloBoard } from './utils/soloStorage';
import { Toolbar } from './components/Toolbar';
import { ShareModal } from './components/ShareModal';
import { SettingsModal } from './components/SettingsModal';
import { PasswordPromptModal } from './components/PasswordPromptModal';
import { OffscreenIndicators } from './components/OffscreenIndicators';
import { AboutModal } from './components/AboutModal';
import { CalculatorWindow } from './components/CalculatorWindow';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const mobileUA = /Android|iPad|iPhone|iPod|Mobile|Tablet/i.test(navigator.userAgent);
  const touchOnly = 'ontouchstart' in window && navigator.maxTouchPoints > 1 && !window.matchMedia('(pointer: fine)').matches;
  return coarsePointer || mobileUA || touchOnly;
}

const USER_NICK_STORAGE_KEY = 'whitevoid_user_nick';
const HOSTED_ROOMS_STORAGE_KEY = 'whitevoid_hosted_rooms';

function loadSavedNick(): string {
  try {
    return (localStorage.getItem(USER_NICK_STORAGE_KEY) || '').trim().slice(0, 24);
  } catch {
    return '';
  }
}

function getHostedRooms(): string[] {
  try {
    const raw = localStorage.getItem(HOSTED_ROOMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function isRoomHostedByMe(code: string): boolean {
  const clean = (code || '').toUpperCase().trim();
  if (!clean) return false;
  return getHostedRooms().includes(clean);
}

function markRoomAsHosted(code: string): void {
  const clean = (code || '').toUpperCase().trim();
  if (!clean) return;
  try {
    const prev = getHostedRooms().filter((c) => c !== clean);
    const next = [clean, ...prev].slice(0, 30);
    localStorage.setItem(HOSTED_ROOMS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

function expandSelectionWithGroups(ids: string[], allElements: CanvasElement[]): string[] {
  if (ids.length === 0) return [];
  const idSet = new Set(ids);
  const groupIds = new Set<string>();
  for (const el of allElements) {
    if (idSet.has(el.id) && el.groupId) {
      groupIds.add(el.groupId);
    }
  }
  if (groupIds.size === 0) return ids;
  const result: string[] = [];
  const seen = new Set<string>();
  for (const el of allElements) {
    if (idSet.has(el.id) || (el.groupId && groupIds.has(el.groupId))) {
      if (!seen.has(el.id)) {
        seen.add(el.id);
        result.push(el.id);
      }
    }
  }
  return result;
}

function rotateElementAroundCenter(
  el: CanvasElement,
  cx: number,
  cy: number,
  deltaDeg: number
): CanvasElement {
  const rad = (deltaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rotPt = (p: Point): Point => ({
    x: cx + (p.x - cx) * cos - (p.y - cy) * sin,
    y: cy + (p.x - cx) * sin + (p.y - cy) * cos,
  });

  if (el.type === 'stroke') {
    return {
      ...el,
      points: el.points.map(rotPt),
    };
  }

  const elCx = el.x + el.width / 2;
  const elCy = el.y + el.height / 2;
  const newCenter = rotPt({ x: elCx, y: elCy });
  const dx = newCenter.x - elCx;
  const dy = newCenter.y - elCy;
  const nextRot = (((el.rotation || 0) + deltaDeg) % 360 + 360) % 360;

  if (el.type === 'shape') {
    return {
      ...el,
      x: el.x + dx,
      y: el.y + dy,
      rotation: nextRot,
      ...(el.points ? { points: el.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) } : {}),
    };
  }

  return {
    ...el,
    x: el.x + dx,
    y: el.y + dy,
    rotation: nextRot,
  };
}

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isTouchDevice] = useState<boolean>(() => detectTouchDevice());
  const [userNick, setUserNick] = useState<string>(() => loadSavedNick());
  const userNickRef = useRef<string>(userNick);
  userNickRef.current = userNick;

  const handleSaveUserNick = useCallback((rawNick: string) => {
    const cleaned = rawNick.trim().slice(0, 24);
    try {
      if (cleaned) {
        localStorage.setItem(USER_NICK_STORAGE_KEY, cleaned);
      } else {
        localStorage.removeItem(USER_NICK_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
    userNickRef.current = cleaned;
    setUserNick(cleaned);
    networkManagerRef.current?.setUserName(cleaned || 'Użytkownik');
  }, []);

  // Lobby active state (true only if URL has #room=... or user joined/created a lobby)
  const [isInLobby, setIsInLobby] = useState<boolean>(() => {
    const hash = window.location.hash.replace('#room=', '').trim();
    return hash.length >= 3;
  });

  // Initialize room code
  const [boardSettings, setBoardSettings] = useState<BoardSettings>(() => {
    const hash = window.location.hash.replace('#room=', '').toUpperCase().trim();
    const code = hash && hash.length >= 3 ? hash : generateRoomCode();
    return {
      id: code,
      roomCode: code,
      title: 'Moja Tablica',
      isPasswordProtected: false,
      backgroundColor: '#ffffff', // Podstawowy tryb: biały
      gridType: 'lines',           // Podstawowy tryb: w kratkę
      gridSize: 32,
      palmRejection: detectTouchDevice(),
    };
  });

  // Individual tool settings (per-tool state)
  const [toolSettings, setToolSettings] = useState<ToolSettings>({
    pen: { color: '#0f172a', size: 3 },
    highlighter: { color: '#facc15', size: 24 },
    shape: { color: '#2563eb', size: 3, polygonSides: 5 },
    laser: { color: '#f43f5e', size: 8, duration: 2400 },
    eraser: { mode: 'brush', size: 28 },
    text: { color: '#0f172a', fontSize: 24, fontFamily: 'sans', bold: false, italic: false },
  });

  // Canvas elements state
  const [elements, setElements] = useState<CanvasElement[]>([]);
  const [undoRevision, setUndoRevision] = useState<number>(0);

  // Viewport transform
  const [transform, setTransform] = useState<ViewportTransform>({
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    scale: 1,
  });

  // Active tools
  const [currentTool, setCurrentTool] = useState<Tool>('pen');
  const currentToolRef = useRef<Tool>(currentTool);
  currentToolRef.current = currentTool;
  const soloHydratedRef = useRef<boolean>(false);
  const [currentShape, setCurrentShape] = useState<ShapeType>('rectangle');
  const [autoShapeEnabled, setAutoShapeEnabled] = useState<boolean>(true);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState<boolean>(false);

  // Inline keyboard text editor state
  const [editingText, setEditingText] = useState<{
    id: string | null;
    x: number;
    y: number;
    value: string;
    color: string;
    fontSize: number;
    fontFamily: TextFontFamily;
    bold: boolean;
    italic: boolean;
    rotation?: number;
  } | null>(null);
  const editingTextRef = useRef(editingText);
  editingTextRef.current = editingText;
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editingText) {
      const id = window.requestAnimationFrame(() => {
        textAreaRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [editingText?.id, editingText?.x, editingText?.y]);

  // Multi-element selection state
  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
  const [isMarqueeSelecting, setIsMarqueeSelecting] = useState(false);
  const [marqueeBox, setMarqueeBox] = useState<{ start: Point; current: Point } | null>(null);

  // Active drawing & dragging states (refs for synchronous zero-drop fast stylus strokes)
  const isDrawingRef = useRef<boolean>(false);
  const currentStrokeRef = useRef<Point[]>([]);
  const activeDrawingPointerIdRef = useRef<number | null>(null);
  const activeDrawingPointerTypeRef = useRef<string | null>(null);
  const activeDrawingToolRef = useRef<Tool | null>(null);
  const lastPenActivityTimeRef = useRef<number>(0);
  const [snappedShape, setSnappedShape] = useState<ShapeElement | null>(null);
  const [dragStart, setDragStart] = useState<Point | null>(null);
  // Stroke initial snapshots for drag (keyed by id -> full points[])
  const [strokeInitialPoints, setStrokeInitialPoints] = useState<Map<string, Point[]>>(new Map());
  const [elementInitialPositions, setElementInitialPositions] = useState<Map<string, Point>>(new Map());
  const [activeResizeHandle, setActiveResizeHandle] = useState<ResizeHandle | null>(null);
  const [initialBBox, setInitialBBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [activeRotationAngle, setActiveRotationAngle] = useState<number | null>(null);

  // Toast/notification state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToastRef = useRef<(msg: string) => void>(() => {});

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2000);
  }, []);

  // Keep ref always up-to-date so networking callbacks can call it without stale closure
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  // Tablet Auto-shape hold detection with jitter deadband
  const holdTimerRef = useRef<number | null>(null);
  const lastAnchorRef = useRef<Point | null>(null);

  // Multi-touch gestures & Two-finger double-tap to undo (ONLY stores touch pointers, never pen/mouse)
  const activeTouchPointers = useRef<Map<number, { pt: Point; time: number }>>(new Map());
  const touchPanStartRef = useRef<Point | null>(null);
  const touchPanPointerIdRef = useRef<number | null>(null);
  const initialPinchDist = useRef<number | null>(null);
  const initialScale = useRef<number>(1);
  const isSpacePressed = useRef<boolean>(false);
  const isRightClickPanning = useRef<boolean>(false);
  const autoReturnToPenFromSelectRef = useRef<boolean>(false);
  const twoFingerDownTime = useRef<number>(0);
  const twoFingerStartPos = useRef<{ p1: Point; p2: Point } | null>(null);
  const twoFingerMoved = useRef<boolean>(false);
  const lastTwoFingerTapTime = useRef<number>(0);

  // Laser trails & Batching (Zapobiega zatykaniu brokera MQTT)
  const laserTrailsRef = useRef<LaserPoint[]>([]);
  const lastLaserBroadcastRef = useRef<number>(0);
  const pendingLaserBatchRef = useRef<LaserPoint[]>([]);
  const laserBatchTimerRef = useRef<number | null>(null);

  // User-scoped collaborative Undo & Redo działające na WSZYSTKIE akcje (rysowanie, kształty, gumka, ruch, rozmiar, obrót, usuwanie, warstwy, czyszczenie)
  type HistoryAction =
    | { type: 'add'; elements: CanvasElement[] }
    | { type: 'delete'; elements: CanvasElement[] }
    | { type: 'modify'; before: CanvasElement[]; after: CanvasElement[] }
    | { type: 'replace'; removed: CanvasElement[]; added: CanvasElement[] }
    | { type: 'clear'; previousElements: CanvasElement[] };

  const undoStackRef = useRef<HistoryAction[]>([]);
  const redoStackRef = useRef<HistoryAction[]>([]);
  const draggedInitialElementsRef = useRef<CanvasElement[]>([]);
  const resizedInitialElementsRef = useRef<CanvasElement[]>([]);
  const deletedInGestureRef = useRef<CanvasElement[]>([]);

  // Refy dla płynnej gumki dzielącej obiekty na niezależne części
  const lastEraserPointRef = useRef<Point | null>(null);
  const eraserBeforeElementsRef = useRef<CanvasElement[] | null>(null);
  const erasedImageIdsRef = useRef<Set<string>>(new Set());
  const eraserImageBackupsRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const strokeEraseActionRef = useRef<{ type: 'delete'; elements: CanvasElement[] } | null>(null);

  // Interaktywna modyfikacja dopasowanego kształtu podczas trzymania rysowania (styl Starnote)
  const snappedShapeRef = useRef<ShapeElement | null>(null);
  const isAdjustingSnappedShapeRef = useRef<boolean>(false);
  const activeSnappedVertexIndexRef = useRef<number | null>(null);
  const snappedInitialShapeRef = useRef<ShapeElement | null>(null);
  const snapStartPointerRef = useRef<Point | null>(null);

  // Remote collaboration & Lobby
  const [remoteCursors, setRemoteCursors] = useState<Map<string, RemoteCursor>>(new Map());
  const [connectedCount, setConnectedCount] = useState<number>(1);
  const [connectionStatus, setConnectionStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'host'>('disconnected');
  const networkManagerRef = useRef<BoardNetworkManager | null>(null);

  // Modals
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [passwordErrorMessage, setPasswordErrorMessage] = useState<string>('');
  const [isCheckingPassword, setIsCheckingPassword] = useState<boolean>(false);
  const [isJoiningLobby, setIsJoiningLobby] = useState<boolean>(false);
  const [joinErrorMessage, setJoinErrorMessage] = useState<string>('');
  const isShareModalOpenRef = useRef<boolean>(isShareModalOpen);
  isShareModalOpenRef.current = isShareModalOpen;
  const pendingJoinCodeRef = useRef<string | null>(null);

  // Image cache
  const imageCacheRef = useRef<Map<string, HTMLImageElement | HTMLCanvasElement>>(new Map());

  // Always keep ref up-to-date with boardSettings; elementsRef is updated synchronously by mutators to prevent render rollback races
  const elementsRef = useRef<CanvasElement[]>(elements);
  const boardSettingsRef = useRef<BoardSettings>(boardSettings);
  boardSettingsRef.current = boardSettings;

  // Dodanie akcji na stos Undo
  const pushUndoAction = useCallback((action: HistoryAction) => {
    undoStackRef.current.push(action);
    redoStackRef.current = []; // Nowa akcja czyści stos Redo
    setUndoRevision((r) => r + 1);
  }, []);

  // Rejestracja elementu stworzonego przez bieżącego użytkownika
  const registerMyCreatedElement = useCallback((element: CanvasElement) => {
    pushUndoAction({ type: 'add', elements: [element] });
  }, [pushUndoAction]);

  // History push helper (synchronous ref update prevents missing consecutive strokes)
  const pushToHistory = useCallback((newElements: CanvasElement[]) => {
    elementsRef.current = newElements;
    setElements(newElements);
    setUndoRevision((r) => r + 1);
  }, []);

  // Synchronous append without clobbering concurrent strokes
  const appendElement = useCallback((el: CanvasElement) => {
    if (!elementsRef.current.some((item) => item.id === el.id)) {
      elementsRef.current = [...elementsRef.current, el];
    }
    setElements((prev) => {
      if (prev.some((item) => item.id === el.id)) return prev;
      return [...prev, el];
    });
    setUndoRevision((r) => r + 1);
  }, []);

  // Synchronous commit of the active stroke (used on pointerup, lostpointercapture, or fast overlapping pointerdown)
  const commitActiveStroke = useCallback(
    (finalWorldPos?: Point) => {
      if (!isDrawingRef.current) return;

      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      lastAnchorRef.current = null;

      const strokePoints = [...currentStrokeRef.current];
      const drawTool = activeDrawingToolRef.current || currentTool;
      if (finalWorldPos && strokePoints.length > 0) {
        const lastPt = strokePoints[strokePoints.length - 1];
        if (Math.hypot(finalWorldPos.x - lastPt.x, finalWorldPos.y - lastPt.y) >= 0.4) {
          strokePoints.push({
            x: Math.round(finalWorldPos.x * 10) / 10,
            y: Math.round(finalWorldPos.y * 10) / 10,
          });
        }
      }

      isDrawingRef.current = false;
      currentStrokeRef.current = [];
      activeDrawingPointerIdRef.current = null;
      activeDrawingPointerTypeRef.current = null;
      activeDrawingToolRef.current = null;

      if (snappedShapeRef.current) {
        isAdjustingSnappedShapeRef.current = false;
        activeSnappedVertexIndexRef.current = null;
        return;
      }

      isAdjustingSnappedShapeRef.current = false;
      activeSnappedVertexIndexRef.current = null;
      snappedInitialShapeRef.current = null;
      snapStartPointerRef.current = null;

      if (drawTool === 'shape' && strokePoints.length >= 2) {
        const myId = networkManagerRef.current?.getUserId() || 'me';
        const p0 = strokePoints[0];
        const pn = strokePoints[strokePoints.length - 1];
        const newShape = buildShapeFromBounds(
          currentShape,
          p0,
          pn,
          toolSettings.shape.color,
          toolSettings.shape.size,
          toolSettings.shape.polygonSides,
          'shape_' + Math.random().toString(36).substring(2, 9),
          Date.now(),
          myId
        );
        registerMyCreatedElement(newShape);
        appendElement(newShape);
        networkManagerRef.current?.broadcast({ type: 'element_add', element: newShape });
        return;
      }

      if ((drawTool === 'pen' || drawTool === 'highlighter') && strokePoints.length > 0) {
        const myId = networkManagerRef.current?.getUserId() || 'me';
        const activeColor = drawTool === 'pen' ? toolSettings.pen.color : toolSettings.highlighter.color;
        const activeSize = drawTool === 'pen' ? toolSettings.pen.size : toolSettings.highlighter.size;
        const newStroke: StrokeElement = {
          id: 'stroke_' + Math.random().toString(36).substring(2, 9),
          type: 'stroke',
          tool: drawTool,
          points: strokePoints,
          color: activeColor,
          size: activeSize,
          opacity: drawTool === 'highlighter' ? 0.40 : 1,
          timestamp: Date.now(),
          userId: myId,
        };
        registerMyCreatedElement(newStroke);
        appendElement(newStroke);
        networkManagerRef.current?.broadcast({ type: 'element_add', element: newStroke });
      }
    },
    [currentTool, currentShape, toolSettings, registerMyCreatedElement, appendElement]
  );

  // Zatwierdzenie aktualnie edytowanego tekstu na tablicę
  const commitEditingText = useCallback(() => {
    const current = editingTextRef.current;
    if (!current) return;
    const trimmed = current.value.trimEnd();
    const hasContent = current.value.trim().length > 0;

    if (current.id) {
      const existing = elementsRef.current.find((el) => el.id === current.id);
      if (existing && existing.type === 'text') {
        if (!hasContent) {
          pushUndoAction({ type: 'delete', elements: [existing] });
          const next = elementsRef.current.filter((el) => el.id !== current.id);
          pushToHistory(next);
          networkManagerRef.current?.broadcast({ type: 'element_delete', id: current.id });
        } else {
          const dims = measureTextDimensions(
            trimmed,
            current.fontSize,
            current.fontFamily,
            current.bold,
            current.italic
          );
          const beforeSnap: TextElement = JSON.parse(JSON.stringify(existing));
          const updated: TextElement = {
            ...existing,
            text: trimmed,
            color: current.color,
            fontSize: current.fontSize,
            fontFamily: current.fontFamily,
            bold: current.bold,
            italic: current.italic,
            width: dims.width,
            height: dims.height,
            timestamp: Date.now(),
          };
          pushUndoAction({ type: 'modify', before: [beforeSnap], after: [updated] });
          const next = elementsRef.current.map((el) => (el.id === current.id ? updated : el));
          pushToHistory(next);
          networkManagerRef.current?.broadcast({ type: 'element_update', element: updated });
        }
      }
    } else if (hasContent) {
      const dims = measureTextDimensions(
        trimmed,
        current.fontSize,
        current.fontFamily,
        current.bold,
        current.italic
      );
      const newTextEl: TextElement = {
        id: 'text_' + Math.random().toString(36).substring(2, 9),
        type: 'text',
        x: current.x,
        y: current.y,
        width: dims.width,
        height: dims.height,
        text: trimmed,
        color: current.color,
        fontSize: current.fontSize,
        fontFamily: current.fontFamily,
        bold: current.bold,
        italic: current.italic,
        rotation: 0,
        timestamp: Date.now(),
        userId: networkManagerRef.current?.getUserId() || 'me',
      };
      pushUndoAction({ type: 'add', elements: [newTextEl] });
      const next = [...elementsRef.current, newTextEl];
      pushToHistory(next);
      networkManagerRef.current?.broadcast({ type: 'element_add', element: newTextEl });
    }

    editingTextRef.current = null;
    setEditingText(null);
  }, [pushUndoAction, pushToHistory]);

  const updateSnappedShape = useCallback(
    (nextOrUpdater: ShapeElement | null | ((prev: ShapeElement | null) => ShapeElement | null)) => {
      const next =
        typeof nextOrUpdater === 'function'
          ? nextOrUpdater(snappedShapeRef.current)
          : nextOrUpdater;
      snappedShapeRef.current = next;
      setSnappedShape(next);
    },
    []
  );

  // Finalizacja i zatwierdzenie dopasowanego kształtu do tablicy (styl Starnote)
  const finalizeCurrentSnappedShape = useCallback(() => {
    const active = snappedShapeRef.current;
    if (!active) return;
    const myId = networkManagerRef.current?.getUserId() || 'me';
    const shapeWithUser: ShapeElement = { ...active, userId: myId };
    registerMyCreatedElement(shapeWithUser);
    pushToHistory([...elementsRef.current.filter((e) => e.id !== shapeWithUser.id), shapeWithUser]);
    networkManagerRef.current?.broadcast({ type: 'element_add', element: shapeWithUser });
    updateSnappedShape(null);
    isDrawingRef.current = false;
    currentStrokeRef.current = [];
    activeDrawingPointerIdRef.current = null;
    activeDrawingPointerTypeRef.current = null;
    activeDrawingToolRef.current = null;
    isAdjustingSnappedShapeRef.current = false;
    activeSnappedVertexIndexRef.current = null;
    snappedInitialShapeRef.current = null;
    snapStartPointerRef.current = null;
  }, [registerMyCreatedElement, pushToHistory, updateSnappedShape]);

  // Wszechstronne Collaborative Undo: cofa rysowanie, przesuwanie, zmianę rozmiaru, usuwanie, obrót itp.
  const handleUndo = useCallback(() => {
    if (snappedShapeRef.current) {
      updateSnappedShape(null);
      isDrawingRef.current = false;
      currentStrokeRef.current = [];
      activeDrawingPointerIdRef.current = null;
      activeDrawingPointerTypeRef.current = null;
      activeDrawingToolRef.current = null;
      isAdjustingSnappedShapeRef.current = false;
      activeSnappedVertexIndexRef.current = null;
      snappedInitialShapeRef.current = null;
      snapStartPointerRef.current = null;
      showToastRef.current('↩️ Anulowano tworzenie kształtu');
      return;
    }

    if (undoStackRef.current.length === 0) {
      if (elementsRef.current.length > 0) {
        const last = elementsRef.current[elementsRef.current.length - 1];
        const updated = elementsRef.current.filter((e) => e.id !== last.id);
        elementsRef.current = updated;
        setElements(updated);
        networkManagerRef.current?.broadcast({ type: 'element_delete', id: last.id });
        redoStackRef.current.push({ type: 'add', elements: [last] });
        setUndoRevision((r) => r + 1);
        showToastRef.current('↩️ Cofnięto narysowanie');
      }
      return;
    }

    const action = undoStackRef.current.pop()!;
    redoStackRef.current.push(action);

    switch (action.type) {
      case 'add': {
        const targetIds = new Set(action.elements.map((e) => e.id));
        const updated = elementsRef.current.filter((e) => !targetIds.has(e.id));
        elementsRef.current = updated;
        setElements(updated);
        for (const el of action.elements) {
          networkManagerRef.current?.broadcast({ type: 'element_delete', id: el.id });
        }
        const hasEraser = action.elements.some((e) => e.type === 'stroke' && e.tool === 'eraser');
        showToastRef.current(hasEraser ? '↩️ Cofnięto zmazanie' : '↩️ Cofnięto narysowanie');
        break;
      }
      case 'delete': {
        const restoredIds = new Set(action.elements.map((e) => e.id));
        const updated = [...elementsRef.current.filter((e) => !restoredIds.has(e.id)), ...action.elements];
        elementsRef.current = updated;
        setElements(updated);
        for (const el of action.elements) {
          networkManagerRef.current?.broadcast({ type: 'element_add', element: el });
        }
        showToastRef.current('↩️ Przywrócono zmazane / usunięte elementy');
        break;
      }
      case 'modify': {
        const beforeMap = new Map(action.before.map((e) => [e.id, e]));
        const updated = elementsRef.current.map((e) => beforeMap.get(e.id) || e);
        elementsRef.current = updated;
        setElements(updated);
        for (const el of action.before) {
          networkManagerRef.current?.broadcast({ type: 'element_update', element: el });
        }
        showToastRef.current('↩️ Cofnięto modyfikację');
        break;
      }
      case 'replace': {
        const addedIds = new Set(action.added.map((e) => e.id));
        const removedIds = new Set(action.removed.map((e) => e.id));
        const updated = [
          ...elementsRef.current.filter((e) => !addedIds.has(e.id) && !removedIds.has(e.id)),
          ...action.removed,
        ];
        elementsRef.current = updated;
        setElements(updated);
        for (const el of action.removed) {
          if (el.type === 'image') {
            const backup = eraserImageBackupsRef.current.get(el.id);
            if (backup) {
              imageCacheRef.current.set(el.id, backup);
            }
          }
          networkManagerRef.current?.broadcast({ type: 'element_add', element: el });
        }
        for (const el of action.added) {
          networkManagerRef.current?.broadcast({ type: 'element_delete', id: el.id });
        }
        showToastRef.current('↩️ Przywrócono zmazane elementy');
        break;
      }
      case 'clear': {
        elementsRef.current = action.previousElements;
        setElements(action.previousElements);
        networkManagerRef.current?.broadcast({
          type: 'board_sync',
          elements: action.previousElements,
          settings: boardSettingsRef.current,
        });
        showToastRef.current('↩️ Cofnięto wyczyszczenie tablicy');
        break;
      }
    }

    setUndoRevision((r) => r + 1);
  }, [updateSnappedShape]);

  // Wszechstronne Collaborative Redo
  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;

    const action = redoStackRef.current.pop()!;
    undoStackRef.current.push(action);

    switch (action.type) {
      case 'add': {
        const addedIds = new Set(action.elements.map((e) => e.id));
        const updated = [...elementsRef.current.filter((e) => !addedIds.has(e.id)), ...action.elements];
        elementsRef.current = updated;
        setElements(updated);
        for (const el of action.elements) {
          networkManagerRef.current?.broadcast({ type: 'element_add', element: el });
        }
        const hasEraser = action.elements.some((e) => e.type === 'stroke' && e.tool === 'eraser');
        showToastRef.current(hasEraser ? '↪️ Ponowiono zmazanie' : '↪️ Ponowiono narysowanie');
        break;
      }
      case 'delete': {
        const toDeleteIds = new Set(action.elements.map((e) => e.id));
        const updated = elementsRef.current.filter((e) => !toDeleteIds.has(e.id));
        elementsRef.current = updated;
        setElements(updated);
        for (const el of action.elements) {
          networkManagerRef.current?.broadcast({ type: 'element_delete', id: el.id });
        }
        showToastRef.current('↪️ Ponowiono usunięcie');
        break;
      }
      case 'modify': {
        const afterMap = new Map(action.after.map((e) => [e.id, e]));
        const updated = elementsRef.current.map((e) => afterMap.get(e.id) || e);
        elementsRef.current = updated;
        setElements(updated);
        for (const el of action.after) {
          networkManagerRef.current?.broadcast({ type: 'element_update', element: el });
        }
        showToastRef.current('↪️ Ponowiono modyfikację');
        break;
      }
      case 'replace': {
        const removedIds = new Set(action.removed.map((e) => e.id));
        const addedIds = new Set(action.added.map((e) => e.id));
        const updated = [
          ...elementsRef.current.filter((e) => !removedIds.has(e.id) && !addedIds.has(e.id)),
          ...action.added,
        ];
        elementsRef.current = updated;
        setElements(updated);
        for (const el of action.removed) {
          networkManagerRef.current?.broadcast({ type: 'element_delete', id: el.id });
        }
        for (const el of action.added) {
          networkManagerRef.current?.broadcast({ type: 'element_add', element: el });
        }
        showToastRef.current('↪️ Ponowiono zmazanie');
        break;
      }
      case 'clear': {
        elementsRef.current = [];
        setElements([]);
        networkManagerRef.current?.broadcast({
          type: 'board_sync',
          elements: [],
          settings: boardSettingsRef.current,
        });
        showToastRef.current('↪️ Ponowiono wyczyszczenie tablicy');
        break;
      }
    }

    setUndoRevision((r) => r + 1);
  }, []);

  // Setup Lobby Networking
  const initNetworking = useCallback((code: string, password?: string, forceCreator?: boolean) => {
    const cleanCode = code.toUpperCase().trim();
    pendingJoinCodeRef.current = cleanCode;

    if (networkManagerRef.current) {
      networkManagerRef.current.disconnect(true);
    }

    const netManager = new BoardNetworkManager(
      {
        onElementAdd: (el) => {
          if (!elementsRef.current.some((e) => e.id === el.id)) {
            elementsRef.current = [...elementsRef.current, el];
          }
          setElements((prev) => {
            if (prev.some((e) => e.id === el.id)) return prev;
            return [...prev, el];
          });
          if (el.userId && el.userId !== netManager.getUserId()) {
            let px = (el as any).x || 0;
            let py = (el as any).y || 0;
            if (el.type === 'stroke' && el.points.length > 0) {
              const lastPt = el.points[el.points.length - 1];
              px = lastPt.x;
              py = lastPt.y;
            }
            setRemoteCursors((prev) => {
              const next = new Map(prev);
              const existing = next.get(el.userId!);
              next.set(el.userId!, {
                userId: el.userId!,
                userName: existing?.userName || 'Uczestnik',
                color: (el as any).color || existing?.color || '#38bdf8',
                x: px,
                y: py,
                lastActive: Date.now(),
                isDrawing: true,
              });
              return next;
            });
          }
        },
        onElementUpdate: (el) => {
          elementsRef.current = elementsRef.current.map((e) => (e.id === el.id ? el : e));
          setElements((prev) => prev.map((e) => (e.id === el.id ? el : e)));
        },
        onElementDelete: (id) => {
          elementsRef.current = elementsRef.current.filter((e) => e.id !== id);
          setElements((prev) => prev.filter((e) => e.id !== id));
        },
        onBoardSync: (syncElements, syncSettings) => {
          // Wyczyść cache obrazów aby wymusić świeże dekodowanie
          imageCacheRef.current.clear();
          clearPixelCache();

          // Ochrona przed skasowaniem lokalnie wgranego zdjęcia przy reconnect z galerii tableta:
          const localRecent = elementsRef.current.filter(
            (el) => !syncElements.some((s) => s.id === el.id) && (Date.now() - el.timestamp < 30000 || el.type === 'image')
          );
          const merged = [...syncElements, ...localRecent];
          elementsRef.current = merged;
          setElements(merged);
          if (syncSettings) {
            setBoardSettings((prev) => ({
              ...prev,
              ...syncSettings,
              id: cleanCode,
              roomCode: cleanCode,
              palmRejection: prev.palmRejection,
            }));
          }
          setIsPasswordModalOpen(false);
          setIsShareModalOpen(false);

          // Jeśli klient ma lokalnie świeży element (np. obraz), którego host nie miał, doślij go
          for (const missing of localRecent) {
            netManager.broadcast({ type: 'element_add', element: missing });
          }
        },
        onForceRefreshImages: () => {
          imageCacheRef.current.clear();
          clearPixelCache();
          showToastRef.current('🔄 Host odświeżył całą tablicę.');
        },
        onForceRefreshAll: (syncElements, syncSettings, isRequested) => {
          imageCacheRef.current.clear();
          clearPixelCache();
          elementsRef.current = syncElements;
          setElements(syncElements);
          if (syncSettings) {
            setBoardSettings((prev) => ({
              ...prev,
              ...syncSettings,
              id: cleanCode,
              roomCode: cleanCode,
              palmRejection: prev.palmRejection,
            }));
          }
          showToastRef.current(
            isRequested
              ? '✅ Zsynchronizowano tablicę z lobby!'
              : '🔄 Host zsynchronizował i odświeżył całą tablicę u wszystkich.'
          );
        },
        onBoardSettingsUpdate: (partial) => {
          setBoardSettings((prev) => ({
            ...prev,
            ...partial,
            palmRejection: prev.palmRejection,
            id: prev.id,
            roomCode: prev.roomCode,
          }));
        },
        onLaserStroke: (points) => {
          laserTrailsRef.current.push(...points);
        },
        onCursorMove: (cursor) => {
          setRemoteCursors((prev) => {
            const next = new Map(prev);
            next.set(cursor.userId, cursor);
            return next;
          });
        },
        onPeerJoin: () => {
          setConnectedCount(netManager.getConnectedCount());
        },
        onPeerLeave: (peerId) => {
          setConnectedCount(netManager.getConnectedCount());
          setRemoteCursors((prev) => {
            const next = new Map(prev);
            for (const [id, c] of next) {
              if (c.userId === peerId) next.delete(id);
            }
            return next;
          });
          showToastRef.current('⚠️ Uczestnik rozłączył się z lobby.');
        },
        onPasswordRequired: () => {
          setIsJoiningLobby(false);
          setIsCheckingPassword(false);
          if (isShareModalOpenRef.current) {
            setJoinErrorMessage('To lobby jest prywatne — wpisz hasło poniżej i kliknij Dołącz.');
          } else {
            setIsPasswordModalOpen(true);
            setPasswordErrorMessage('');
          }
        },
        onPasswordError: (msg) => {
          setIsJoiningLobby(false);
          setIsCheckingPassword(false);
          if (isShareModalOpenRef.current) {
            setJoinErrorMessage(msg);
          } else {
            setIsPasswordModalOpen(true);
            setPasswordErrorMessage(msg);
          }
        },
        onLobbyNotFound: (missingCode) => {
          setIsJoiningLobby(false);
          setIsCheckingPassword(false);
          setIsPasswordModalOpen(false);
          setIsInLobby(false);
          setConnectionStatus('disconnected');
          setConnectedCount(1);
          setRemoteCursors(new Map());
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          setJoinErrorMessage(`Lobby o kodzie ${missingCode} nie istnieje lub zostało zamknięte.`);
          setIsShareModalOpen(true);
          showToastRef.current(`❌ Lobby o kodzie ${missingCode} nie istnieje!`);
        },
        onNetworkError: () => {
          setIsJoiningLobby(false);
          setIsCheckingPassword(false);
          setJoinErrorMessage('Nie udało się połączyć z serwerem. Sprawdź internet i spróbuj ponownie.');
          showToastRef.current('❌ Błąd połączenia z serwerem.');
        },
        onConnectionStatusChange: (status) => {
          setConnectionStatus(status);
          setConnectedCount(netManager.getConnectedCount());
          if (status === 'disconnected') {
            setIsJoiningLobby(false);
            setIsCheckingPassword(false);
            showToastRef.current('❌ Rozłączono z lobby. Sprawdź połączenie internetowe.');
          } else if (status === 'host') {
            setIsJoiningLobby(false);
            setIsCheckingPassword(false);
            setJoinErrorMessage('');
            try {
              localStorage.setItem(`whitevoid_lobby_meta_${cleanCode}`, String(Date.now()));
            } catch {}
            showToastRef.current('✅ Jesteś hostem lobby. Poczekaj na uczestników.');
          } else if (status === 'connected') {
            setIsJoiningLobby(false);
            setIsCheckingPassword(false);
            setJoinErrorMessage('');
            setPasswordErrorMessage('');
            setIsPasswordModalOpen(false);
            setIsShareModalOpen(false);
            window.location.hash = `room=${cleanCode}`;
            setBoardSettings((prev) => ({ ...prev, id: cleanCode, roomCode: cleanCode }));
            setIsInLobby(true);
            try {
              localStorage.setItem(`whitevoid_lobby_meta_${cleanCode}`, String(Date.now()));
            } catch {}
            showToastRef.current('✅ Połączono z lobby!');
          }
        },
        onLobbyExpired: (reason) => {
          try {
            localStorage.removeItem(`whitevoid_lobby_meta_${cleanCode}`);
          } catch {}
          setIsJoiningLobby(false);
          setIsCheckingPassword(false);
          setIsInLobby(false);
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          setRemoteCursors(new Map());
          setConnectedCount(1);
          setConnectionStatus('disconnected');
          setIsShareModalOpen(false);
          showToastRef.current(`⏰ ${reason}`);
        },
      },
      () => ({
        elements: elementsRef.current,
        settings: boardSettingsRef.current,
      })
    );

    const isCreator =
      forceCreator !== undefined
        ? forceCreator
        : isRoomHostedByMe(cleanCode) && userNickRef.current.trim().length >= 2;
    netManager.setUserName(userNickRef.current.trim() || 'Użytkownik');
    networkManagerRef.current = netManager;
    netManager.connect(cleanCode, password, isCreator);
  }, []);

  useEffect(() => {
    const initialHash = window.location.hash.replace('#room=', '').toUpperCase().trim();
    if (initialHash.length >= 3) {
      initNetworking(initialHash);
    }
    return () => {
      networkManagerRef.current?.disconnect(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Solo mode persistence: wczytanie tablicy (w tym obrazków) po starcie z IndexedDB
  useEffect(() => {
    let cancelled = false;
    if (isInLobby) {
      soloHydratedRef.current = true;
      return;
    }
    loadSoloBoard().then((saved) => {
      if (cancelled) return;
      if (saved) {
        if (Array.isArray(saved.elements) && saved.elements.length > 0 && elementsRef.current.length === 0) {
          elementsRef.current = saved.elements;
          setElements(saved.elements);
        }
        if (saved.boardSettings) {
          setBoardSettings((prev) => ({
            ...prev,
            backgroundColor: saved.boardSettings.backgroundColor ?? prev.backgroundColor,
            gridType: saved.boardSettings.gridType ?? prev.gridType,
            gridSize: saved.boardSettings.gridSize ?? prev.gridSize,
          }));
        }
      }
      soloHydratedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-zapis trybu Solo przy zmianach elementów lub tła/siatki
  useEffect(() => {
    if (isInLobby || !soloHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveSoloBoard({
        elements: elementsRef.current,
        boardSettings: {
          backgroundColor: boardSettingsRef.current.backgroundColor,
          gridType: boardSettingsRef.current.gridType,
          gridSize: boardSettingsRef.current.gridSize,
        },
        savedAt: Date.now(),
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [elements, boardSettings.backgroundColor, boardSettings.gridType, boardSettings.gridSize, isInLobby]);

  // Natychmiastowy zapis trybu Solo przed przeładowaniem lub ukryciem karty
  useEffect(() => {
    const flushSolo = () => {
      if (isInLobby || !soloHydratedRef.current) return;
      void saveSoloBoard({
        elements: elementsRef.current,
        boardSettings: {
          backgroundColor: boardSettingsRef.current.backgroundColor,
          gridType: boardSettingsRef.current.gridType,
          gridSize: boardSettingsRef.current.gridSize,
        },
        savedAt: Date.now(),
      });
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushSolo();
    };
    window.addEventListener('pagehide', flushSolo);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flushSolo);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isInLobby]);

  // Keep connection alive when tablet switches between camera/gallery apps and browser
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (isInLobby && document.visibilityState === 'visible') {
        networkManagerRef.current?.ensureConnection(boardSettings.roomCode);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isInLobby, boardSettings.roomCode]);

  // Pełne wsparcie gestów iOS & iPadOS (zapobiega domyślnemu zoomowi całej strony w Safari)
  useEffect(() => {
    const preventGesture = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('gestureend', preventGesture, { passive: false });
    return () => {
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
    };
  }, []);

  // Join Room by Code (weryfikuje istnienie lobby i obsługuje hasło bez ponownego łączenia)
  const handleJoinRoomByCode = (newCode: string, password?: string) => {
    const clean = newCode.toUpperCase().trim().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 3) {
      setJoinErrorMessage('Wpisz poprawny kod pokoju.');
      return;
    }
    const cleanPw = password?.trim() || undefined;
    setJoinErrorMessage('');
    setIsJoiningLobby(true);

    if (networkManagerRef.current?.isActiveForRoom(clean)) {
      networkManagerRef.current.submitPassword(cleanPw || '');
      return;
    }

    initNetworking(clean, cleanPw, false);
  };

  // Leave Lobby / Switch to Solo
  const handleLeaveLobby = () => {
    networkManagerRef.current?.disconnect(true);
    setIsInLobby(false);
    setIsJoiningLobby(false);
    setIsCheckingPassword(false);
    setIsPasswordModalOpen(false);
    setJoinErrorMessage('');
    setPasswordErrorMessage('');
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    setRemoteCursors(new Map());
    setConnectedCount(1);
    setConnectionStatus('disconnected');
    setIsShareModalOpen(false);
    showToastRef.current('🏠 Przełączono w tryb Solo');
  };

  // Create New Lobby (wymaga zapisanego nicku hosta)
  const handleCreateNewLobby = (nickOverride?: string) => {
    const effectiveNick = (nickOverride !== undefined ? nickOverride : userNickRef.current).trim().slice(0, 24);
    if (effectiveNick.length < 2) {
      showToastRef.current('⚠️ Utwórz najpierw swój nick (min. 2 znaki), aby zostać hostem lobby.');
      setIsShareModalOpen(true);
      return;
    }
    handleSaveUserNick(effectiveNick);
    const newCode = generateRoomCode();
    markRoomAsHosted(newCode);
    setJoinErrorMessage('');
    setIsJoiningLobby(false);
    window.location.hash = `room=${newCode}`;
    setBoardSettings((prev) => ({
      ...prev,
      id: newCode,
      roomCode: newCode,
      isPasswordProtected: false,
      passwordHash: undefined,
    }));
    setIsInLobby(true);
    initNetworking(newCode, undefined, true);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.shiftKey) {
          handleUngroupSelected();
        } else {
          handleGroupSelected();
        }
      } else if (e.code === 'Space' && !isSpacePressed.current) {
        isSpacePressed.current = true;
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (snappedShapeRef.current) {
          updateSnappedShape(null);
          isDrawingRef.current = false;
          currentStrokeRef.current = [];
          activeDrawingPointerIdRef.current = null;
          activeDrawingPointerTypeRef.current = null;
          activeDrawingToolRef.current = null;
          isAdjustingSnappedShapeRef.current = false;
          activeSnappedVertexIndexRef.current = null;
        } else if (selectedElementIds.length > 0 && !(e.target instanceof HTMLInputElement)) {
          handleDeleteSelected();
        }
      } else if (e.key === 'Escape') {
        if (snappedShapeRef.current) {
          updateSnappedShape(null);
          isDrawingRef.current = false;
          currentStrokeRef.current = [];
          activeDrawingPointerIdRef.current = null;
          activeDrawingPointerTypeRef.current = null;
          activeDrawingToolRef.current = null;
          isAdjustingSnappedShapeRef.current = false;
          activeSnappedVertexIndexRef.current = null;
        }
      } else if (e.key === 'Enter') {
        if (snappedShapeRef.current) {
          finalizeCurrentSnappedShape();
        }
      } else if (e.key === 'Home') {
        handleRecenterBoard();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressed.current = false;
      }
    };

    const handleWindowReset = () => {
      activeTouchPointers.current.clear();
      touchPanStartRef.current = null;
      touchPanPointerIdRef.current = null;
      initialPinchDist.current = null;
      isSpacePressed.current = false;
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        activeTouchPointers.current.clear();
        touchPanStartRef.current = null;
        touchPanPointerIdRef.current = null;
        initialPinchDist.current = null;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowReset);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowReset);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [handleUndo, handleRedo, selectedElementIds, finalizeCurrentSnappedShape, snappedShape]);

  // Prevent iOS Safari / Android Chrome from hijacking rapid tablet strokes on <canvas>
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const preventNativeTouch = (ev: TouchEvent) => {
      if (ev.target === canvas && currentToolRef.current !== 'text') {
        ev.preventDefault();
      }
    };
    canvas.addEventListener('touchstart', preventNativeTouch, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', preventNativeTouch);
    };
  }, []);

  // Image Paste (Ctrl+V)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (e.clipboardData && e.clipboardData.items) {
        for (const item of Array.from(e.clipboardData.items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) handleImageUpload(file);
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [transform]);

  // Resize canvas with DPR
  useEffect(() => {
    const resize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const buildShapeFromBounds = (
    shapeType: ShapeType,
    p0: Point,
    pn: Point,
    color: string,
    strokeWidth: number,
    polygonSides: number,
    id: string,
    timestamp: number,
    userId?: string
  ): ShapeElement => {
    if (shapeType === 'polygon') {
      const cx = (p0.x + pn.x) / 2;
      const cy = (p0.y + pn.y) / 2;
      const r = Math.max(4, Math.min(Math.abs(pn.x - p0.x), Math.abs(pn.y - p0.y)) / 2);
      const pts = createRegularPolygonPoints(cx, cy, r, polygonSides);
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const pt of pts) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
      return {
        id,
        type: 'shape',
        shapeType,
        x: minX,
        y: minY,
        width: Math.max(1, maxX - minX),
        height: Math.max(1, maxY - minY),
        points: pts,
        sides: polygonSides,
        color,
        strokeWidth,
        timestamp,
        userId,
      };
    }
    return {
      id,
      type: 'shape',
      shapeType,
      x: Math.min(p0.x, pn.x),
      y: Math.min(p0.y, pn.y),
      width: Math.abs(pn.x - p0.x),
      height: Math.abs(pn.y - p0.y),
      points: shapeType === 'line' || shapeType === 'arrow' || shapeType === 'double_arrow' ? [p0, pn] : undefined,
      color,
      strokeWidth,
      timestamp,
      userId,
    };
  };

  const applyBrushEraserSegment = (prevPt: Point, currPt: Point) => {
    const radius = toolSettings.eraser.size;
    let vectorChanged = false;
    const nextElements: CanvasElement[] = [];

    for (const el of elementsRef.current) {
      if (el.type === 'stroke') {
        const { elements: splitStrokes, changed } = eraseStrokeWithSegment(el, prevPt, currPt, radius);
        if (changed) {
          vectorChanged = true;
          nextElements.push(...splitStrokes);
        } else {
          nextElements.push(el);
        }
      } else if (el.type === 'shape') {
        const { elements: splitShapes, changed } = eraseShapeWithSegment(el, prevPt, currPt, radius);
        if (changed) {
          vectorChanged = true;
          nextElements.push(...splitShapes);
        } else {
          nextElements.push(el);
        }
      } else if (el.type === 'image') {
        if (!eraserImageBackupsRef.current.has(el.id)) {
          const cached = imageCacheRef.current.get(el.id);
          if (cached instanceof HTMLCanvasElement) {
            const clone = document.createElement('canvas');
            clone.width = cached.width;
            clone.height = cached.height;
            clone.getContext('2d')?.drawImage(cached, 0, 0);
            eraserImageBackupsRef.current.set(el.id, clone);
          } else if (cached instanceof HTMLImageElement && cached.complete && cached.naturalWidth > 0) {
            const clone = document.createElement('canvas');
            clone.width = cached.naturalWidth;
            clone.height = cached.naturalHeight;
            clone.getContext('2d')?.drawImage(cached, 0, 0);
            eraserImageBackupsRef.current.set(el.id, clone);
          }
        }
        const touched = eraseImageWithSegment(el, prevPt, currPt, radius, imageCacheRef.current);
        if (touched) {
          erasedImageIdsRef.current.add(el.id);
        }
        nextElements.push(el);
      } else if (el.type === 'text') {
        const bbox = { minX: el.x, minY: el.y, maxX: el.x + el.width, maxY: el.y + el.height };
        const distSq = (px: number, py: number) => {
          const cx = Math.max(bbox.minX, Math.min(px, bbox.maxX));
          const cy = Math.max(bbox.minY, Math.min(py, bbox.maxY));
          return (px - cx) ** 2 + (py - cy) ** 2;
        };
        const r2 = (radius + 2) ** 2;
        if (distSq(prevPt.x, prevPt.y) <= r2 || distSq(currPt.x, currPt.y) <= r2) {
          vectorChanged = true;
        } else {
          nextElements.push(el);
        }
      }
    }

    if (vectorChanged) {
      elementsRef.current = nextElements;
      setElements(nextElements);
    }
  };

  // Stylus & Touch Coordinate Calculation
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { screenPos: { x: e.clientX, y: e.clientY }, worldPos: screenToWorld(e.clientX, e.clientY, transform) };
    const rect = canvas.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    const worldPos = screenToWorld(screenX, screenY, transform);
    return { screenPos: { x: screenX, y: screenY }, worldPos };
  };

  // Main Render Loop
  useEffect(() => {
    let animId: number;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const now = Date.now();

      ctx.save();
      ctx.scale(dpr, dpr);

      // Background
      ctx.fillStyle = boardSettings.backgroundColor;
      ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);

      // Grid
      drawGrid(
        ctx,
        window.innerWidth,
        window.innerHeight,
        transform,
        boardSettings.gridType,
        boardSettings.gridSize,
        boardSettings.backgroundColor
      );

      ctx.save();
      ctx.translate(transform.x, transform.y);
      ctx.scale(transform.scale, transform.scale);

      // 1. Existing Elements (always read latest elementsRef.current synchronously)
      const renderElements = elementsRef.current;
      for (const el of renderElements) {
        if (el.type === 'stroke') {
          drawStroke(ctx, el, boardSettings.backgroundColor);
        } else if (el.type === 'shape') {
          drawShape(ctx, el);
        } else if (el.type === 'image') {
          drawImageElement(ctx, el, imageCacheRef.current);
        } else if (el.type === 'text') {
          if (editingText?.id === el.id) continue;
          drawTextElement(ctx, el);
        }
      }

      // 2. Dopasowany kształt w trybie edycji wierzchołków (styl Starnote) lub aktywny podgląd rysowania
      const liveStrokePts = currentStrokeRef.current;
      const activeTool = activeDrawingToolRef.current || currentTool;
      if (snappedShape) {
        drawShape(ctx, snappedShape);
        drawSnappedShapeEditHandles(ctx, snappedShape, transform, activeSnappedVertexIndexRef.current);
      } else if (isDrawingRef.current && liveStrokePts.length > 0) {
        if (activeTool === 'shape') {
          const p0 = liveStrokePts[0];
          const pn = liveStrokePts[liveStrokePts.length - 1];
          const tempShape = buildShapeFromBounds(
            currentShape,
            p0,
            pn,
            toolSettings.shape.color,
            toolSettings.shape.size,
            toolSettings.shape.polygonSides,
            'temp_shape',
            now
          );
          drawShape(ctx, tempShape);
        } else if (activeTool === 'pen' || activeTool === 'highlighter') {
          const activeColor = activeTool === 'pen' ? toolSettings.pen.color : toolSettings.highlighter.color;
          const activeSize = activeTool === 'pen' ? toolSettings.pen.size : toolSettings.highlighter.size;
          const tempStroke: StrokeElement = {
            id: 'temp',
            type: 'stroke',
            tool: activeTool,
            points: liveStrokePts,
            color: activeColor,
            size: activeSize,
            opacity: activeTool === 'highlighter' ? 0.40 : 1,
            timestamp: now,
          };
          drawStroke(ctx, tempStroke);
        } else if (activeTool === 'eraser' && toolSettings.eraser.mode === 'brush') {
          // Pokazuj wyraźny obrys aktywnej gumki (rzeczywiste wycieranie dzieje się bezpośrednio na obiektach)
          const lastP = liveStrokePts[liveStrokePts.length - 1];
          if (lastP) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(lastP.x, lastP.y, toolSettings.eraser.size, 0, Math.PI * 2);
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5 / transform.scale;
            ctx.setLineDash([3 / transform.scale, 3 / transform.scale]);
            ctx.stroke();
            ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // 3. Marquee Selection Box
      if (isMarqueeSelecting && marqueeBox) {
        drawMarqueeBox(ctx, marqueeBox.start, marqueeBox.current, transform);
      }

      // 4. Laser trails
      const maxLaserLifetime = toolSettings.laser.duration || 1200;
      laserTrailsRef.current = laserTrailsRef.current.filter((p) => now - (p.receivedAt || p.timestamp) < (p.duration || maxLaserLifetime));
      drawLaserTrails(ctx, laserTrailsRef.current, now);

      // 5. Selection box & handles for all selected elements
      if (selectedElementIds.length > 0 && currentTool === 'select') {
        const selectedElements = renderElements.filter((e) => selectedElementIds.includes(e.id));
        if (selectedElements.length > 0) {
          drawSelectionBox(ctx, selectedElements, transform);
        }
      }

      // 6. Remote Cursors
      for (const [, cursor] of remoteCursors) {
        if (now - cursor.lastActive < 10000) {
          drawRemoteCursor(ctx, cursor);
        }
      }

      ctx.restore();
      ctx.restore();

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [
    elements,
    transform,
    boardSettings,
    toolSettings,
    snappedShape,
    currentTool,
    currentShape,
    selectedElementIds,
    isMarqueeSelecting,
    marqueeBox,
    remoteCursors,
    editingText,
  ]);

  // Auto Shape Detection & Hold-to-adjust (tylko dla długopisu, nigdy dla zakreślacza)
  const triggerAutoShapeSnap = (snapPointerWorldPos?: Point) => {
    const activeTool = activeDrawingToolRef.current || currentTool;
    const latestPoints = currentStrokeRef.current;
    if (!isDrawingRef.current || activeTool !== 'pen' || latestPoints.length < 5) return;

    const detected = detectShape(latestPoints);
    if (detected) {
      const activeColor = toolSettings.pen.color;
      const activeSize = toolSettings.pen.size;
      const lastPt = latestPoints[latestPoints.length - 1];
      const ptr =
        snapPointerWorldPos || (lastPt ? { x: lastPt.x, y: lastPt.y } : { x: detected.x, y: detected.y });

      let initialPoints = detected.points;
      if (detected.shapeType === 'circle') {
        const cx = detected.x + detected.width / 2;
        const cy = detected.y + detected.height / 2;
        const r = Math.max(8, detected.width / 2);
        const ang = Math.atan2(ptr.y - cy, ptr.x - cx);
        initialPoints = [
          { x: cx, y: cy },
          { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) },
        ];
      }

      const shapeEl: ShapeElement = {
        id: 'shape_' + Math.random().toString(36).substring(2, 9),
        type: 'shape',
        shapeType: detected.shapeType,
        x: detected.x,
        y: detected.y,
        width: detected.width,
        height: detected.height,
        points: initialPoints,
        color: activeColor,
        strokeWidth: activeSize,
        timestamp: Date.now(),
      };
      updateSnappedShape(shapeEl);

      isAdjustingSnappedShapeRef.current = true;
      snappedInitialShapeRef.current = {
        ...shapeEl,
        points: shapeEl.points ? shapeEl.points.map((p) => ({ ...p })) : undefined,
      };
      snapStartPointerRef.current = ptr;

      // Ustal, który wierzchołek / uchwyt jest aktualnie trzymany przez rysik (styl Starnote)
      if (shapeEl.shapeType === 'line' || shapeEl.shapeType === 'arrow' || shapeEl.shapeType === 'double_arrow') {
        activeSnappedVertexIndexRef.current = 1;
      } else if (shapeEl.shapeType === 'circle') {
        activeSnappedVertexIndexRef.current = 1;
      } else if (shapeEl.shapeType === 'ellipse') {
        const cx = shapeEl.x + shapeEl.width / 2;
        const cy = shapeEl.y + shapeEl.height / 2;
        const handles = [
          { x: cx, y: shapeEl.y },
          { x: shapeEl.x + shapeEl.width, y: cy },
          { x: cx, y: shapeEl.y + shapeEl.height },
          { x: shapeEl.x, y: cy },
        ];
        let closestIdx = 1;
        let minDist = Infinity;
        handles.forEach((h, idx) => {
          const d = Math.hypot(ptr.x - h.x, ptr.y - h.y);
          if (d < minDist) {
            minDist = d;
            closestIdx = idx;
          }
        });
        activeSnappedVertexIndexRef.current = closestIdx;
      } else if (shapeEl.shapeType === 'star' || shapeEl.shapeType === 'heart' || shapeEl.shapeType === 'speech_bubble') {
        const corners = [
          { x: shapeEl.x, y: shapeEl.y },
          { x: shapeEl.x + shapeEl.width, y: shapeEl.y },
          { x: shapeEl.x + shapeEl.width, y: shapeEl.y + shapeEl.height },
          { x: shapeEl.x, y: shapeEl.y + shapeEl.height },
        ];
        let closestIdx = 2;
        let minDist = Infinity;
        corners.forEach((c, idx) => {
          const d = Math.hypot(ptr.x - c.x, ptr.y - c.y);
          if (d < minDist) {
            minDist = d;
            closestIdx = idx;
          }
        });
        activeSnappedVertexIndexRef.current = closestIdx;
      } else {
        const vertices = getShapeVertices(shapeEl);
        if (vertices && vertices.length >= 3) {
          let closestIdx = 0;
          let minDist = Infinity;
          vertices.forEach((v, idx) => {
            const d = Math.hypot(ptr.x - v.x, ptr.y - v.y);
            if (d < minDist) {
              minDist = d;
              closestIdx = idx;
            }
          });
          activeSnappedVertexIndexRef.current = closestIdx;
        }
      }

      try {
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(40);
        }
      } catch (e) {}
    }
  };

  // Pointer Down Handler
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (currentTool !== 'text') {
      try {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      } catch (err) {}
    }

    const { screenPos, worldPos } = getCanvasPoint(e);
    const now = Date.now();
    const isPen = e.pointerType === 'pen';
    const isTouch = e.pointerType === 'touch';

    // Prune stale touch pointers (>8s without updates after missed pointercancel on tablets)
    for (const [id, info] of activeTouchPointers.current) {
      if (now - info.time > 8000) {
        activeTouchPointers.current.delete(id);
      }
    }

    if (isPen) {
      lastPenActivityTimeRef.current = now;
      touchPanStartRef.current = null;
      touchPanPointerIdRef.current = null;
    } else if (isTouch) {
      const isExtremePalm = e.width > 65 || e.height > 65;
      if (isExtremePalm && !boardSettings.palmRejection && isDrawingRef.current) {
        return;
      }
      if (
        boardSettings.palmRejection &&
        (activeDrawingPointerTypeRef.current === 'pen' || now - lastPenActivityTimeRef.current < 80)
      ) {
        return;
      }
      activeTouchPointers.current.set(e.pointerId, { pt: screenPos, time: now });
    }

    // Sprawdź czy użytkownik ma aktywny dopasowany kształt w trybie edycji wierzchołków (styl Starnote)
    if (snappedShapeRef.current) {
      const hitVertex = getSnappedShapeVertexAtPoint(worldPos, snappedShapeRef.current, transform);
      if (hitVertex !== null) {
        // Dotknięto wierzchołka/uchwytu: zacznij modyfikację tego konkretnego punktu!
        activeDrawingPointerIdRef.current = e.pointerId;
        activeSnappedVertexIndexRef.current = hitVertex;
        isAdjustingSnappedShapeRef.current = true;
        snapStartPointerRef.current = worldPos;
        return;
      } else {
        // Kliknięto w puste pole: zatwierdź kształt i wyjdź z trybu edycji; w trybie długopisu od razu zacznij nową kreskę!
        const shouldContinueDrawing = currentTool === 'pen';
        finalizeCurrentSnappedShape();
        setSelectedElementIds([]);
        setActiveResizeHandle(null);
        setCurrentTool('pen');
        if (!shouldContinueDrawing) {
          return;
        }
      }
    }

    // 1. Right Click Panning on PC
    if (e.button === 2) {
      isRightClickPanning.current = true;
      setDragStart(screenPos);
      return;
    }

    // 2. Multi-touch gesture (Pinch-to-zoom / Two-finger pan & Double-tap to undo — ONLY touch pointers, never pen)
    if (isTouch && activeTouchPointers.current.size === 2 && activeDrawingPointerTypeRef.current !== 'pen') {
      // Jeśli przed chwilą pisano palcem, nie wyrzucaj ukończonej dłuższej kreski — zapisz ją najpierw
      if (isDrawingRef.current && currentStrokeRef.current.length >= 2) {
        const ptsStroke = currentStrokeRef.current;
        let travel = 0;
        for (let i = 1; i < ptsStroke.length; i++) {
          travel += Math.hypot(ptsStroke[i].x - ptsStroke[i - 1].x, ptsStroke[i].y - ptsStroke[i - 1].y);
        }
        if (travel > 12) {
          commitActiveStroke();
        }
      }
      const pts = Array.from(activeTouchPointers.current.values()).map((v) => v.pt);
      initialPinchDist.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      initialScale.current = transform.scale;
      twoFingerDownTime.current = Date.now();
      twoFingerStartPos.current = { p1: pts[0], p2: pts[1] };
      twoFingerMoved.current = false;
      isDrawingRef.current = false;
      currentStrokeRef.current = [];
      activeDrawingPointerIdRef.current = null;
      activeDrawingPointerTypeRef.current = null;
      activeDrawingToolRef.current = null;
      setIsMarqueeSelecting(false);
      setMarqueeBox(null);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      return;
    }

    if (isTouch && activeTouchPointers.current.size > 2) return;

    // 3. Hand tool or Spacebar pan
    if (isSpacePressed.current || currentTool === 'hand' || e.button === 1) {
      setDragStart(screenPos);
      return;
    }

    // Auto-odznaczenie obiektów przy przełączeniu na narzędzia rysowania
    if (currentTool !== 'select' && selectedElementIds.length > 0) {
      setSelectedElementIds([]);
      setActiveResizeHandle(null);
    }

    // 4. SELECT TOOL:
    if (currentTool === 'select') {
      const liveElements = elementsRef.current;
      // Check handle on currently selected elements (skalowanie / obrót)
      const selectedElements = liveElements.filter((el) => selectedElementIds.includes(el.id));
      if (selectedElements.length > 0) {
        const handle = getHandleAtPoint(worldPos, selectedElements, transform);
        if (handle) {
          resizedInitialElementsRef.current = selectedElements.map((el) => JSON.parse(JSON.stringify(el)));
          setActiveResizeHandle(handle);
          setDragStart(worldPos);
          const combinedBBox = getCombinedBBox(selectedElements);
          if (combinedBBox) {
            setInitialBBox({
              x: combinedBBox.minX,
              y: combinedBBox.minY,
              width: combinedBBox.maxX - combinedBBox.minX,
              height: combinedBBox.maxY - combinedBBox.minY,
            });
          }
          return;
        }
      }

      const selectedBBox = selectedElements.length > 0 ? getCombinedBBox(selectedElements) : null;
      const pad = 8;
      const isInsideSelectedBBox =
        !!selectedBBox &&
        worldPos.x >= selectedBBox.minX - pad &&
        worldPos.x <= selectedBBox.maxX + pad &&
        worldPos.y >= selectedBBox.minY - pad &&
        worldPos.y <= selectedBBox.maxY + pad;

      // Check hit on existing elements
      const hit = liveElements.slice().reverse().find((el) => isPointInsideElement(worldPos, el));
      if (
        autoReturnToPenFromSelectRef.current &&
        !isInsideSelectedBBox &&
        !(hit && selectedElementIds.includes(hit.id))
      ) {
        // Po wklejeniu obrazka kliknięcie obok odznacza go i wraca na pędzel
        autoReturnToPenFromSelectRef.current = false;
        setSelectedElementIds([]);
        setActiveResizeHandle(null);
        setIsMarqueeSelecting(false);
        setMarqueeBox(null);
        setCurrentTool('pen');
        isDrawingRef.current = true;
        activeDrawingPointerIdRef.current = e.pointerId;
        activeDrawingPointerTypeRef.current = e.pointerType;
        activeDrawingToolRef.current = 'pen';
        currentStrokeRef.current = [
          {
            x: Math.round(worldPos.x * 10) / 10,
            y: Math.round(worldPos.y * 10) / 10,
          },
        ];
        return;
      }

      const dragCurrentSelection =
        (selectedElements.length > 1 && isInsideSelectedBBox) ||
        (selectedElements.length === 1 && isInsideSelectedBBox && (!hit || hit.id === selectedElements[0].id));

      if (dragCurrentSelection || hit) {
        // Złapanie za pole robocze zaznaczonej grupy przesuwa całą grupę bez potrzeby trafiania w konkretną kreskę
        const newSelectedIds = dragCurrentSelection
          ? expandSelectionWithGroups(selectedElementIds, liveElements)
          : selectedElementIds.includes(hit!.id)
            ? expandSelectionWithGroups(selectedElementIds, liveElements)
            : expandSelectionWithGroups([hit!.id], liveElements);

        const selectionChanged =
          newSelectedIds.length !== selectedElementIds.length ||
          newSelectedIds.some((id, idx) => id !== selectedElementIds[idx]);
        if (selectionChanged) {
          setSelectedElementIds(newSelectedIds);
        }
        setDragStart(worldPos);

        const initPosMap = new Map<string, Point>();
        const strokePtsMap = new Map<string, Point[]>();
        for (const id of newSelectedIds) {
          const el = liveElements.find((item) => item.id === id);
          if (el) {
            initPosMap.set(id, { x: (el as any).x || 0, y: (el as any).y || 0 });
            if (el.type === 'stroke' || (el.type === 'shape' && (el as ShapeElement).points)) {
              strokePtsMap.set(id, (el as any).points.map((p: Point) => ({ ...p })));
            }
          }
        }
        setElementInitialPositions(initPosMap);
        setStrokeInitialPoints(strokePtsMap);
        draggedInitialElementsRef.current = liveElements
          .filter((item) => newSelectedIds.includes(item.id))
          .map((el) => JSON.parse(JSON.stringify(el)));
      } else {
        // Kliknięcie w puste pole w trybie Zaznaczanie odznacza i zaczyna zaznaczenie ramką (pozostaje na Zaznaczaniu)
        setSelectedElementIds([]);
        setActiveResizeHandle(null);
        setIsMarqueeSelecting(true);
        setMarqueeBox({ start: worldPos, current: worldPos });
      }
      return;
    }

    // 5. PALM REJECTION FOR DRAWING TOOLS:
    if (boardSettings.palmRejection && e.pointerType === 'touch' && currentTool !== 'text') {
      touchPanStartRef.current = screenPos;
      touchPanPointerIdRef.current = e.pointerId;
      setDragStart(screenPos);
      return;
    }

    // 6. Eraser Tool: object vs brush erase
    if (currentTool === 'eraser') {
      isDrawingRef.current = true;
      activeDrawingPointerIdRef.current = e.pointerId;
      activeDrawingPointerTypeRef.current = e.pointerType;
      activeDrawingToolRef.current = 'eraser';
      if (toolSettings.eraser.mode === 'stroke') {
        strokeEraseActionRef.current = null;
        deletedInGestureRef.current = [];
        const hit = elementsRef.current.slice().reverse().find((el) => isPointInsideElement(worldPos, el));
        if (hit) {
          const act: { type: 'delete'; elements: CanvasElement[] } = { type: 'delete', elements: [hit] };
          strokeEraseActionRef.current = act;
          pushUndoAction(act);
          const next = elementsRef.current.filter((el) => el.id !== hit.id);
          pushToHistory(next);
          networkManagerRef.current?.broadcast({ type: 'element_delete', id: hit.id });
        }
      } else {
        // Pędzel wycierający: dzieli linie, kształty i obrazki na niezależne obiekty
        eraserBeforeElementsRef.current = elementsRef.current.map((el) => JSON.parse(JSON.stringify(el)));
        erasedImageIdsRef.current.clear();
        lastEraserPointRef.current = worldPos;
        currentStrokeRef.current = [worldPos];
        applyBrushEraserSegment(worldPos, worldPos);
      }
      return;
    }

    // 7. Laser Pointer Tool
    if (currentTool === 'laser') {
      isDrawingRef.current = true;
      activeDrawingPointerIdRef.current = e.pointerId;
      activeDrawingPointerTypeRef.current = e.pointerType;
      activeDrawingToolRef.current = 'laser';
      const lp: LaserPoint = {
        x: worldPos.x,
        y: worldPos.y,
        timestamp: Date.now(),
        color: toolSettings.laser.color,
        size: toolSettings.laser.size,
        duration: toolSettings.laser.duration,
        userId: networkManagerRef.current?.getUserId() || 'me',
        break: true, // Oznacza początek nowego pociągnięcia — renderer nie połączy z poprzednim
      };
      laserTrailsRef.current.push(lp);
      networkManagerRef.current?.broadcast({ type: 'laser_stroke', points: [lp] });
      return;
    }

    // 7.5 Text Tool (pisanie na klawiaturze — synchroniczny focus wywołuje klawiaturę systemową na mobile)
    if (currentTool === 'text') {
      const focusTextAreaSync = () => {
        const ta = textAreaRef.current;
        if (!ta) return;
        try {
          ta.focus({ preventScroll: true });
        } catch {
          ta.focus();
        }
      };

      const hitText = elementsRef.current
        .slice()
        .reverse()
        .find((el): el is TextElement => el.type === 'text' && isPointInsideElement(worldPos, el));

      const wasEditing = editingTextRef.current;
      if (wasEditing) {
        const hadContent = wasEditing.value.trim().length > 0;
        commitEditingText();
        if (hitText && hitText.id !== wasEditing.id) {
          setEditingText({
            id: hitText.id,
            x: hitText.x,
            y: hitText.y,
            value: hitText.text,
            color: hitText.color,
            fontSize: hitText.fontSize,
            fontFamily: hitText.fontFamily,
            bold: hitText.bold,
            italic: hitText.italic,
            rotation: hitText.rotation,
          });
          focusTextAreaSync();
          return;
        }
        if (hadContent && !hitText) {
          return;
        }
      }

      if (hitText) {
        setEditingText({
          id: hitText.id,
          x: hitText.x,
          y: hitText.y,
          value: hitText.text,
          color: hitText.color,
          fontSize: hitText.fontSize,
          fontFamily: hitText.fontFamily,
          bold: hitText.bold,
          italic: hitText.italic,
          rotation: hitText.rotation,
        });
        focusTextAreaSync();
      } else {
        setEditingText({
          id: null,
          x: worldPos.x,
          y: worldPos.y,
          value: '',
          color: toolSettings.text.color,
          fontSize: toolSettings.text.fontSize,
          fontFamily: toolSettings.text.fontFamily,
          bold: toolSettings.text.bold,
          italic: toolSettings.text.italic,
          rotation: 0,
        });
        focusTextAreaSync();
      }
      return;
    }

    // Jeśli aktywna była edycja tekstu i kliknięto mając inne narzędzie — najpierw zapisz tekst
    if (editingTextRef.current) {
      commitEditingText();
    }

    // 8. Drawing Tools (Pen, Highlighter, Shape)
    // Zabezpieczenie przed nakładającymi się pointerdown przy bardzo szybkim pisaniu
    if (isDrawingRef.current && currentStrokeRef.current.length > 0) {
      commitActiveStroke();
    }
    isDrawingRef.current = true;
    activeDrawingPointerIdRef.current = e.pointerId;
    activeDrawingPointerTypeRef.current = e.pointerType;
    activeDrawingToolRef.current = currentTool;
    currentStrokeRef.current = [
      {
        x: Math.round(worldPos.x * 10) / 10,
        y: Math.round(worldPos.y * 10) / 10,
      },
    ];
    updateSnappedShape(null);
    lastAnchorRef.current = worldPos;

    if (now - lastLaserBroadcastRef.current > 120) {
      lastLaserBroadcastRef.current = now;
      networkManagerRef.current?.broadcast({
        type: 'cursor_move',
        cursor: {
          userId: networkManagerRef.current?.getUserId() || 'me',
          userName: userNickRef.current.trim() || 'Użytkownik',
          color: toolSettings.pen.color,
          x: Math.round(worldPos.x),
          y: Math.round(worldPos.y),
          lastActive: now,
          isDrawing: true,
        },
      });
    }

    if (autoShapeEnabled && currentTool === 'pen') {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      holdTimerRef.current = window.setTimeout(() => {
        triggerAutoShapeSnap(worldPos);
      }, 500);
    }
  };

  // Pointer Move Handler
  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { screenPos, worldPos } = getCanvasPoint(e);
    const now = Date.now();

    if (e.pointerType === 'pen') {
      lastPenActivityTimeRef.current = now;
    } else if (e.pointerType === 'touch') {
      const isExtremePalm = e.width > 65 || e.height > 65;
      if (isExtremePalm && !boardSettings.palmRejection && isDrawingRef.current) {
        return;
      }
      if (
        boardSettings.palmRejection &&
        (activeDrawingPointerTypeRef.current === 'pen' || now - lastPenActivityTimeRef.current < 80)
      ) {
        return;
      }
      if (activeTouchPointers.current.has(e.pointerId)) {
        activeTouchPointers.current.set(e.pointerId, { pt: screenPos, time: now });
      }
    }

    // Broadcast cursor position (throttled so it never floods MQTT while fast writing)
    const cursorThrottle = isDrawingRef.current ? 110 : 150;
    if (now - lastLaserBroadcastRef.current > cursorThrottle) {
      lastLaserBroadcastRef.current = now;
      networkManagerRef.current?.broadcast({
        type: 'cursor_move',
        cursor: {
          userId: networkManagerRef.current?.getUserId() || 'me',
          userName: userNickRef.current.trim() || 'Użytkownik',
          color: toolSettings.pen.color,
          x: Math.round(worldPos.x),
          y: Math.round(worldPos.y),
          lastActive: now,
          isDrawing: isDrawingRef.current,
        },
      });
    }

    // Right Mouse Button Panning
    if (isRightClickPanning.current && dragStart) {
      const dx = screenPos.x - dragStart.x;
      const dy = screenPos.y - dragStart.y;
      setTransform((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      setDragStart(screenPos);
      return;
    }

    // Multi-touch pinch & pan (only touch pointers, never during pen stroke)
    if (
      e.pointerType === 'touch' &&
      activeTouchPointers.current.size === 2 &&
      initialPinchDist.current !== null &&
      activeDrawingPointerTypeRef.current !== 'pen'
    ) {
      const pts = Array.from(activeTouchPointers.current.values()).map((v) => v.pt);

      // Sprawdź czy palce się przesunęły (odróżnienie gestu powiększania od stuknięcia)
      if (twoFingerStartPos.current) {
        const d1 = Math.hypot(pts[0].x - twoFingerStartPos.current.p1.x, pts[0].y - twoFingerStartPos.current.p1.y);
        const d2 = Math.hypot(pts[1].x - twoFingerStartPos.current.p2.x, pts[1].y - twoFingerStartPos.current.p2.y);
        if (d1 > 15 || d2 > 15) {
          twoFingerMoved.current = true;
        }
      }

      const currentDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const factor = currentDist / initialPinchDist.current;
      const newScale = Math.min(6, Math.max(0.12, initialScale.current * factor));

      const centerScreen = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };

      setTransform((prev) => ({
        scale: newScale,
        x: centerScreen.x - (centerScreen.x - prev.x) * (newScale / prev.scale),
        y: centerScreen.y - (centerScreen.y - prev.y) * (newScale / prev.scale),
      }));
      return;
    }

    // Synchronous tablet finger pan when Palm Rejection is enabled in drawing tools
    if (
      touchPanStartRef.current &&
      touchPanPointerIdRef.current === e.pointerId &&
      boardSettings.palmRejection &&
      e.pointerType === 'touch' &&
      currentTool !== 'select' &&
      activeDrawingPointerTypeRef.current !== 'pen'
    ) {
      const dx = screenPos.x - touchPanStartRef.current.x;
      const dy = screenPos.y - touchPanStartRef.current.y;
      setTransform((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      touchPanStartRef.current = screenPos;
      return;
    }

    // Hand tool / Spacebar / Middle-click pan
    if (dragStart && (isSpacePressed.current || currentTool === 'hand' || e.buttons === 4)) {
      const dx = screenPos.x - dragStart.x;
      const dy = screenPos.y - dragStart.y;
      setTransform((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      setDragStart(screenPos);
      return;
    }

    // Marquee Area Selection Move
    if (isMarqueeSelecting && marqueeBox) {
      setMarqueeBox((prev) => (prev ? { ...prev, current: worldPos } : null));
      return;
    }

    // Rescaling / Free Rotating / Vertex Dragging / Radius Changing (single & multi-object groups)
    if (currentTool === 'select' && selectedElementIds.length > 0 && activeResizeHandle && dragStart && initialBBox) {
      const dx = worldPos.x - dragStart.x;
      const dy = worldPos.y - dragStart.y;
      const isMultiSelect = selectedElementIds.length > 1;

      if (activeResizeHandle === 'rotate') {
        const cx = initialBBox.x + initialBBox.width / 2;
        const cy = initialBBox.y + initialBBox.height / 2;
        const startAng = Math.atan2(dragStart.y - cy, dragStart.x - cx);
        const currAng = Math.atan2(worldPos.y - cy, worldPos.x - cx);
        let deltaDeg = Math.round(((currAng - startAng) * 180) / Math.PI);
        if (e.shiftKey) {
          deltaDeg = Math.round(deltaDeg / 15) * 15;
        }
        const displayDeg = isMultiSelect
          ? ((deltaDeg % 360) + 360) % 360
          : ((((resizedInitialElementsRef.current[0] as any)?.rotation || 0) + deltaDeg) % 360 + 360) % 360;
        setActiveRotationAngle(displayDeg);

        setElements((prev) => {
          const next = prev.map((el) => {
            if (!selectedElementIds.includes(el.id)) return el;
            const initEl = resizedInitialElementsRef.current.find((item) => item.id === el.id) || el;
            return rotateElementAroundCenter(initEl, cx, cy, deltaDeg);
          });
          elementsRef.current = next;
          return next;
        });
        return;
      }

      // Compute transformed group box once for standard resize handles (tl, t, tr, r, br, b, bl, l)
      let newX = initialBBox.x;
      let newY = initialBBox.y;
      let newW = initialBBox.width;
      let newH = initialBBox.height;

      if (activeResizeHandle.includes('r')) newW = Math.max(20, initialBBox.width + dx);
      if (activeResizeHandle.includes('b')) newH = Math.max(20, initialBBox.height + dy);
      if (activeResizeHandle.includes('l')) {
        newW = Math.max(20, initialBBox.width - dx);
        newX = initialBBox.x + initialBBox.width - newW;
      }
      if (activeResizeHandle.includes('t')) {
        newH = Math.max(20, initialBBox.height - dy);
        newY = initialBBox.y + initialBBox.height - newH;
      }

      // Zachowanie proporcji podczas trzymania klawisza Shift
      if (e.shiftKey && initialBBox.width > 0 && initialBBox.height > 0) {
        const minScale = Math.max(20 / initialBBox.width, 20 / initialBBox.height);
        const isCorner =
          (activeResizeHandle.includes('l') || activeResizeHandle.includes('r')) &&
          (activeResizeHandle.includes('t') || activeResizeHandle.includes('b'));

        if (isCorner) {
          const scaleW = newW / initialBBox.width;
          const scaleH = newH / initialBBox.height;
          const uniformScale = Math.max(
            minScale,
            Math.abs(scaleW - 1) >= Math.abs(scaleH - 1) ? scaleW : scaleH
          );
          newW = initialBBox.width * uniformScale;
          newH = initialBBox.height * uniformScale;
          newX = activeResizeHandle.includes('l')
            ? initialBBox.x + initialBBox.width - newW
            : initialBBox.x;
          newY = activeResizeHandle.includes('t')
            ? initialBBox.y + initialBBox.height - newH
            : initialBBox.y;
        } else if (activeResizeHandle === 'l' || activeResizeHandle === 'r') {
          const uniformScale = Math.max(minScale, newW / initialBBox.width);
          newW = initialBBox.width * uniformScale;
          newH = initialBBox.height * uniformScale;
          if (activeResizeHandle === 'l') {
            newX = initialBBox.x + initialBBox.width - newW;
          }
          newY = initialBBox.y + (initialBBox.height - newH) / 2;
        } else if (activeResizeHandle === 't' || activeResizeHandle === 'b') {
          const uniformScale = Math.max(minScale, newH / initialBBox.height);
          newW = initialBBox.width * uniformScale;
          newH = initialBBox.height * uniformScale;
          if (activeResizeHandle === 't') {
            newY = initialBBox.y + initialBBox.height - newH;
          }
          newX = initialBBox.x + (initialBBox.width - newW) / 2;
        }
      }

      const safeInitW = Math.max(1, initialBBox.width);
      const safeInitH = Math.max(1, initialBBox.height);
      const scaleX = newW / safeInitW;
      const scaleY = newH / safeInitH;
      const groupUniformScale = Math.sqrt(scaleX * scaleY);

      setElements((prev) => {
        const next = prev.map((el) => {
          if (!selectedElementIds.includes(el.id)) return el;
          const initEl = resizedInitialElementsRef.current.find((item) => item.id === el.id) || el;

          // Interactive Circle Radius Dragging (single circle)
          if (activeResizeHandle === 'radius' && el.type === 'shape') {
            const cx = initialBBox.x + initialBBox.width / 2;
            const cy = initialBBox.y + initialBBox.height / 2;
            const newRadius = Math.max(8, Math.round(Math.hypot(worldPos.x - cx, worldPos.y - cy)));
            return {
              ...el,
              x: cx - newRadius,
              y: cy - newRadius,
              width: newRadius * 2,
              height: newRadius * 2,
            };
          }

          // Interactive Polygon Vertex / Corner Dragging (single shape)
          if (activeResizeHandle.startsWith('vertex_') && el.type === 'shape') {
            const vIdx = parseInt(activeResizeHandle.split('_')[1], 10);
            const vertices = el.points ? [...el.points] : getShapeVertices(el) ? [...getShapeVertices(el)!] : null;
            if (vertices && vIdx >= 0 && vIdx < vertices.length) {
              vertices[vIdx] = { x: worldPos.x, y: worldPos.y };
              let vMinX = Infinity, vMinY = Infinity, vMaxX = -Infinity, vMaxY = -Infinity;
              for (const p of vertices) {
                if (p.x < vMinX) vMinX = p.x;
                if (p.x > vMaxX) vMaxX = p.x;
                if (p.y < vMinY) vMinY = p.y;
                if (p.y > vMaxY) vMaxY = p.y;
              }
              return {
                ...el,
                points: vertices,
                x: vMinX,
                y: vMinY,
                width: Math.max(10, vMaxX - vMinX),
                height: Math.max(10, vMaxY - vMinY),
              };
            }
          }

          if (initEl.type === 'text' && !isMultiSelect) {
            let tW = initialBBox.width;
            let tH = initialBBox.height;
            if (activeResizeHandle.includes('r')) tW = Math.max(30, initialBBox.width + dx);
            if (activeResizeHandle.includes('l')) tW = Math.max(30, initialBBox.width - dx);
            if (activeResizeHandle.includes('b')) tH = Math.max(20, initialBBox.height + dy);
            if (activeResizeHandle.includes('t')) tH = Math.max(20, initialBBox.height - dy);

            const tScaleW = initialBBox.width > 0 ? tW / initialBBox.width : 1;
            const tScaleH = initialBBox.height > 0 ? tH / initialBBox.height : 1;
            const uniformScale =
              activeResizeHandle === 'l' || activeResizeHandle === 'r'
                ? tScaleW
                : activeResizeHandle === 't' || activeResizeHandle === 'b'
                  ? tScaleH
                  : Math.abs(tScaleW - 1) >= Math.abs(tScaleH - 1)
                    ? tScaleW
                    : tScaleH;
            const nextFontSize = Math.max(10, Math.min(240, initEl.fontSize * uniformScale));
            const dims = measureTextDimensions(initEl.text, nextFontSize, initEl.fontFamily, initEl.bold, initEl.italic);
            const tX = activeResizeHandle.includes('l')
              ? initialBBox.x + initialBBox.width - dims.width
              : initialBBox.x;
            const tY = activeResizeHandle.includes('t')
              ? initialBBox.y + initialBBox.height - dims.height
              : initialBBox.y;

            return {
              ...initEl,
              x: tX,
              y: tY,
              fontSize: nextFontSize,
              width: dims.width,
              height: dims.height,
            };
          }

          if (initEl.type === 'stroke') {
            return {
              ...initEl,
              points: initEl.points.map((p) => ({
                x: newX + (p.x - initialBBox.x) * scaleX,
                y: newY + (p.y - initialBBox.y) * scaleY,
              })),
            };
          }

          if (initEl.type === 'shape') {
            const elNewX = newX + (initEl.x - initialBBox.x) * scaleX;
            const elNewY = newY + (initEl.y - initialBBox.y) * scaleY;
            const elNewW = Math.max(4, initEl.width * scaleX);
            const elNewH = Math.max(4, initEl.height * scaleY);
            const newPoints = initEl.points
              ? initEl.points.map((p) => ({
                  x: newX + (p.x - initialBBox.x) * scaleX,
                  y: newY + (p.y - initialBBox.y) * scaleY,
                }))
              : undefined;
            return {
              ...initEl,
              x: elNewX,
              y: elNewY,
              width: elNewW,
              height: elNewH,
              ...(newPoints ? { points: newPoints } : {}),
            };
          }

          if (initEl.type === 'image') {
            return {
              ...initEl,
              x: newX + (initEl.x - initialBBox.x) * scaleX,
              y: newY + (initEl.y - initialBBox.y) * scaleY,
              width: Math.max(8, initEl.width * scaleX),
              height: Math.max(8, initEl.height * scaleY),
            };
          }

          if (initEl.type === 'text') {
            const nextFontSize = Math.max(8, Math.min(240, initEl.fontSize * groupUniformScale));
            const dims = measureTextDimensions(initEl.text, nextFontSize, initEl.fontFamily, initEl.bold, initEl.italic);
            return {
              ...initEl,
              x: newX + (initEl.x - initialBBox.x) * scaleX,
              y: newY + (initEl.y - initialBBox.y) * scaleY,
              fontSize: nextFontSize,
              width: dims.width,
              height: dims.height,
            };
          }
          return el;
        });
        elementsRef.current = next;
        return next;
      });
      return;
    }

    // Move all selected elements
    // Używamy elementInitialPositions.size lub strokeInitialPoints.size jako fallback
    // gdy React jeszcze nie zaktualizował selectedElementIds (tablet — batching stanu)
    if (currentTool === 'select' && (selectedElementIds.length > 0 || elementInitialPositions.size > 0 || strokeInitialPoints.size > 0) && dragStart && !activeResizeHandle && !isMarqueeSelecting) {
      const totalDx = worldPos.x - dragStart.x;
      const totalDy = worldPos.y - dragStart.y;
      if (totalDx === 0 && totalDy === 0) return;

      setElements((prev) => {
        const next = prev.map((el) => {
          // Sprawdź czy element jest zaznaczony — albo przez selectedElementIds (zaktualizowany)
          // albo przez initPos (gdy React batch jeszcze nie zaktualizował selectedElementIds)
          const isSelected = selectedElementIds.includes(el.id) ||
            elementInitialPositions.has(el.id) ||
            strokeInitialPoints.has(el.id);
          if (!isSelected) return el;

          if (el.type === 'shape' || el.type === 'image' || el.type === 'text') {
            // Use absolute offset from fixed dragStart → no drift
            const initPos = elementInitialPositions.get(el.id);
            if (!initPos) return el;
            const initPoints = strokeInitialPoints.get(el.id);
            return {
              ...el,
              x: initPos.x + totalDx,
              y: initPos.y + totalDy,
              ...(initPoints ? { points: initPoints.map((p) => ({ x: p.x + totalDx, y: p.y + totalDy })) } : {}),
            };
          } else if (el.type === 'stroke') {
            // Use absolute offset from initial snapshot of points → no drift
            const initPoints = strokeInitialPoints.get(el.id);
            if (!initPoints) return el;
            return {
              ...el,
              points: initPoints.map((p) => ({ x: p.x + totalDx, y: p.y + totalDy })),
            };
          }
          return el;
        });
        elementsRef.current = next;
        return next;
      });
      // NOTE: We do NOT update dragStart here — the total dx/dy from the fixed
      // dragStart is what gives us drift-free movement on tablets.
      return;
    }

    // Eraser on drag (Brush Mode vs Stroke Mode)
    if (currentTool === 'eraser' && isDrawingRef.current && activeDrawingPointerIdRef.current === e.pointerId) {
      if (toolSettings.eraser.mode === 'stroke') {
        const hit = elementsRef.current.slice().reverse().find((el) => isPointInsideElement(worldPos, el));
        if (hit) {
          if (strokeEraseActionRef.current) {
            if (!strokeEraseActionRef.current.elements.some((d) => d.id === hit.id)) {
              strokeEraseActionRef.current.elements.push(hit);
            }
          } else {
            const act: { type: 'delete'; elements: CanvasElement[] } = { type: 'delete', elements: [hit] };
            strokeEraseActionRef.current = act;
            pushUndoAction(act);
          }
          const next = elementsRef.current.filter((el) => el.id !== hit.id);
          pushToHistory(next);
          networkManagerRef.current?.broadcast({ type: 'element_delete', id: hit.id });
        }
      } else {
        const prev = lastEraserPointRef.current || worldPos;
        applyBrushEraserSegment(prev, worldPos);
        lastEraserPointRef.current = worldPos;
        currentStrokeRef.current = [worldPos];
      }
      return;
    }

    // Laser pointer drag (batchowane wysyłanie co 40ms, aby nie blokować brokera MQTT)
    if (currentTool === 'laser' && isDrawingRef.current && activeDrawingPointerIdRef.current === e.pointerId) {
      const lastLaser = laserTrailsRef.current[laserTrailsRef.current.length - 1];
      if (lastLaser && !lastLaser.break && Math.hypot(worldPos.x - lastLaser.x, worldPos.y - lastLaser.y) < 2) {
        return;
      }
      const lp: LaserPoint = {
        x: Math.round(worldPos.x * 10) / 10,
        y: Math.round(worldPos.y * 10) / 10,
        timestamp: Date.now(),
        color: toolSettings.laser.color,
        size: toolSettings.laser.size,
        duration: toolSettings.laser.duration,
        userId: networkManagerRef.current?.getUserId() || 'me',
      };
      laserTrailsRef.current.push(lp);
      pendingLaserBatchRef.current.push(lp);

      if (!laserBatchTimerRef.current) {
        laserBatchTimerRef.current = window.setTimeout(() => {
          if (pendingLaserBatchRef.current.length > 0) {
            networkManagerRef.current?.broadcast({
              type: 'laser_stroke',
              points: pendingLaserBatchRef.current,
            });
            pendingLaserBatchRef.current = [];
          }
          laserBatchTimerRef.current = null;
        }, 40);
      }
      return;
    }

    // Interaktywna modyfikacja dopasowanego kształtu — TYLKO gdy aktywny wskaźnik trzyma kształt (nigdy po puszczeniu!)
    if (isAdjustingSnappedShapeRef.current && snappedShapeRef.current && activeDrawingPointerIdRef.current === e.pointerId) {
      const currentSnap = snappedShapeRef.current;
      const activeIdx = activeSnappedVertexIndexRef.current ?? 1;

      if (currentSnap.shapeType === 'line' || currentSnap.shapeType === 'arrow' || currentSnap.shapeType === 'double_arrow') {
        const pts =
          currentSnap.points && currentSnap.points.length >= 2
            ? currentSnap.points
            : [
                { x: currentSnap.x, y: currentSnap.y },
                { x: currentSnap.x + currentSnap.width, y: currentSnap.y + currentSnap.height },
              ];

        let p0: Point;
        let p1: Point;
        if (activeIdx === 0) {
          p0 = { x: Math.round(worldPos.x * 10) / 10, y: Math.round(worldPos.y * 10) / 10 };
          p1 = pts[1];
        } else {
          p0 = pts[0];
          p1 = { x: Math.round(worldPos.x * 10) / 10, y: Math.round(worldPos.y * 10) / 10 };
        }
        const newMinX = Math.min(p0.x, p1.x);
        const newMinY = Math.min(p0.y, p1.y);
        const newWidth = Math.max(1, Math.abs(p1.x - p0.x));
        const newHeight = Math.max(1, Math.abs(p1.y - p0.y));
        updateSnappedShape((prev) =>
          prev
            ? {
                ...prev,
                x: newMinX,
                y: newMinY,
                width: newWidth,
                height: newHeight,
                points: [p0, p1],
              }
            : null
        );
        return;
      }

      if (currentSnap.shapeType === 'circle') {
        const cx = currentSnap.points?.[0]?.x ?? currentSnap.x + currentSnap.width / 2;
        const cy = currentSnap.points?.[0]?.y ?? currentSnap.y + currentSnap.height / 2;
        if (activeIdx === 1) {
          const dx = worldPos.x - cx;
          const dy = worldPos.y - cy;
          const newRadius = Math.max(8, Math.round(Math.hypot(dx, dy)));
          const ang = Math.atan2(dy, dx);
          updateSnappedShape((prev) =>
            prev
              ? {
                  ...prev,
                  x: cx - newRadius,
                  y: cy - newRadius,
                  width: newRadius * 2,
                  height: newRadius * 2,
                  points: [
                    { x: cx, y: cy },
                    { x: cx + newRadius * Math.cos(ang), y: cy + newRadius * Math.sin(ang) },
                  ],
                }
              : null
          );
        } else if (activeIdx === 0) {
          const r = currentSnap.width / 2;
          const prevRim = currentSnap.points?.[1] ?? { x: cx + r, y: cy };
          const dx = worldPos.x - cx;
          const dy = worldPos.y - cy;
          updateSnappedShape((prev) =>
            prev
              ? {
                  ...prev,
                  x: worldPos.x - r,
                  y: worldPos.y - r,
                  points: [
                    { x: worldPos.x, y: worldPos.y },
                    { x: prevRim.x + dx, y: prevRim.y + dy },
                  ],
                }
              : null
          );
        }
        return;
      }

      if (currentSnap.shapeType === 'ellipse') {
        const cx = currentSnap.x + currentSnap.width / 2;
        const cy = currentSnap.y + currentSnap.height / 2;
        if (activeIdx === 0 || activeIdx === 2) {
          const newRy = Math.max(8, Math.round(Math.abs(worldPos.y - cy)));
          updateSnappedShape((prev) =>
            prev ? { ...prev, y: cy - newRy, height: newRy * 2 } : null
          );
        } else if (activeIdx === 1 || activeIdx === 3) {
          const newRx = Math.max(8, Math.round(Math.abs(worldPos.x - cx)));
          updateSnappedShape((prev) =>
            prev ? { ...prev, x: cx - newRx, width: newRx * 2 } : null
          );
        } else if (activeIdx === 4) {
          updateSnappedShape((prev) =>
            prev
              ? {
                  ...prev,
                  x: worldPos.x - prev.width / 2,
                  y: worldPos.y - prev.height / 2,
                }
              : null
          );
        }
        return;
      }

      if (
        currentSnap.shapeType === 'star' ||
        currentSnap.shapeType === 'heart' ||
        currentSnap.shapeType === 'speech_bubble'
      ) {
        const left = currentSnap.x;
        const top = currentSnap.y;
        const right = currentSnap.x + currentSnap.width;
        const bottom = currentSnap.y + currentSnap.height;
        let newX = left;
        let newY = top;
        let newW = currentSnap.width;
        let newH = currentSnap.height;
        if (activeIdx === 0) {
          newX = Math.min(worldPos.x, right - 16);
          newY = Math.min(worldPos.y, bottom - 16);
          newW = right - newX;
          newH = bottom - newY;
        } else if (activeIdx === 1) {
          newY = Math.min(worldPos.y, bottom - 16);
          newW = Math.max(16, worldPos.x - left);
          newH = bottom - newY;
        } else if (activeIdx === 2) {
          newW = Math.max(16, worldPos.x - left);
          newH = Math.max(16, worldPos.y - top);
        } else if (activeIdx === 3) {
          newX = Math.min(worldPos.x, right - 16);
          newW = right - newX;
          newH = Math.max(16, worldPos.y - top);
        }
        updateSnappedShape((prev) =>
          prev ? { ...prev, x: newX, y: newY, width: newW, height: newH } : null
        );
        return;
      }

      // Trójkąt / Czworokąt / Wielokąt
      const vertices = getShapeVertices(currentSnap);
      if (vertices && vertices.length >= 3) {
        const nextVertices = vertices.map((v, i) =>
          i === activeIdx ? { x: Math.round(worldPos.x), y: Math.round(worldPos.y) } : { ...v }
        );
        let minX = Infinity,
          minY = Infinity,
          maxX = -Infinity,
          maxY = -Infinity;
        for (const v of nextVertices) {
          if (v.x < minX) minX = v.x;
          if (v.x > maxX) maxX = v.x;
          if (v.y < minY) minY = v.y;
          if (v.y > maxY) maxY = v.y;
        }
        updateSnappedShape((prev) =>
          prev
            ? {
                ...prev,
                x: minX,
                y: minY,
                width: Math.max(1, maxX - minX),
                height: Math.max(1, maxY - minY),
                points: nextVertices,
              }
            : null
        );
        return;
      }
    }

    // Freehand stroke / shape drawing (synchronous ref + coalesced stylus points)
    if (isDrawingRef.current && activeDrawingPointerIdRef.current === e.pointerId) {
      const canvas = canvasRef.current;
      const rect = canvas?.getBoundingClientRect();
      const nativeEv = e.nativeEvent;
      const coalesced =
        typeof nativeEv.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : [];
      const samples = coalesced.length > 0 ? coalesced : [nativeEv];
      const minStep = Math.min(1.0, Math.max(0.4, 0.7 / Math.max(0.5, transform.scale)));
      const pts = currentStrokeRef.current;
      let latestWorld = worldPos;

      for (const sample of samples) {
        const sx = rect ? sample.clientX - rect.left : sample.clientX;
        const sy = rect ? sample.clientY - rect.top : sample.clientY;
        const wp = screenToWorld(sx, sy, transform);
        latestWorld = wp;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(wp.x - last.x, wp.y - last.y) >= minStep) {
          pts.push({
            x: Math.round(wp.x * 10) / 10,
            y: Math.round(wp.y * 10) / 10,
          });
        }
      }

      if (autoShapeEnabled && (activeDrawingToolRef.current || currentTool) === 'pen') {
        if (lastAnchorRef.current) {
          const distFromAnchor = Math.hypot(latestWorld.x - lastAnchorRef.current.x, latestWorld.y - lastAnchorRef.current.y);
          if (distFromAnchor > 6) {
            lastAnchorRef.current = latestWorld;
            if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
            holdTimerRef.current = window.setTimeout(() => {
              triggerAutoShapeSnap(latestWorld);
            }, 500);
          }
        } else {
          lastAnchorRef.current = latestWorld;
        }
      }
    }
  };

  // Pointer Up Handler
  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch (err) {}

    if (e.pointerType === 'pen') {
      lastPenActivityTimeRef.current = Date.now();
    }

    // Wykrywanie dwukrotnego stuknięcia dwoma palcami (Two-finger double-tap to undo - styl Procreate)
    if (e.pointerType === 'touch' && activeTouchPointers.current.size === 2) {
      const duration = Date.now() - twoFingerDownTime.current;
      if (!twoFingerMoved.current && duration < 320) {
        const now = Date.now();
        if (now - lastTwoFingerTapTime.current < 450) {
          handleUndo();
          showToastRef.current('↩️ Cofnięto (gest 2 palców)');
          lastTwoFingerTapTime.current = 0;
        } else {
          lastTwoFingerTapTime.current = now;
        }
      }
    }

    if (e.pointerType === 'touch') {
      activeTouchPointers.current.delete(e.pointerId);
      if (activeTouchPointers.current.size < 2) {
        initialPinchDist.current = null;
      }
      if (touchPanPointerIdRef.current === e.pointerId) {
        touchPanStartRef.current = null;
        touchPanPointerIdRef.current = null;
      }
    }

    // Critical pointer isolation: stray palm/touch lift NEVER interrupts an active stylus stroke
    if (isDrawingRef.current && activeDrawingPointerIdRef.current !== null && e.pointerId !== activeDrawingPointerIdRef.current) {
      return;
    }

    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    lastAnchorRef.current = null;

    if (isRightClickPanning.current) {
      isRightClickPanning.current = false;
      setDragStart(null);
      return;
    }

    // Marquee Area Selection Finished
    if (isMarqueeSelecting && marqueeBox) {
      const liveElements = elementsRef.current;
      const selected = liveElements.filter((el) => isElementInsideBox(el, marqueeBox.start, marqueeBox.current));
      setSelectedElementIds(expandSelectionWithGroups(selected.map((el) => el.id), liveElements));
      setIsMarqueeSelecting(false);
      setMarqueeBox(null);
      return;
    }

    setDragStart(null);
    setElementInitialPositions(new Map());
    setStrokeInitialPoints(new Map());
    setActiveResizeHandle(null);
    setInitialBBox(null);
    setActiveRotationAngle(null);

    // Sprawdź czy nastąpiło przesunięcie zaznaczonych elementów
    if (draggedInitialElementsRef.current.length > 0) {
      const beforeList = draggedInitialElementsRef.current;
      draggedInitialElementsRef.current = [];
      const movedIds = new Set(beforeList.map((e) => e.id));
      const afterList = elementsRef.current.filter((e) => movedIds.has(e.id));
      const hasChanged = beforeList.some((b) => {
        const a = afterList.find((el) => el.id === b.id);
        if (!a) return false;
        if ((a as any).x !== (b as any).x || (a as any).y !== (b as any).y) return true;
        if (a.type === 'stroke' && b.type === 'stroke') {
          if (a.points.length !== b.points.length) return true;
          if (a.points[0]?.x !== b.points[0]?.x || a.points[0]?.y !== b.points[0]?.y) return true;
        }
        return false;
      });
      if (hasChanged && afterList.length > 0) {
        pushUndoAction({ type: 'modify', before: beforeList, after: afterList });
      }
    }

    // Sprawdź czy nastąpiła modyfikacja przez uchwyt (skalowanie / obrót / promień)
    if (resizedInitialElementsRef.current.length > 0) {
      const beforeList = resizedInitialElementsRef.current;
      resizedInitialElementsRef.current = [];
      const resizedIds = new Set(beforeList.map((e) => e.id));
      const afterList = elementsRef.current.filter((e) => resizedIds.has(e.id));
      const hasChanged = beforeList.some((b) => {
        const a = afterList.find((el) => el.id === b.id);
        if (!a) return false;
        if (a.type === 'stroke' && b.type === 'stroke') {
          if (a.points.length !== b.points.length) return true;
          return a.points.some((pt, idx) => pt.x !== b.points[idx]?.x || pt.y !== b.points[idx]?.y);
        }
        return (
          (a as any).x !== (b as any).x ||
          (a as any).y !== (b as any).y ||
          (a as any).width !== (b as any).width ||
          (a as any).height !== (b as any).height ||
          (a as any).rotation !== (b as any).rotation ||
          (a as any).fontSize !== (b as any).fontSize
        );
      });
      if (hasChanged && afterList.length > 0) {
        pushUndoAction({ type: 'modify', before: beforeList, after: afterList });
      }
    }

    // If we were dragging selected elements, broadcast their new positions
    if (currentTool === 'select' && selectedElementIds.length > 0) {
      // Broadcast each selected element's updated state
      for (const id of selectedElementIds) {
        const updated = elementsRef.current.find((e) => e.id === id);
        if (updated) {
          networkManagerRef.current?.broadcast({ type: 'element_update', element: updated });
        }
      }
    }

    // KRYTYCZNE: natychmiast przerwij przeciąganie dopasowanego kształtu przy puszczeniu rysika/myszy,
    // ale zostaw tryb edycji (widoczne uchwyty) aż do kliknięcia w puste pole lub przycisku Gotowe
    if (isAdjustingSnappedShapeRef.current) {
      isAdjustingSnappedShapeRef.current = false;
      activeSnappedVertexIndexRef.current = null;
      snappedInitialShapeRef.current = null;
      snapStartPointerRef.current = null;
      isDrawingRef.current = false;
      currentStrokeRef.current = [];
      activeDrawingPointerIdRef.current = null;
      activeDrawingPointerTypeRef.current = null;
      activeDrawingToolRef.current = null;
      return;
    }

    // Obsługa zakończenia gumkowania (zarówno gumka całych linii jak i dzielący pędzel)
    if (currentTool === 'eraser' || strokeEraseActionRef.current !== null || eraserBeforeElementsRef.current !== null) {
      if (toolSettings.eraser.mode === 'stroke') {
        strokeEraseActionRef.current = null;
        deletedInGestureRef.current = [];
      } else if (eraserBeforeElementsRef.current !== null) {
        if (erasedImageIdsRef.current.size > 0) {
          const finalList: CanvasElement[] = [];
          let imagesSplit = false;
          for (const el of elementsRef.current) {
            if (el.type === 'image' && erasedImageIdsRef.current.has(el.id)) {
              const canvas = imageCacheRef.current.get(el.id);
              if (canvas instanceof HTMLCanvasElement) {
                const pieces = splitErasedImageIntoComponents(el, canvas, imageCacheRef.current);
                finalList.push(...pieces);
                imagesSplit = true;
              } else {
                finalList.push(el);
              }
            } else {
              finalList.push(el);
            }
          }
          if (imagesSplit) {
            elementsRef.current = finalList;
            setElements(finalList);
          }
        }

        const before = eraserBeforeElementsRef.current;
        const after = elementsRef.current;
        const afterIds = new Set(after.map((el) => el.id));
        const beforeIds = new Set(before.map((el) => el.id));
        const removed = before.filter((el) => !afterIds.has(el.id));
        const added = after.filter((el) => !beforeIds.has(el.id));

        if (removed.length > 0 || added.length > 0) {
          pushUndoAction({ type: 'replace', removed, added });
          for (const r of removed) {
            networkManagerRef.current?.broadcast({ type: 'element_delete', id: r.id });
          }
          for (const a of added) {
            networkManagerRef.current?.broadcast({ type: 'element_add', element: a });
          }
        }
      }
      lastEraserPointRef.current = null;
      eraserBeforeElementsRef.current = null;
      erasedImageIdsRef.current.clear();
      isDrawingRef.current = false;
      currentStrokeRef.current = [];
      activeDrawingPointerIdRef.current = null;
      activeDrawingPointerTypeRef.current = null;
      activeDrawingToolRef.current = null;
      return;
    }

    if (!isDrawingRef.current) return;

    const { worldPos } = getCanvasPoint(e);
    const drawTool = activeDrawingToolRef.current || currentTool;
    const now = Date.now();

    if (now - lastLaserBroadcastRef.current > 100) {
      lastLaserBroadcastRef.current = now;
      networkManagerRef.current?.broadcast({
        type: 'cursor_move',
        cursor: {
          userId: networkManagerRef.current?.getUserId() || 'me',
          userName: userNickRef.current.trim() || 'Użytkownik',
          color: toolSettings.pen.color,
          x: Math.round(worldPos.x),
          y: Math.round(worldPos.y),
          lastActive: now,
          isDrawing: false,
        },
      });
    }

    // Zakończenie pociągnięcia lasera i wypchnięcie ostatniej paczki punktów
    if (pendingLaserBatchRef.current.length > 0) {
      if (laserBatchTimerRef.current) {
        clearTimeout(laserBatchTimerRef.current);
        laserBatchTimerRef.current = null;
      }
      networkManagerRef.current?.broadcast({
        type: 'laser_stroke',
        points: pendingLaserBatchRef.current,
      });
      pendingLaserBatchRef.current = [];
    }

    if (drawTool === 'pen' || drawTool === 'highlighter' || drawTool === 'shape') {
      commitActiveStroke(worldPos);
      return;
    }

    isDrawingRef.current = false;
    currentStrokeRef.current = [];
    activeDrawingPointerIdRef.current = null;
    activeDrawingPointerTypeRef.current = null;
    activeDrawingToolRef.current = null;
  };

  // PC Wheel Zoom
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const zoomFactor = e.deltaY < 0 ? 1.15 : 0.87;
    const newScale = Math.min(6, Math.max(0.12, transform.scale * zoomFactor));

    const mouseX = e.clientX;
    const mouseY = e.clientY;

    setTransform((prev) => ({
      scale: newScale,
      x: mouseX - (mouseX - prev.x) * (newScale / prev.scale),
      y: mouseY - (mouseY - prev.y) * (newScale / prev.scale),
    }));
  };

  // Zoom buttons
  const handleZoomIn = () => {
    setTransform((prev) => {
      const newScale = Math.min(6, prev.scale * 1.25);
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      return {
        scale: newScale,
        x: cx - (cx - prev.x) * (newScale / prev.scale),
        y: cy - (cy - prev.y) * (newScale / prev.scale),
      };
    });
  };

  const handleZoomOut = () => {
    setTransform((prev) => {
      const newScale = Math.max(0.12, prev.scale * 0.8);
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      return {
        scale: newScale,
        x: cx - (cx - prev.x) * (newScale / prev.scale),
        y: cy - (cy - prev.y) * (newScale / prev.scale),
      };
    });
  };

  const handleResetZoom = () => {
    setTransform({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      scale: 1,
    });
  };

  // Powrót na środek tablicy (wyśrodkowanie na elementach lub środku 0,0)
  const handleRecenterBoard = () => {
    if (elements.length > 0) {
      const bbox = getCombinedBBox(elements);
      if (bbox) {
        const targetWorldX = (bbox.minX + bbox.maxX) / 2;
        const targetWorldY = (bbox.minY + bbox.maxY) / 2;
        setTransform((prev) => ({
          ...prev,
          x: window.innerWidth / 2 - targetWorldX * prev.scale,
          y: window.innerHeight / 2 - targetWorldY * prev.scale,
        }));
        showToastRef.current('🎯 Wyśrodkowano widok na elementach tablicy');
        return;
      }
    }
    setTransform({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      scale: 1,
    });
    showToastRef.current('🎯 Powrót na środek tablicy (0, 0)');
  };

  // Opcja dla Hosta: Pełne odświeżenie i zsynchronizowanie całej tablicy dla wszystkich
  const handleHostForceRefresh = () => {
    imageCacheRef.current.clear();
    clearPixelCache();
    if (networkManagerRef.current) {
      networkManagerRef.current.broadcast({ type: 'force_refresh_images' });
      networkManagerRef.current.broadcast({
        type: 'force_refresh_all',
        elements: elementsRef.current,
        settings: boardSettingsRef.current,
      });
      networkManagerRef.current.broadcast({
        type: 'board_sync',
        elements: elementsRef.current,
        settings: boardSettingsRef.current,
      });
    }
    showToastRef.current('🔄 Wymuszono pełne odświeżenie i zsynchronizowanie tablicy u wszystkich!');
  };

  // Opcja dla uczestnika: Pobierz aktualny stan tablicy z lobby jeśli czegoś nie widać
  const handleGuestRequestSync = () => {
    imageCacheRef.current.clear();
    clearPixelCache();
    networkManagerRef.current?.ensureConnection(boardSettingsRef.current.roomCode);
    networkManagerRef.current?.requestSync();
    showToastRef.current('🔄 Pobieranie aktualnego stanu tablicy z lobby...');
  };

  // Transformation actions on all selected elements
  const handleDuplicateSelected = () => {
    if (selectedElementIds.length === 0) return;
    const offset = 30;
    const clonedList: CanvasElement[] = [];
    const groupIdMap = new Map<string, string>();
    const mapGroupId = (oldGroupId?: string): string | undefined => {
      if (!oldGroupId) return undefined;
      let nextG = groupIdMap.get(oldGroupId);
      if (!nextG) {
        nextG = 'grp_' + Math.random().toString(36).substring(2, 9);
        groupIdMap.set(oldGroupId, nextG);
      }
      return nextG;
    };

    for (const id of selectedElementIds) {
      const target = elementsRef.current.find((el) => el.id === id);
      if (!target) continue;
      const newGroupId = mapGroupId(target.groupId);

      if (target.type === 'shape') {
        clonedList.push({
          ...target,
          id: 'shape_' + Math.random().toString(36).substring(2, 9),
          groupId: newGroupId,
          x: target.x + offset,
          y: target.y + offset,
          points: target.points ? target.points.map((p) => ({ x: p.x + offset, y: p.y + offset })) : undefined,
        });
      } else if (target.type === 'image') {
        const clonedImg: ImageElement = {
          ...target,
          id: 'img_' + Math.random().toString(36).substring(2, 9),
          groupId: newGroupId,
          x: target.x + offset,
          y: target.y + offset,
        };
        if (imageCacheRef.current.has(target.id)) {
          imageCacheRef.current.set(clonedImg.id, imageCacheRef.current.get(target.id)!);
        }
        clonedList.push(clonedImg);
      } else if (target.type === 'text') {
        clonedList.push({
          ...target,
          id: 'text_' + Math.random().toString(36).substring(2, 9),
          groupId: newGroupId,
          x: target.x + offset,
          y: target.y + offset,
        });
      } else {
        clonedList.push({
          ...target,
          id: 'stroke_' + Math.random().toString(36).substring(2, 9),
          groupId: newGroupId,
          points: target.points.map((p) => ({ x: p.x + offset, y: p.y + offset })),
        });
      }
    }

    if (clonedList.length === 0) return;
    pushUndoAction({ type: 'add', elements: clonedList });
    pushToHistory([...elementsRef.current, ...clonedList]);
    setSelectedElementIds(clonedList.map((c) => c.id));
    for (const clone of clonedList) {
      networkManagerRef.current?.broadcast({ type: 'element_add', element: clone });
    }
  };

  const handleRotateSelected = () => {
    if (selectedElementIds.length === 0) return;
    const liveElements = elementsRef.current;
    const selected = liveElements.filter((el) => selectedElementIds.includes(el.id));
    const combinedBBox = getCombinedBBox(selected);
    if (!combinedBBox) return;

    const cx = (combinedBBox.minX + combinedBBox.maxX) / 2;
    const cy = (combinedBBox.minY + combinedBBox.maxY) / 2;
    const before = selected.map((el) => JSON.parse(JSON.stringify(el)));
    const updated = liveElements.map((el) => {
      if (!selectedElementIds.includes(el.id)) return el;
      return rotateElementAroundCenter(el, cx, cy, 90);
    });
    const after = updated.filter((el) => selectedElementIds.includes(el.id));
    pushUndoAction({ type: 'modify', before, after });
    elementsRef.current = updated;
    setElements(updated);
    for (const el of after) {
      networkManagerRef.current?.broadcast({ type: 'element_update', element: el });
    }
  };

  const handleGroupSelected = () => {
    if (selectedElementIds.length < 2) return;
    const liveElements = elementsRef.current;
    const selected = liveElements.filter((el) => selectedElementIds.includes(el.id));
    if (selected.length < 2) return;

    const newGroupId = 'grp_' + Math.random().toString(36).substring(2, 9);
    const before = selected.map((el) => JSON.parse(JSON.stringify(el)));
    const updated = liveElements.map((el) =>
      selectedElementIds.includes(el.id) ? { ...el, groupId: newGroupId } : el
    );
    const after = updated.filter((el) => selectedElementIds.includes(el.id));
    pushUndoAction({ type: 'modify', before, after });
    elementsRef.current = updated;
    setElements(updated);
    for (const el of after) {
      networkManagerRef.current?.broadcast({ type: 'element_update', element: el });
    }
    showToastRef.current(`🔗 Zgrupowano ${after.length} obiektów w jeden`);
  };

  const handleUngroupSelected = () => {
    if (selectedElementIds.length === 0) return;
    const liveElements = elementsRef.current;
    const selectedWithGroup = liveElements.filter(
      (el) => selectedElementIds.includes(el.id) && !!el.groupId
    );
    if (selectedWithGroup.length === 0) return;

    const before = selectedWithGroup.map((el) => JSON.parse(JSON.stringify(el)));
    const updated = liveElements.map((el) => {
      if (!selectedElementIds.includes(el.id) || !el.groupId) return el;
      const { groupId: _removed, ...rest } = el;
      return rest as CanvasElement;
    });
    const afterIds = new Set(selectedWithGroup.map((el) => el.id));
    const after = updated.filter((el) => afterIds.has(el.id));
    pushUndoAction({ type: 'modify', before, after });
    elementsRef.current = updated;
    setElements(updated);
    for (const el of after) {
      networkManagerRef.current?.broadcast({ type: 'element_update', element: el });
    }
    showToastRef.current('🔓 Rozgrupowano zaznaczone obiekty');
  };

  const handleDeleteSelected = () => {
    if (selectedElementIds.length === 0) return;
    const toDelete = elements.filter((el) => selectedElementIds.includes(el.id));
    if (toDelete.length === 0) return;
    pushUndoAction({ type: 'delete', elements: toDelete });
    const next = elements.filter((el) => !selectedElementIds.includes(el.id));
    pushToHistory(next);
    for (const id of selectedElementIds) {
      networkManagerRef.current?.broadcast({ type: 'element_delete', id });
    }
    setSelectedElementIds([]);
  };

  const handleBringToFront = () => {
    if (selectedElementIds.length === 0) return;
    const unselected = elements.filter((el) => !selectedElementIds.includes(el.id));
    const selected = elements.filter((el) => selectedElementIds.includes(el.id));
    const next = [...unselected, ...selected];
    pushUndoAction({
      type: 'modify',
      before: elements.map((e) => JSON.parse(JSON.stringify(e))),
      after: next.map((e) => JSON.parse(JSON.stringify(e))),
    });
    pushToHistory(next);
    networkManagerRef.current?.broadcast({
      type: 'board_sync',
      elements: next,
      settings: boardSettings,
    });
  };

  const handleSendToBack = () => {
    if (selectedElementIds.length === 0) return;
    const unselected = elements.filter((el) => !selectedElementIds.includes(el.id));
    const selected = elements.filter((el) => selectedElementIds.includes(el.id));
    const next = [...selected, ...unselected];
    pushUndoAction({
      type: 'modify',
      before: elements.map((e) => JSON.parse(JSON.stringify(e))),
      after: next.map((e) => JSON.parse(JSON.stringify(e))),
    });
    pushToHistory(next);
    networkManagerRef.current?.broadcast({
      type: 'board_sync',
      elements: next,
      settings: boardSettings,
    });
  };

  const handleSetCircleRadius = (newRadius: number) => {
    if (selectedElementIds.length === 0) return;
    const targetId = selectedElementIds[0];
    const target = elements.find((el) => el.id === targetId);
    if (!target || target.type !== 'shape' || target.shapeType !== 'circle') return;

    const cx = target.x + target.width / 2;
    const cy = target.y + target.height / 2;
    const r = Math.max(5, Math.min(5000, newRadius));
    const updated: ShapeElement = {
      ...target,
      x: cx - r,
      y: cy - r,
      width: r * 2,
      height: r * 2,
    };
    pushUndoAction({ type: 'modify', before: [JSON.parse(JSON.stringify(target))], after: [updated] });
    pushToHistory(elements.map((e) => (e.id === targetId ? updated : e)));
    networkManagerRef.current?.broadcast({ type: 'element_update', element: updated });
  };

  const handleUpdateSelectedColor = (newColor: string) => {
    if (selectedElementIds.length === 0) return;
    const beforeList: CanvasElement[] = [];
    const afterList: CanvasElement[] = [];
    const nextElements = elements.map((el) => {
      if (!selectedElementIds.includes(el.id) || el.type === 'image') return el;
      beforeList.push(JSON.parse(JSON.stringify(el)));
      const updated = { ...el, color: newColor };
      afterList.push(updated);
      return updated;
    });
    if (afterList.length === 0) return;
    pushUndoAction({ type: 'modify', before: beforeList, after: afterList });
    pushToHistory(nextElements);
    afterList.forEach((el) => {
      networkManagerRef.current?.broadcast({ type: 'element_update', element: el });
    });
  };

  // Universal high-definition image loader (minimum 720p HD)
  // Handles native mobile camera formats, EXIF, and prevents WebRTC disconnects
  const handleImageUpload = async (file: File) => {
    if (!file) return;
    try {
      showToastRef.current('Wczytywanie zdjęcia...');
      let sourceWidth = 0;
      let sourceHeight = 0;
      let drawSource: CanvasImageSource | null = null;
      let cleanup: (() => void) | null = null;

      // 1. Try native createImageBitmap (fastest, hardware GPU decoded, handles orientation & mobile formats)
      if (typeof createImageBitmap !== 'undefined') {
        try {
          const bitmap = await createImageBitmap(file);
          sourceWidth = bitmap.width;
          sourceHeight = bitmap.height;
          drawSource = bitmap;
          cleanup = () => {
            try {
              bitmap.close();
            } catch (e) {}
          };
        } catch (bitmapErr) {
          console.warn('createImageBitmap fallback', bitmapErr);
        }
      }

      // 2. Fallback to FileReader + HTMLImageElement if createImageBitmap is unavailable or fails on mobile camera
      if (!drawSource) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error('Błąd odczytu pliku przez FileReader'));
          reader.readAsDataURL(file);
        });

        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = (e) => reject(e);
          image.src = dataUrl;
        });
        sourceWidth = img.naturalWidth || 600;
        sourceHeight = img.naturalHeight || 400;
        drawSource = img;
      }

      // Target HD 720p resolution (up to 1280px on longest edge)
      const targetMaxDim = 1280;
      let renderW = sourceWidth;
      let renderH = sourceHeight;
      if (renderW > targetMaxDim || renderH > targetMaxDim) {
        if (renderW > renderH) {
          renderH = Math.max(1, Math.round((renderH / renderW) * targetMaxDim));
          renderW = targetMaxDim;
        } else {
          renderW = Math.max(1, Math.round((renderW / renderH) * targetMaxDim));
          renderH = targetMaxDim;
        }
      }

      const hdCanvas = document.createElement('canvas');
      hdCanvas.width = renderW;
      hdCanvas.height = renderH;
      const hdCtx = hdCanvas.getContext('2d');
      if (!hdCtx) {
        if (cleanup) cleanup();
        return;
      }

      hdCtx.imageSmoothingEnabled = true;
      hdCtx.imageSmoothingQuality = 'high';
      hdCtx.drawImage(drawSource, 0, 0, renderW, renderH);

      if (cleanup) cleanup();

      // Optimize JPEG quality for 720p:
      // High visual quality (0.76). If base64 length exceeds 95,000 chars (~70KB),
      // adaptively steps down to ensure zero WebRTC buffer overflows.
      let quality = 0.76;
      let compressedData = hdCanvas.toDataURL('image/jpeg', quality);
      while (compressedData.length > 95000 && quality > 0.40) {
        quality -= 0.08;
        compressedData = hdCanvas.toDataURL('image/jpeg', quality);
      }
      if (!compressedData || compressedData.length < 50) {
        compressedData = hdCanvas.toDataURL('image/png');
      }

      // Display dimensions na tablicy (proporcjonalne i wygodne do manipulacji)
      const displayW = Math.min(500, Math.max(200, sourceWidth > 500 ? 500 : sourceWidth));
      const displayH = Math.round((displayW / sourceWidth) * sourceHeight);
      const center = screenToWorld(window.innerWidth / 2, window.innerHeight / 2, transform);

      const myId = networkManagerRef.current?.getUserId() || 'me';
      const imgElement: ImageElement = {
        id: 'img_' + Math.random().toString(36).substring(2, 9),
        type: 'image',
        x: center.x - displayW / 2,
        y: center.y - displayH / 2,
        width: displayW,
        height: displayH,
        src: compressedData,
        aspectRatio: sourceWidth / sourceHeight,
        rotation: 0,
        timestamp: Date.now(),
        userId: myId,
      };

      registerMyCreatedElement(imgElement);

      // 1. Zapisz w pamięci natywny canvas z wyrenderowanym obrazem (natychmiastowe wyświetlenie na tablecie bez dekodowania base64)
      imageCacheRef.current.set(imgElement.id, hdCanvas as any);

      // 2. Dodaj element do tablicy lokalnie
      const nextWithImg = [...elementsRef.current.filter((e) => e.id !== imgElement.id), imgElement];
      pushToHistory(nextWithImg);
      setSelectedElementIds([imgElement.id]);
      autoReturnToPenFromSelectRef.current = true;
      setCurrentTool('select');

      // 3. Upewnij się, że połączenie WebRTC jest aktywne i natychmiast rozgłoś do lobby (jeśli w lobby),
      // albo natychmiast utrwal w trybie Solo (IndexedDB), aby zdjęcie nie zniknęło po resecie strony
      if (isInLobby) {
        networkManagerRef.current?.ensureConnection(boardSettings.roomCode);
        networkManagerRef.current?.broadcast({ type: 'element_add', element: imgElement });
      } else {
        void saveSoloBoard({
          elements: nextWithImg,
          boardSettings: {
            backgroundColor: boardSettingsRef.current.backgroundColor,
            gridType: boardSettingsRef.current.gridType,
            gridSize: boardSettingsRef.current.gridSize,
          },
          savedAt: Date.now(),
        });
      }

      showToastRef.current('✅ Zdjęcie HD dodane!');
    } catch (err) {
      console.error('Error handling image upload', err);
      showToastRef.current('❌ Nie udało się wczytać wybranego zdjęcia.');
    }
  };

  const handleClearCanvas = () => {
    if (elements.length === 0) return;
    if (confirm('Czy na pewno chcesz wyczyścić całą tablicę?')) {
      pushUndoAction({ type: 'clear', previousElements: elements });
      elementsRef.current = [];
      setElements([]);
      setSelectedElementIds([]);
      if (isInLobby) {
        networkManagerRef.current?.broadcast({
          type: 'board_sync',
          elements: [],
          settings: boardSettings,
        });
      } else {
        void saveSoloBoard({
          elements: [],
          boardSettings: {
            backgroundColor: boardSettingsRef.current.backgroundColor,
            gridType: boardSettingsRef.current.gridType,
            gridSize: boardSettingsRef.current.gridSize,
          },
          savedAt: Date.now(),
        });
      }
    }
  };

  const handleExportPNG = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${boardSettings.title || 'tablica'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleExportSVG = () => {
    let svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${window.innerWidth}" height="${window.innerHeight}">\n`;
    svgContent += `<rect width="100%" height="100%" fill="${boardSettings.backgroundColor}" />\n`;
    svgContent += `<g transform="translate(${transform.x}, ${transform.y}) scale(${transform.scale})">\n`;

    for (const el of elements) {
      if (el.type === 'stroke') {
        const d = el.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        const strokeColor = el.tool === 'eraser' ? boardSettings.backgroundColor : el.color;
        svgContent += `<path d="${d}" fill="none" stroke="${strokeColor}" stroke-width="${el.size}" stroke-linecap="round" stroke-linejoin="round" opacity="${el.opacity || 1}" />\n`;
      } else if (el.type === 'shape') {
        if (el.shapeType === 'rectangle') {
          svgContent += `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" fill="none" stroke="${el.color}" stroke-width="${el.strokeWidth}" />\n`;
        } else if (el.shapeType === 'circle' || el.shapeType === 'ellipse') {
          svgContent += `<ellipse cx="${el.x + el.width / 2}" cy="${el.y + el.height / 2}" rx="${el.width / 2}" ry="${el.height / 2}" fill="none" stroke="${el.color}" stroke-width="${el.strokeWidth}" />\n`;
        } else {
          const { polylines } = shapeToPolylines(el);
          for (const poly of polylines) {
            if (poly.length < 2) continue;
            const d = poly.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
            svgContent += `<path d="${d}" fill="none" stroke="${el.color}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />\n`;
          }
        }
      } else if (el.type === 'text') {
        const lines = el.text.split('\n');
        const lineHeight = el.fontSize * 1.35;
        const escapeXml = (s: string) =>
          s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const tspans = lines
          .map((line, idx) => `<tspan x="${el.x + 6}" y="${el.y + 3 + el.fontSize + idx * lineHeight}">${escapeXml(line)}</tspan>`)
          .join('');
        svgContent += `<text fill="${el.color}" font-size="${el.fontSize}" font-weight="${el.bold ? 'bold' : 'normal'}" font-style="${el.italic ? 'italic' : 'normal'}">${tspans}</text>\n`;
      }
    }

    svgContent += `</g>\n</svg>`;

    const blob = new Blob([svgContent], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${boardSettings.title || 'tablica'}.svg`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJSON = () => {
    const data = {
      version: 2,
      settings: boardSettings,
      elements: elements,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${boardSettings.title || 'tablica'}-projekt.json`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJSON = (importedElements: CanvasElement[]) => {
    pushToHistory(importedElements);
    networkManagerRef.current?.broadcast({
      type: 'board_sync',
      elements: importedElements,
      settings: boardSettings,
    });
  };

  const handlePasswordSubmit = (password: string) => {
    const targetCode = pendingJoinCodeRef.current || boardSettingsRef.current.roomCode;
    setIsCheckingPassword(true);
    setPasswordErrorMessage('');
    if (networkManagerRef.current?.isActiveForRoom(targetCode)) {
      networkManagerRef.current.submitPassword(password);
    } else {
      initNetworking(targetCode, password, false);
    }
  };

  const handlePlotGraphOnBoard = (payload: BoardPlotPayload) => {
    if (!payload.curves || payload.curves.length === 0) {
      showToastRef.current('Brak widocznych wykresów do narysowania');
      return;
    }

    const cx = (window.innerWidth / 2 - transform.x) / transform.scale;
    const cy = (window.innerHeight / 2 - transform.y) / transform.scale;
    const size = Math.round(360 / transform.scale);
    const x0 = cx - size / 2;
    const y0 = cy - size / 2;

    const gridColor = boardSettings.backgroundColor === '#ffffff' || boardSettings.backgroundColor === '#f8fafc'
      ? '#475569'
      : '#cbd5e1';

    const graphShape: ShapeElement = {
      id: 'shape_' + Math.random().toString(36).substring(2, 9),
      type: 'shape',
      shapeType: 'function_graph',
      x: x0,
      y: y0,
      width: size,
      height: size,
      color: gridColor,
      strokeWidth: Math.max(1.5, 2 / transform.scale),
      graphCurves: payload.curves,
      timestamp: Date.now(),
      userId: networkManagerRef.current?.getUserId(),
    };

    registerMyCreatedElement(graphShape);
    pushUndoAction({ type: 'add', elements: [graphShape] });
    pushToHistory([...elementsRef.current, graphShape]);
    if (isInLobby) {
      networkManagerRef.current?.broadcast({ type: 'element_add', element: graphShape });
    }

    // Zamknij kalkulator, przełącz na Zaznaczanie i zaznacz wykres z układem jako jeden obiekt
    setIsCalculatorOpen(false);
    autoReturnToPenFromSelectRef.current = false;
    setCurrentTool('select');
    setActiveResizeHandle(null);
    setSelectedElementIds([graphShape.id]);
    showToastRef.current(`📈 Wrysowano: ${payload.toastLabel}`);
  };

  const updateToolSetting = <T extends keyof ToolSettings>(tool: T, settings: Partial<ToolSettings[T]>) => {
    setToolSettings((prev) => ({
      ...prev,
      [tool]: {
        ...prev[tool],
        ...settings,
      },
    }));
    if (tool === 'text' && editingTextRef.current) {
      const textUpdates = settings as Partial<ToolSettings['text']>;
      setEditingText((prev) => (prev ? { ...prev, ...textUpdates } : null));
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const worldPos = screenToWorld(e.clientX - rect.left, e.clientY - rect.top, transform);
    const hitText = elementsRef.current
      .slice()
      .reverse()
      .find((el): el is TextElement => el.type === 'text' && isPointInsideElement(worldPos, el));
    if (hitText) {
      commitEditingText();
      setSelectedElementIds([]);
      setActiveResizeHandle(null);
      setCurrentTool('text');
      setEditingText({
        id: hitText.id,
        x: hitText.x,
        y: hitText.y,
        value: hitText.text,
        color: hitText.color,
        fontSize: hitText.fontSize,
        fontFamily: hitText.fontFamily,
        bold: hitText.bold,
        italic: hitText.italic,
        rotation: hitText.rotation,
      });
      try {
        textAreaRef.current?.focus({ preventScroll: true });
      } catch {
        textAreaRef.current?.focus();
      }
    }
  };

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      style={{ position: 'relative', width: '100vw', height: '100dvh', overflow: 'hidden' }}
    >
      <canvas
        ref={canvasRef}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={(e) => {
          if (isDrawingRef.current && activeDrawingPointerIdRef.current === e.pointerId) {
            const { worldPos } = getCanvasPoint(e);
            commitActiveStroke(worldPos);
          }
        }}
        onDoubleClick={handleCanvasDoubleClick}
        onWheel={handleWheel}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          cursor:
            isRightClickPanning.current || currentTool === 'hand' || isSpacePressed.current
              ? 'grab'
              : activeResizeHandle
              ? 'crosshair'
              : currentTool === 'text'
              ? 'text'
              : currentTool === 'laser'
              ? 'crosshair'
              : currentTool === 'eraser'
              ? 'crosshair'
              : isMarqueeSelecting
              ? 'crosshair'
              : 'crosshair',
          touchAction: 'none',
        }}
      />

      {/* Always-mounted Inline Keyboard Text Editor Overlay (ensures mobile OS keyboard opens synchronously on tap) */}
      {(() => {
        const isEd = !!editingText;
        const screenPos = editingText ? worldToScreen(editingText.x, editingText.y, transform) : { x: -9999, y: -9999 };
        const dims = editingText
          ? measureTextDimensions(
              editingText.value,
              editingText.fontSize,
              editingText.fontFamily,
              editingText.bold,
              editingText.italic
            )
          : { width: 140, height: 36 };
        const scaledFontSize = (editingText?.fontSize ?? 24) * transform.scale;
        const effectiveFontSize = isTouchDevice ? Math.max(16, scaledFontSize) : scaledFontSize;
        const scaledWidth = Math.max(140, dims.width * transform.scale + 24);
        const scaledHeight = Math.max(effectiveFontSize * 1.45 + 10, dims.height * transform.scale + 6);
        return (
          <div
            style={{
              position: 'absolute',
              left: isEd ? screenPos.x : -9999,
              top: isEd ? screenPos.y : -9999,
              zIndex: 45,
              opacity: isEd ? 1 : 0,
              pointerEvents: isEd ? 'auto' : 'none',
              transform: editingText?.rotation ? `rotate(${editingText.rotation}deg)` : undefined,
              transformOrigin: 'center center',
            }}
          >
            <textarea
              ref={textAreaRef}
              value={editingText?.value ?? ''}
              tabIndex={isEd ? 0 : -1}
              aria-hidden={!isEd}
              inputMode="text"
              autoComplete="off"
              placeholder="Wpisz tekst..."
              onChange={(e) => {
                const val = e.target.value;
                setEditingText((prev) => (prev ? { ...prev, value: val } : null));
              }}
              onKeyDown={(e) => {
                if (!editingTextRef.current) return;
                if (e.key === 'Escape') {
                  e.preventDefault();
                  commitEditingText();
                } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  commitEditingText();
                }
              }}
              style={{
                minWidth: scaledWidth,
                width: scaledWidth,
                minHeight: scaledHeight,
                height: scaledHeight,
                padding: `${3 * transform.scale}px ${6 * transform.scale}px`,
                margin: 0,
                background: 'rgba(15, 23, 42, 0.14)',
                border: '1.5px dashed #38bdf8',
                borderRadius: 6,
                outline: 'none',
                resize: 'none',
                overflow: 'hidden',
                whiteSpace: 'pre',
                color: editingText?.color ?? '#0f172a',
                fontSize: `${effectiveFontSize}px`,
                lineHeight: 1.35,
                fontFamily: resolveTextFontStack(editingText?.fontFamily ?? 'sans'),
                fontWeight: editingText?.bold ? 'bold' : 'normal',
                fontStyle: editingText?.italic ? 'italic' : 'normal',
                boxSizing: 'border-box',
              }}
            />
            {isEd && (
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <button
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={commitEditingText}
                  style={{
                    background: '#0ea5e9',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '3px 10px',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
                  }}
                  title="Zatwierdź tekst (Ctrl+Enter lub kliknij obok)"
                >
                  Gotowe ✓
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* Rotation Angle Tooltip */}
      {activeRotationAngle !== null && (
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            top: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '6px 14px',
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 700,
            color: '#38bdf8',
            zIndex: 50,
          }}
        >
          Kąt obrotu: {activeRotationAngle}°
        </div>
      )}

      {snappedShape && (
        <div
          className="glass-panel"
          style={{
            position: 'absolute',
            top: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '8px 18px',
            borderRadius: 24,
            background: 'rgba(15, 23, 42, 0.94)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            boxShadow: '0 8px 32px rgba(0,0,0,0.45)',
            zIndex: 60,
            color: '#f8fafc',
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: '#38bdf8' }}>
            <span>📐</span> Edycja wierzchołków
          </span>
          <span style={{ color: '#475569' }}>|</span>
          <span style={{ color: '#cbd5e1', fontSize: 12 }}>
            Przeciągnij wierzchołki lub stuknij obok
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              finalizeCurrentSnappedShape();
            }}
            style={{
              padding: '5px 14px',
              background: '#0284c7',
              color: '#ffffff',
              borderRadius: 16,
              border: 'none',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              boxShadow: '0 2px 8px rgba(2, 132, 199, 0.4)',
            }}
          >
            Gotowe ✓
          </button>
        </div>
      )}

      {(() => {
        const activeSelected =
          currentTool === 'select' ? elements.filter((e) => selectedElementIds.includes(e.id)) : [];
        const isGroupSelected =
          activeSelected.length > 1 &&
          !!activeSelected[0]?.groupId &&
          activeSelected.every((e) => e.groupId === activeSelected[0].groupId);
        const canGroup = activeSelected.length >= 2 && !isGroupSelected;
        const canUngroup = activeSelected.some((e) => !!e.groupId);

        return (
          <Toolbar
            currentTool={currentTool}
            currentShape={currentShape}
            toolSettings={toolSettings}
            autoShapeEnabled={autoShapeEnabled}
            scale={transform.scale}
            canUndo={undoRevision >= 0 && (undoStackRef.current.length > 0 || elements.length > 0)}
            canRedo={undoRevision >= 0 && redoStackRef.current.length > 0}
            boardSettings={boardSettings}
            connectedCount={connectedCount}
            selectedElementId={currentTool === 'select' && selectedElementIds.length > 0 ? selectedElementIds[0] : null}
            selectedElement={currentTool === 'select' && selectedElementIds.length === 1 ? elements.find((e) => e.id === selectedElementIds[0]) || null : null}
            selectedCount={currentTool === 'select' ? selectedElementIds.length : 0}
            isGroupSelected={isGroupSelected}
            canGroup={canGroup}
            canUngroup={canUngroup}
            isTouchDevice={isTouchDevice}
            onToolChange={(tool) => {
              commitEditingText();
              autoReturnToPenFromSelectRef.current = false;
              if (snappedShape) finalizeCurrentSnappedShape();
              if (tool !== 'select') {
                setSelectedElementIds([]);
                setActiveResizeHandle(null);
              }
              setCurrentTool(tool);
            }}
            onShapeChange={setCurrentShape}
            onUpdateToolSetting={updateToolSetting}
            onToggleAutoShape={() => setAutoShapeEnabled((prev) => !prev)}
            onTogglePalmRejection={() =>
              setBoardSettings((prev) => ({ ...prev, palmRejection: !prev.palmRejection }))
            }
            onUndo={handleUndo}
            onRedo={handleRedo}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onResetZoom={handleResetZoom}
            onRecenterBoard={handleRecenterBoard}
            isInLobby={isInLobby}
            isHost={isInLobby && connectionStatus === 'host'}
            onHostForceRefresh={handleHostForceRefresh}
            onGuestRequestSync={handleGuestRequestSync}
            onImageUpload={handleImageUpload}
            onClearCanvas={handleClearCanvas}
            onOpenShareModal={() => setIsShareModalOpen(true)}
            onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
            onOpenAboutModal={() => setIsAboutModalOpen(true)}
            onDuplicateSelected={handleDuplicateSelected}
            onRotateSelected={handleRotateSelected}
            onGroupSelected={handleGroupSelected}
            onUngroupSelected={handleUngroupSelected}
            onDeleteSelected={handleDeleteSelected}
            onBringToFront={handleBringToFront}
            onSendToBack={handleSendToBack}
            onUpdateCircleRadius={handleSetCircleRadius}
            onUpdateSelectedColor={handleUpdateSelectedColor}
            isCalculatorOpen={isCalculatorOpen}
            onToggleCalculator={() => setIsCalculatorOpen((p) => !p)}
          />
        );
      })()}

      <CalculatorWindow
        isOpen={isCalculatorOpen}
        onClose={() => setIsCalculatorOpen(false)}
        onPlotGraphOnBoard={handlePlotGraphOnBoard}
      />

      {isInLobby && (
        <OffscreenIndicators
          remoteCursors={remoteCursors}
          transform={transform}
          myUserId={networkManagerRef.current?.getUserId() || 'me'}
          onNavigateTo={(wx, wy, name) => {
            setTransform((prev) => ({
              ...prev,
              x: window.innerWidth / 2 - wx * prev.scale,
              y: window.innerHeight / 2 - wy * prev.scale,
            }));
            showToastRef.current(`📍 Przeniesiono do: ${name}`);
          }}
        />
      )}

      <ShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        boardSettings={boardSettings}
        onUpdateSettings={(newSettings) => {
          if (isInLobby && connectionStatus !== 'host') return;
          setBoardSettings((prev) => ({ ...prev, ...newSettings }));
          if (isInLobby) {
            networkManagerRef.current?.broadcast({
              type: 'board_settings_update',
              settings: newSettings,
            });
          }
        }}
        isInLobby={isInLobby}
        connectedCount={connectedCount}
        connectionStatus={connectionStatus}
        userNick={userNick}
        onSaveUserNick={handleSaveUserNick}
        onJoinRoomByCode={handleJoinRoomByCode}
        isJoiningLobby={isJoiningLobby}
        joinErrorMessage={joinErrorMessage}
        onClearJoinError={() => setJoinErrorMessage('')}
        onReconnect={() => initNetworking(boardSettings.roomCode)}
        onLeaveLobby={handleLeaveLobby}
        onCreateNewLobby={handleCreateNewLobby}
        onHostForceRefresh={handleHostForceRefresh}
        onGuestRequestSync={handleGuestRequestSync}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        boardSettings={boardSettings}
        isInLobby={isInLobby}
        isHost={isInLobby && connectionStatus === 'host'}
        onUpdateSettings={(newSettings) => {
          if (isInLobby && connectionStatus !== 'host') {
            if (newSettings.palmRejection !== undefined) {
              setBoardSettings((prev) => ({ ...prev, palmRejection: newSettings.palmRejection! }));
            }
            return;
          }
          setBoardSettings((prev) => ({ ...prev, ...newSettings }));
          if (isInLobby) {
            const sharedUpdate: Partial<BoardSettings> = {};
            if (newSettings.backgroundColor !== undefined) sharedUpdate.backgroundColor = newSettings.backgroundColor;
            if (newSettings.gridType !== undefined) sharedUpdate.gridType = newSettings.gridType;
            if (newSettings.gridSize !== undefined) sharedUpdate.gridSize = newSettings.gridSize;
            if (newSettings.title !== undefined) sharedUpdate.title = newSettings.title;
            if (Object.keys(sharedUpdate).length > 0) {
              networkManagerRef.current?.broadcast({
                type: 'board_settings_update',
                settings: sharedUpdate,
              });
            }
          }
        }}
        onExportPNG={handleExportPNG}
        onExportSVG={handleExportSVG}
        onExportJSON={handleExportJSON}
        onImportJSON={handleImportJSON}
        isTouchDevice={isTouchDevice}
      />

      <AboutModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
      />

      <PasswordPromptModal
        isOpen={isPasswordModalOpen}
        errorMessage={passwordErrorMessage}
        isChecking={isCheckingPassword}
        onSubmit={handlePasswordSubmit}
        onCancel={handleLeaveLobby}
      />

      {/* Toast Notification (góra ekranu, zwięzły czas wyświetlania) */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: 'max(64px, calc(env(safe-area-inset-top) + 56px))',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(15, 23, 42, 0.9)',
            color: '#f8fafc',
            padding: '8px 18px',
            borderRadius: '999px',
            fontSize: '13px',
            fontWeight: 500,
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
            zIndex: 9999,
            pointerEvents: 'none',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            maxWidth: '90vw',
            textAlign: 'center',
            animation: 'toastSlideDown 0.18s ease-out',
          }}
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};

export default App;
