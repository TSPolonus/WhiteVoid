import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Calculator,
  X,
  Copy,
  Check,
  History,
  Sparkles,
  Delete,
  TrendingUp,
  Wrench,
  Equal,
  GripHorizontal,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  evaluateExpression,
  solveSingleVariableEquation,
  solveEquationSystem,
  analyzeFunction,
  primeFactorization,
  gcdWithSteps,
  simplifyFractionPair,
  formatNumber,
  type AngleMode,
} from '../utils/mathEngine';
import { MathFormulaEditor, type MathFormulaEditorHandle } from './MathFormulaEditor';

interface CalculatorWindowProps {
  isOpen: boolean;
  onClose: () => void;
  onPlotFunctionOnBoard?: (
    samples: { x: number; y: number }[],
    xMin: number,
    xMax: number,
    label: string
  ) => void;
}

type CalcMode = 'basic' | 'scientific';
type SciTab = 'calc' | 'equations' | 'function' | 'tools';

interface HistoryEntry {
  expr: string;
  result: string;
  fraction: string | null;
}

export const CalculatorWindow: React.FC<CalculatorWindowProps> = ({
  isOpen,
  onClose,
  onPlotFunctionOnBoard,
}) => {
  const [mode, setMode] = useState<CalcMode>('basic');
  const [sciTab, setSciTab] = useState<SciTab>('calc');

  // Pozycja i rozmiar pływającego okna
  const [rect, setRect] = useState(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const w = Math.min(320, vw - 24);
    const h = Math.min(470, vh - 110);
    return {
      x: Math.max(12, vw - w - 24),
      y: Math.max(64, Math.min(90, vh - h - 20)),
      width: w,
      height: h,
    };
  });

  // Dopasuj rozmiar po przełączeniu Prosty <-> Naukowy oraz po zmianie rozmiaru okna przeglądarki
  const handleModeChange = (nextMode: CalcMode) => {
    setMode(nextMode);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setRect((prev) => {
      const targetW =
        nextMode === 'scientific'
          ? Math.min(Math.max(prev.width, 460), vw - 20)
          : Math.min(330, vw - 20);
      const targetH =
        nextMode === 'scientific'
          ? Math.min(Math.max(prev.height, 590), vh - 80)
          : Math.min(475, vh - 80);
      return {
        x: Math.max(8, Math.min(prev.x, vw - targetW - 8)),
        y: Math.max(56, Math.min(prev.y, vh - targetH - 8)),
        width: targetW,
        height: targetH,
      };
    });
  };

  useEffect(() => {
    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setRect((prev) => {
        const w = Math.min(prev.width, vw - 16);
        const h = Math.min(prev.height, vh - 64);
        return {
          x: Math.max(8, Math.min(prev.x, vw - w - 8)),
          y: Math.max(56, Math.min(prev.y, vh - h - 8)),
          width: w,
          height: h,
        };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Obsługa przeciągania i zmiany rozmiaru okna
  const dragStateRef = useRef<{
    kind: 'move' | 'resize-br' | 'resize-r' | 'resize-b' | 'resize-l';
    startX: number;
    startY: number;
    origRect: { x: number; y: number; width: number; height: number };
  } | null>(null);

  const beginDragOrResize = (
    e: React.PointerEvent<HTMLElement>,
    kind: 'move' | 'resize-br' | 'resize-r' | 'resize-b' | 'resize-l'
  ) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      origRect: { ...rect },
    };
  };

  const handleDragOrResizeMove = (e: React.PointerEvent<HTMLElement>) => {
    const ds = dragStateRef.current;
    if (!ds) return;
    e.stopPropagation();
    const dx = e.clientX - ds.startX;
    const dy = e.clientY - ds.startY;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minW = mode === 'scientific' ? Math.min(340, vw - 16) : 275;
    const minH = mode === 'scientific' ? Math.min(440, vh - 64) : 360;
    const maxW = vw - 16;
    const maxH = vh - 64;

    if (ds.kind === 'move') {
      const nextX = Math.max(8, Math.min(vw - ds.origRect.width - 8, ds.origRect.x + dx));
      const nextY = Math.max(8, Math.min(vh - 52, ds.origRect.y + dy));
      setRect((prev) => ({ ...prev, x: nextX, y: nextY }));
      return;
    }

    let { x, y, width, height } = ds.origRect;
    if (ds.kind === 'resize-br' || ds.kind === 'resize-r') {
      width = Math.max(minW, Math.min(maxW - x, ds.origRect.width + dx));
    }
    if (ds.kind === 'resize-br' || ds.kind === 'resize-b') {
      height = Math.max(minH, Math.min(maxH - y, ds.origRect.height + dy));
    }
    if (ds.kind === 'resize-l') {
      const maxExpand = ds.origRect.x + ds.origRect.width - 8;
      const desiredW = Math.max(minW, Math.min(maxExpand, ds.origRect.width - dx));
      x = ds.origRect.x + ds.origRect.width - desiredW;
      width = desiredW;
    }
    setRect({ x, y, width, height });
  };

  const endDragOrResize = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragStateRef.current) return;
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    dragStateRef.current = null;
  };

  // ==================== STAN KALKULATORA PROSTEGO ====================
  const [basicDisplay, setBasicDisplay] = useState<string>('0');
  const [basicPrevExpr, setBasicPrevExpr] = useState<string>('');
  const [basicAcc, setBasicAcc] = useState<number | null>(null);
  const [basicOp, setBasicOp] = useState<string | null>(null);
  const [basicFreshInput, setBasicFreshInput] = useState<boolean>(true);
  const [memory, setMemory] = useState<number>(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const copyValue = (text: string, id: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1400);
  };

  const computeBasicPair = (a: number, b: number, op: string): number => {
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? NaN : a / b;
      default: return b;
    }
  };

  const handleBasicDigit = (d: string) => {
    if (basicDisplay === 'Błąd') {
      setBasicDisplay(d === ',' ? '0,' : d);
      setBasicFreshInput(false);
      return;
    }
    if (basicFreshInput) {
      setBasicDisplay(d === ',' ? '0,' : d);
      setBasicFreshInput(false);
    } else {
      if (d === ',' && basicDisplay.includes(',')) return;
      if (basicDisplay === '0' && d !== ',') {
        setBasicDisplay(d);
      } else if (basicDisplay.length < 18) {
        setBasicDisplay(basicDisplay + d);
      }
    }
  };

  const basicNumericVal = () => Number(basicDisplay.replace(',', '.'));

  const handleBasicOperator = (op: string) => {
    const cur = basicNumericVal();
    if (Number.isNaN(cur)) {
      setBasicDisplay('0');
      setBasicAcc(0);
      setBasicOp(op);
      setBasicFreshInput(true);
      return;
    }
    const opSymbol = op === '*' ? '×' : op === '/' ? '÷' : op === '-' ? '−' : '+';
    if (basicAcc !== null && basicOp && !basicFreshInput) {
      const next = computeBasicPair(basicAcc, cur, basicOp);
      if (Number.isNaN(next)) {
        setBasicDisplay('Błąd');
        setBasicAcc(null);
        setBasicOp(null);
        setBasicPrevExpr('');
        setBasicFreshInput(true);
        return;
      }
      const nextStr = formatNumber(next).replace('.', ',');
      setBasicDisplay(nextStr);
      setBasicAcc(next);
      setBasicPrevExpr(`${nextStr} ${opSymbol}`);
    } else {
      setBasicAcc(cur);
      setBasicPrevExpr(`${basicDisplay} ${opSymbol}`);
    }
    setBasicOp(op);
    setBasicFreshInput(true);
  };

  const handleBasicEquals = () => {
    if (basicAcc === null || !basicOp) return;
    const cur = basicNumericVal();
    const res = computeBasicPair(basicAcc, cur, basicOp);
    const opSymbol = basicOp === '*' ? '×' : basicOp === '/' ? '÷' : basicOp === '-' ? '−' : '+';
    const exprLabel = `${formatNumber(basicAcc).replace('.', ',')} ${opSymbol} ${basicDisplay}`;
    if (Number.isNaN(res)) {
      setBasicDisplay('Błąd');
      setBasicPrevExpr(`${exprLabel} =`);
    } else {
      const resStr = formatNumber(res).replace('.', ',');
      setBasicDisplay(resStr);
      setBasicPrevExpr(`${exprLabel} =`);
      setHistory((prev) => [{ expr: exprLabel, result: formatNumber(res), fraction: null }, ...prev].slice(0, 20));
    }
    setBasicAcc(null);
    setBasicOp(null);
    setBasicFreshInput(true);
  };

  const handleBasicPercent = () => {
    const cur = basicNumericVal();
    if (Number.isNaN(cur)) return;
    const val = basicAcc !== null && (basicOp === '+' || basicOp === '-')
      ? (basicAcc * cur) / 100
      : cur / 100;
    setBasicDisplay(formatNumber(val).replace('.', ','));
    setBasicFreshInput(false);
  };

  const handleBasicToggleSign = () => {
    if (basicDisplay === '0' || basicDisplay === 'Błąd') return;
    setBasicDisplay(basicDisplay.startsWith('-') ? basicDisplay.slice(1) : '-' + basicDisplay);
  };

  const handleBasicBackspace = () => {
    if (basicFreshInput || basicDisplay === 'Błąd') {
      setBasicDisplay('0');
      setBasicFreshInput(true);
      return;
    }
    if (basicDisplay.length <= 1 || (basicDisplay.length === 2 && basicDisplay.startsWith('-'))) {
      setBasicDisplay('0');
      setBasicFreshInput(true);
    } else {
      setBasicDisplay(basicDisplay.slice(0, -1));
    }
  };

  const handleBasicClear = () => {
    setBasicDisplay('0');
    setBasicPrevExpr('');
    setBasicAcc(null);
    setBasicOp(null);
    setBasicFreshInput(true);
  };

  // ==================== STAN KALKULATORA NAUKOWEGO ====================
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG');
  const [secondFn, setSecondFn] = useState<boolean>(false);
  const [preferFraction, setPreferFraction] = useState<boolean>(false);
  const [showSteps, setShowSteps] = useState<boolean>(false);
  const [sciExpr, setSciExpr] = useState<string>('2*sin(30) + sqrt(16)');
  const [sciHasEmpty, setSciHasEmpty] = useState<boolean>(false);
  const [ans, setAns] = useState<number>(0);
  const sciEditorRef = useRef<MathFormulaEditorHandle>(null);

  const handleSciEditorChange = useCallback((serialized: string, hasEmpty: boolean) => {
    setSciExpr(serialized);
    setSciHasEmpty(hasEmpty);
  }, []);

  const liveSciEval = useMemo(() => {
    if (!sciExpr.trim() || sciHasEmpty) return null;
    return evaluateExpression(sciExpr, { angleMode, ans });
  }, [sciExpr, sciHasEmpty, angleMode, ans]);

  const insertSciText = (snippet: string, cursorBack = 0) => {
    sciEditorRef.current?.insertText(snippet, cursorBack);
  };

  const commitSciEval = () => {
    if (sciHasEmpty || !sciExpr.trim()) return;
    const res = evaluateExpression(sciExpr, { angleMode, ans });
    if (!res.error && Number.isFinite(res.value)) {
      setAns(res.value);
      setHistory((prev) =>
        [{ expr: sciExpr, result: res.formatted, fraction: res.fraction }, ...prev].slice(0, 20)
      );
    }
  };

  // ==================== STAN ZAKŁADKI RÓWNANIA ====================
  const [eqMode, setEqMode] = useState<'single' | 'system'>('single');
  const [singleEqInput, setSingleEqInput] = useState<string>('2x^2 - 5x + 2 = 0');
  const [singleEqHasEmpty, setSingleEqHasEmpty] = useState<boolean>(false);
  const eqEditorRef = useRef<MathFormulaEditorHandle>(null);

  const handleEqEditorChange = useCallback((serialized: string, hasEmpty: boolean) => {
    setSingleEqInput(serialized);
    setSingleEqHasEmpty(hasEmpty);
  }, []);

  const [systemEquations, setSystemEquations] = useState<string[]>([
    '2x + y = 5',
    'x - y = 1',
  ]);
  const [activeSysIdx, setActiveSysIdx] = useState<number>(0);
  const sysInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const singleEqSolution = useMemo(() => {
    if (singleEqHasEmpty) {
      return {
        title: 'Równanie',
        steps: [],
        answer: '',
        roots: [],
        error: 'Uzupełnij wszystkie puste pola □ w równaniu',
      };
    }
    return solveSingleVariableEquation(singleEqInput, angleMode);
  }, [singleEqInput, singleEqHasEmpty, angleMode]);

  const systemSolution = useMemo(
    () => solveEquationSystem(systemEquations, angleMode),
    [systemEquations, angleMode]
  );

  const insertIntoSystemRow = (snippet: string) => {
    const idx = Math.max(0, Math.min(systemEquations.length - 1, activeSysIdx));
    const el = sysInputRefs.current[idx];
    const currentVal = systemEquations[idx] || '';
    const start = el?.selectionStart ?? currentVal.length;
    const end = el?.selectionEnd ?? currentVal.length;
    const nextVal = currentVal.slice(0, start) + snippet + currentVal.slice(end);
    setSystemEquations((prev) => prev.map((row, rIdx) => (rIdx === idx ? nextVal : row)));
    window.requestAnimationFrame(() => {
      const target = sysInputRefs.current[idx];
      if (target) {
        const pos = start + snippet.length;
        target.focus();
        target.setSelectionRange(pos, pos);
      }
    });
  };

  // ==================== STAN ZAKŁADKI FUNKCJE f(x) ====================
  const [funcExpr, setFuncExpr] = useState<string>('x^2 - 4');
  const [funcHasEmpty, setFuncHasEmpty] = useState<boolean>(false);
  const [funcX0, setFuncX0] = useState<string>('2');
  const [funcMin, setFuncMin] = useState<string>('-5');
  const [funcMax, setFuncMax] = useState<string>('5');
  const funcEditorRef = useRef<MathFormulaEditorHandle>(null);

  const handleFuncEditorChange = useCallback((serialized: string, hasEmpty: boolean) => {
    setFuncExpr(serialized);
    setFuncHasEmpty(hasEmpty);
  }, []);

  const funcAnalysis = useMemo(() => {
    const x0 = Number(funcX0) || 0;
    const xMin = Number(funcMin);
    const xMax = Number(funcMax);
    if (funcHasEmpty) {
      return {
        samples: [],
        yAtX0: null,
        derivativeAtX0: null,
        integral: null,
        roots: [],
        minPoint: null,
        maxPoint: null,
        error: 'Uzupełnij puste pola □ we wzorze funkcji',
      };
    }
    return analyzeFunction(
      funcExpr,
      x0,
      Number.isFinite(xMin) ? xMin : -5,
      Number.isFinite(xMax) ? xMax : 5,
      angleMode
    );
  }, [funcExpr, funcHasEmpty, funcX0, funcMin, funcMax, angleMode]);

  // ==================== STAN ZAKŁADKI NARZĘDZIA ====================
  const [factorInput, setFactorInput] = useState<string>('360');
  const [gcdA, setGcdA] = useState<string>('48');
  const [gcdB, setGcdB] = useState<string>('18');
  const [fracNum, setFracNum] = useState<string>('36');
  const [fracDen, setFracDen] = useState<string>('48');
  const [baseDec, setBaseDec] = useState<string>('42');

  const factorRes = useMemo(() => primeFactorization(Number(factorInput)), [factorInput]);
  const gcdRes = useMemo(() => gcdWithSteps(Number(gcdA), Number(gcdB)), [gcdA, gcdB]);
  const fracRes = useMemo(() => simplifyFractionPair(Number(fracNum), Number(fracDen)), [fracNum, fracDen]);

  const baseValues = useMemo(() => {
    const n = parseInt(baseDec, 10);
    if (Number.isNaN(n)) return { bin: '-', oct: '-', dec: '-', hex: '-' };
    return {
      dec: String(n),
      bin: (n >>> 0).toString(2),
      oct: (n >>> 0).toString(8),
      hex: (n >>> 0).toString(16).toUpperCase(),
    };
  }, [baseDec]);

  const handleBaseChange = (val: string, radix: 2 | 8 | 10 | 16) => {
    const cleaned = val.trim();
    if (!cleaned) {
      setBaseDec('');
      return;
    }
    const parsed = parseInt(cleaned, radix);
    if (!Number.isNaN(parsed)) {
      setBaseDec(String(parsed));
    }
  };

  if (!isOpen) return null;

  // Pomocniczy render wykresu SVG w zakładce Funkcje
  const renderFunctionSvg = () => {
    const samples = funcAnalysis.samples.filter((s) => Number.isFinite(s.y) && Math.abs(s.y) < 1e5);
    const xMin = Number(funcMin);
    const xMax = Number(funcMax);
    if (samples.length < 2 || !Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) {
      return (
        <div style={{ height: 135, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 12 }}>
          Brak poprawnych punktów do narysowania wykresu
        </div>
      );
    }

    const ys = samples.map((s) => s.y);
    let yMin = Math.min(...ys, -1);
    let yMax = Math.max(...ys, 1);
    if (Math.abs(yMax - yMin) < 1e-6) {
      yMin -= 2;
      yMax += 2;
    }
    const yPad = (yMax - yMin) * 0.12;
    yMin -= yPad;
    yMax += yPad;

    const W = 380;
    const H = 145;
    const mapX = (x: number) => ((x - xMin) / (xMax - xMin)) * W;
    const mapY = (y: number) => H - ((y - yMin) / (yMax - yMin)) * H;

    const axisX0 = mapX(0);
    const axisY0 = mapY(0);

    // Dziel ścieżkę przy dużych skokach (np. asymptoty tan(x))
    const pathParts: string[] = [];
    let drawing = false;
    let prevMapY = 0;
    for (const pt of funcAnalysis.samples) {
      if (!Number.isFinite(pt.y) || Math.abs(pt.y) > 1e4) {
        drawing = false;
        continue;
      }
      const px = mapX(pt.x);
      const py = mapY(pt.y);
      if (!drawing || Math.abs(py - prevMapY) > H * 0.85) {
        pathParts.push(`M ${px.toFixed(1)} ${py.toFixed(1)}`);
        drawing = true;
      } else {
        pathParts.push(`L ${px.toFixed(1)} ${py.toFixed(1)}`);
      }
      prevMapY = py;
    }

    return (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{
          width: '100%',
          height: 145,
          background: 'rgba(2, 6, 23, 0.72)',
          borderRadius: 10,
          border: '1px solid rgba(255,255,255,0.1)',
          display: 'block',
        }}
      >
        {/* Siatka tła */}
        <line x1={0} y1={H * 0.25} x2={W} y2={H * 0.25} stroke="rgba(255,255,255,0.06)" />
        <line x1={0} y1={H * 0.5} x2={W} y2={H * 0.5} stroke="rgba(255,255,255,0.06)" />
        <line x1={0} y1={H * 0.75} x2={W} y2={H * 0.75} stroke="rgba(255,255,255,0.06)" />
        <line x1={W * 0.25} y1={0} x2={W * 0.25} y2={H} stroke="rgba(255,255,255,0.06)" />
        <line x1={W * 0.5} y1={0} x2={W * 0.5} y2={H} stroke="rgba(255,255,255,0.06)" />
        <line x1={W * 0.75} y1={0} x2={W * 0.75} y2={H} stroke="rgba(255,255,255,0.06)" />

        {/* Osie układu współrzędnych */}
        {axisY0 >= 0 && axisY0 <= H && (
          <line x1={0} y1={axisY0} x2={W} y2={axisY0} stroke="rgba(148, 163, 184, 0.55)" strokeWidth="1.2" />
        )}
        {axisX0 >= 0 && axisX0 <= W && (
          <line x1={axisX0} y1={0} x2={axisX0} y2={H} stroke="rgba(148, 163, 184, 0.55)" strokeWidth="1.2" />
        )}

        {/* Krzywa funkcji */}
        <path d={pathParts.join(' ')} fill="none" stroke="#38bdf8" strokeWidth="2.3" strokeLinecap="round" />

        {/* Miejsca zerowe */}
        {axisY0 >= 0 &&
          axisY0 <= H &&
          funcAnalysis.roots.slice(0, 8).map((r, i) => (
            <circle
              key={i}
              cx={mapX(r)}
              cy={axisY0}
              r={4}
              fill="#f43f5e"
              stroke="#ffffff"
              strokeWidth="1.2"
            />
          ))}
      </svg>
    );
  };

  const basicKeyStyle = (variant: 'num' | 'op' | 'fn' | 'eq'): React.CSSProperties => ({
    borderRadius: 10,
    border:
      variant === 'eq'
        ? '1px solid rgba(56, 189, 248, 0.5)'
        : variant === 'op'
          ? '1px solid rgba(56, 189, 248, 0.25)'
          : '1px solid rgba(255, 255, 255, 0.08)',
    background:
      variant === 'eq'
        ? 'linear-gradient(135deg, #0284c7, #2563eb)'
        : variant === 'op'
          ? 'rgba(56, 189, 248, 0.14)'
          : variant === 'fn'
            ? 'rgba(255, 255, 255, 0.08)'
            : 'rgba(30, 41, 59, 0.72)',
    color: variant === 'op' ? '#7dd3fc' : '#f8fafc',
    fontSize: variant === 'op' ? 17 : 15,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    userSelect: 'none',
    transition: 'transform 0.08s ease, background 0.12s ease',
  });

  const sciKeyStyle = (variant: 'num' | 'op' | 'fn' | 'eq' | 'danger'): React.CSSProperties => ({
    height: 32,
    borderRadius: 8,
    border:
      variant === 'eq'
        ? '1px solid rgba(56, 189, 248, 0.55)'
        : variant === 'danger'
          ? '1px solid rgba(248, 113, 113, 0.3)'
          : '1px solid rgba(255, 255, 255, 0.08)',
    background:
      variant === 'eq'
        ? 'linear-gradient(135deg, #0284c7, #2563eb)'
        : variant === 'danger'
          ? 'rgba(248, 113, 113, 0.14)'
          : variant === 'op'
            ? 'rgba(56, 189, 248, 0.14)'
            : variant === 'fn'
              ? 'rgba(255, 255, 255, 0.06)'
              : 'rgba(30, 41, 59, 0.78)',
    color: variant === 'danger' ? '#fca5a5' : variant === 'op' ? '#7dd3fc' : '#f8fafc',
    fontSize: variant === 'fn' ? 11.5 : 13,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    userSelect: 'none',
    padding: '0 4px',
  });

  const inputStyle: React.CSSProperties = {
    width: '100%',
    background: 'rgba(2, 6, 23, 0.65)',
    border: '1px solid rgba(56, 189, 248, 0.35)',
    borderRadius: 9,
    padding: '7px 10px',
    color: '#f8fafc',
    fontSize: 13.5,
    fontWeight: 600,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        zIndex: 55,
        background: 'rgba(15, 23, 42, 0.94)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        borderRadius: 18,
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        color: '#f8fafc',
        animation: 'fadeIn 0.14s ease-out',
      }}
    >
      {/* Nagłówek (uchwyt przeciągania) */}
      <div
        onPointerDown={(e) => beginDragOrResize(e, 'move')}
        onPointerMove={handleDragOrResizeMove}
        onPointerUp={endDragOrResize}
        onPointerCancel={endDragOrResize}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 10px',
          background: 'rgba(255, 255, 255, 0.04)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          cursor: 'grab',
          userSelect: 'none',
          touchAction: 'none',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <GripHorizontal size={14} color="#64748b" />
          <Calculator size={15} color="#38bdf8" />
          <span style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: '0.01em' }}>
            Kalkulator
          </span>
        </div>

        {/* Przełącznik Prosty / Naukowy */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            display: 'flex',
            background: 'rgba(0, 0, 0, 0.35)',
            borderRadius: 8,
            padding: 2,
            border: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <button
            onClick={() => handleModeChange('basic')}
            style={{
              border: 'none',
              borderRadius: 6,
              padding: '3px 8px',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              background: mode === 'basic' ? 'rgba(56, 189, 248, 0.25)' : 'transparent',
              color: mode === 'basic' ? '#38bdf8' : '#94a3b8',
            }}
          >
            Prosty
          </button>
          <button
            onClick={() => handleModeChange('scientific')}
            style={{
              border: 'none',
              borderRadius: 6,
              padding: '3px 8px',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              background: mode === 'scientific' ? 'rgba(56, 189, 248, 0.25)' : 'transparent',
              color: mode === 'scientific' ? '#38bdf8' : '#94a3b8',
            }}
          >
            Naukowy
          </button>
        </div>

        <button
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          className="glass-btn"
          title="Zamknij kalkulator"
          style={{ width: 26, height: 26, borderRadius: 8 }}
        >
          <X size={14} />
        </button>
      </div>

      {/* ==================== TRYB PROSTY ==================== */}
      {mode === 'basic' && (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            padding: 10,
            gap: 8,
            minHeight: 0,
          }}
        >
          {/* Wyświetlacz */}
          <div
            style={{
              background: 'rgba(2, 6, 23, 0.65)',
              border: '1px solid rgba(255, 255, 255, 0.09)',
              borderRadius: 12,
              padding: '8px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 16 }}>
              <span style={{ fontSize: 11, color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {basicPrevExpr}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button
                  onClick={() => setShowHistory((p) => !p)}
                  title="Historia obliczeń"
                  style={{
                    background: showHistory ? 'rgba(56,189,248,0.2)' : 'transparent',
                    border: 'none',
                    color: showHistory ? '#38bdf8' : '#94a3b8',
                    cursor: 'pointer',
                    padding: 2,
                    borderRadius: 5,
                    display: 'flex',
                  }}
                >
                  <History size={13} />
                </button>
                <button
                  onClick={() => copyValue(basicDisplay, 'basic')}
                  title="Kopiuj wynik"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: copiedId === 'basic' ? '#4ade80' : '#94a3b8',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'flex',
                  }}
                >
                  {copiedId === 'basic' ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            </div>
            <div
              style={{
                textAlign: 'right',
                fontSize: basicDisplay.length > 13 ? 20 : basicDisplay.length > 9 ? 24 : 29,
                fontWeight: 700,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                letterSpacing: '-0.02em',
                color: basicDisplay === 'Błąd' ? '#f87171' : '#f8fafc',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {basicDisplay}
            </div>
          </div>

          {showHistory && (
            <div
              style={{
                maxHeight: 96,
                overflowY: 'auto',
                background: 'rgba(2, 6, 23, 0.5)',
                borderRadius: 10,
                padding: 6,
                border: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
                flexShrink: 0,
              }}
            >
              {history.length === 0 ? (
                <div style={{ fontSize: 11, color: '#64748b', textAlign: 'center', padding: 4 }}>
                  Brak historii obliczeń
                </div>
              ) : (
                history.map((h, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setBasicDisplay(h.result.replace('.', ','));
                      setBasicFreshInput(false);
                    }}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      background: 'rgba(255,255,255,0.04)',
                      border: 'none',
                      borderRadius: 6,
                      padding: '4px 8px',
                      color: '#cbd5e1',
                      fontSize: 11,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ opacity: 0.75, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '58%' }}>
                      {h.expr}
                    </span>
                    <span style={{ fontWeight: 700, color: '#38bdf8' }}>= {h.result}</span>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Pasek pamięci */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5, flexShrink: 0 }}>
            {[
              { label: 'MC', fn: () => setMemory(0) },
              {
                label: memory !== 0 ? 'MR •' : 'MR',
                fn: () => {
                  setBasicDisplay(formatNumber(memory).replace('.', ','));
                  setBasicFreshInput(false);
                },
              },
              {
                label: 'M+',
                fn: () => {
                  const v = basicNumericVal();
                  if (!Number.isNaN(v)) setMemory((m) => m + v);
                },
              },
              {
                label: 'M−',
                fn: () => {
                  const v = basicNumericVal();
                  if (!Number.isNaN(v)) setMemory((m) => m - v);
                },
              },
            ].map((mBtn) => (
              <button
                key={mBtn.label}
                onClick={mBtn.fn}
                style={{
                  height: 24,
                  borderRadius: 7,
                  border: '1px solid rgba(255,255,255,0.07)',
                  background: 'rgba(255,255,255,0.05)',
                  color: mBtn.label.includes('•') ? '#38bdf8' : '#94a3b8',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {mBtn.label}
              </button>
            ))}
          </div>

          {/* Klawiatura 4x5 */}
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gridTemplateRows: 'repeat(5, 1fr)', gap: 6, minHeight: 0 }}>
            <button style={{ ...basicKeyStyle('fn'), color: '#fca5a5' }} onClick={handleBasicClear}>C</button>
            <button style={basicKeyStyle('fn')} onClick={handleBasicBackspace} title="Usuń ostatnią cyfrę"><Delete size={16} /></button>
            <button style={basicKeyStyle('fn')} onClick={handleBasicPercent}>%</button>
            <button style={basicKeyStyle('op')} onClick={() => handleBasicOperator('/')}>÷</button>

            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('7')}>7</button>
            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('8')}>8</button>
            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('9')}>9</button>
            <button style={basicKeyStyle('op')} onClick={() => handleBasicOperator('*')}>×</button>

            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('4')}>4</button>
            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('5')}>5</button>
            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('6')}>6</button>
            <button style={basicKeyStyle('op')} onClick={() => handleBasicOperator('-')}>−</button>

            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('1')}>1</button>
            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('2')}>2</button>
            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('3')}>3</button>
            <button style={basicKeyStyle('op')} onClick={() => handleBasicOperator('+')}>+</button>

            <button style={basicKeyStyle('fn')} onClick={handleBasicToggleSign}>±</button>
            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit('0')}>0</button>
            <button style={basicKeyStyle('num')} onClick={() => handleBasicDigit(',')}>,</button>
            <button style={basicKeyStyle('eq')} onClick={handleBasicEquals}>=</button>
          </div>
        </div>
      )}

      {/* ==================== TRYB NAUKOWY (STYL PHOTOMATH) ==================== */}
      {mode === 'scientific' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          {/* Pasek zakładek naukowych */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: 4,
              padding: '6px 10px',
              background: 'rgba(255, 255, 255, 0.02)',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              flexShrink: 0,
            }}
          >
            {[
              { id: 'calc' as SciTab, label: 'Obliczenia', icon: <Sparkles size={12} /> },
              { id: 'equations' as SciTab, label: 'Równania', icon: <Equal size={12} /> },
              { id: 'function' as SciTab, label: 'Funkcje f(x)', icon: <TrendingUp size={12} /> },
              { id: 'tools' as SciTab, label: 'Narzędzia', icon: <Wrench size={12} /> },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSciTab(tab.id)}
                style={{
                  border: sciTab === tab.id ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid transparent',
                  background: sciTab === tab.id ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255, 255, 255, 0.04)',
                  color: sciTab === tab.id ? '#38bdf8' : '#cbd5e1',
                  borderRadius: 8,
                  padding: '5px 4px',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  whiteSpace: 'nowrap',
                }}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 0 }}>
            {/* ---- ZAKŁADKA 1: OBLICZENIA NAUKOWE (WIZUALNY EDYTOR) ---- */}
            {sciTab === 'calc' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setAngleMode((m) => (m === 'DEG' ? 'RAD' : 'DEG'))}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: '1px solid rgba(56,189,248,0.35)',
                      background: 'rgba(56,189,248,0.14)',
                      color: '#38bdf8',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                    title="Przełącz jednostki kątowe: Stopnie (DEG) / Radiany (RAD)"
                  >
                    {angleMode}
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setPreferFraction((p) => !p)}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: preferFraction ? '1px solid rgba(56,189,248,0.45)' : '1px solid rgba(255,255,255,0.12)',
                      background: preferFraction ? 'rgba(56,189,248,0.18)' : 'rgba(255,255,255,0.05)',
                      color: preferFraction ? '#38bdf8' : '#cbd5e1',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                    title="Przełącz wynik: Dziesiętny ↔ Ułamek zwykły / wielokrotność π"
                  >
                    S⇔D
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowSteps((p) => !p)}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: showSteps ? '1px solid rgba(56,189,248,0.45)' : '1px solid rgba(255,255,255,0.12)',
                      background: showSteps ? 'rgba(56,189,248,0.18)' : 'rgba(255,255,255,0.05)',
                      color: showSteps ? '#38bdf8' : '#cbd5e1',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Kroki
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowHistory((p) => !p)}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: showHistory ? '1px solid rgba(56,189,248,0.45)' : '1px solid rgba(255,255,255,0.12)',
                      background: showHistory ? 'rgba(56,189,248,0.18)' : 'rgba(255,255,255,0.05)',
                      color: showHistory ? '#38bdf8' : '#cbd5e1',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Historia
                  </button>

                  {/* Nawigacja pomiędzy polami □ (wykładnik, stopień pierwiastka, ułamek) */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 3, marginLeft: 'auto' }}>
                    <button
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => sciEditorRef.current?.moveCursor(-1)}
                      title="Przesuń kursor w lewo / poprzednie pole"
                      style={{
                        width: 24,
                        height: 22,
                        borderRadius: 6,
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'rgba(255,255,255,0.06)',
                        color: '#cbd5e1',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <button
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => sciEditorRef.current?.moveCursor(1)}
                      title="Przesuń kursor w prawo / następne pole"
                      style={{
                        width: 24,
                        height: 22,
                        borderRadius: 6,
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'rgba(255,255,255,0.06)',
                        color: '#cbd5e1',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <ChevronRight size={13} />
                    </button>
                    <span style={{ fontSize: 10.5, color: '#64748b', marginLeft: 4 }}>
                      Ans={formatNumber(ans)}
                    </span>
                  </div>
                </div>

                {/* Wizualny edytor wyrażeń z potęgami w indeksie górnym i pierwiastkami */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <MathFormulaEditor
                    ref={sciEditorRef}
                    initialExpression="2*sin(30) + sqrt(16)"
                    placeholder="Wpisz wyrażenie matematyczne..."
                    onChange={handleSciEditorChange}
                    onEnter={commitSciEval}
                  />
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'rgba(2, 6, 23, 0.55)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: 10,
                      padding: '5px 10px',
                    }}
                  >
                    <span style={{ fontSize: 11, color: sciHasEmpty ? '#fbbf24' : liveSciEval?.error ? '#f87171' : '#94a3b8' }}>
                      {sciHasEmpty
                        ? 'Kliknij puste pole □ i wpisz wartość'
                        : liveSciEval?.error
                          ? liveSciEval.error
                          : liveSciEval?.fraction && liveSciEval.fraction !== liveSciEval.formatted
                            ? preferFraction
                              ? `≈ ${liveSciEval.formatted}`
                              : `Ułamek: ${liveSciEval.fraction}`
                            : 'Wynik na żywo'}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          fontSize: 18,
                          fontWeight: 700,
                          color: sciHasEmpty ? '#94a3b8' : liveSciEval?.error ? '#f87171' : '#38bdf8',
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        }}
                      >
                        {sciHasEmpty
                          ? '…'
                          : liveSciEval
                            ? liveSciEval.error
                              ? 'Błąd'
                              : preferFraction && liveSciEval.fraction
                                ? liveSciEval.fraction
                                : liveSciEval.formatted
                            : '0'}
                      </span>
                      {liveSciEval && !liveSciEval.error && !sciHasEmpty && (
                        <button
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            copyValue(
                              preferFraction && liveSciEval.fraction ? liveSciEval.fraction : liveSciEval.formatted,
                              'sci'
                            )
                          }
                          title="Kopiuj wynik"
                          style={{ background: 'transparent', border: 'none', color: copiedId === 'sci' ? '#4ade80' : '#94a3b8', cursor: 'pointer', padding: 2 }}
                        >
                          {copiedId === 'sci' ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Kroki obliczeń */}
                {showSteps && liveSciEval && liveSciEval.steps.length > 0 && (
                  <div
                    style={{
                      background: 'rgba(56, 189, 248, 0.07)',
                      border: '1px solid rgba(56, 189, 248, 0.2)',
                      borderRadius: 10,
                      padding: '6px 10px',
                      fontSize: 11.5,
                      color: '#cbd5e1',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <div style={{ fontWeight: 700, color: '#38bdf8', fontSize: 11 }}>Kroki obliczeń:</div>
                    {liveSciEval.steps.map((st, idx) => (
                      <div key={idx} style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                        {idx + 1}. {st}
                      </div>
                    ))}
                  </div>
                )}

                {/* Historia */}
                {showHistory && (
                  <div
                    style={{
                      maxHeight: 90,
                      overflowY: 'auto',
                      background: 'rgba(2, 6, 23, 0.5)',
                      borderRadius: 10,
                      padding: 6,
                      border: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    {history.length === 0 ? (
                      <div style={{ fontSize: 11, color: '#64748b', textAlign: 'center', padding: 4 }}>
                        Brak zapisanych obliczeń (naciśnij =)
                      </div>
                    ) : (
                      history.map((h, i) => (
                        <button
                          key={i}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => sciEditorRef.current?.setFromPlain(h.expr)}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            background: 'rgba(255,255,255,0.04)',
                            border: 'none',
                            borderRadius: 6,
                            padding: '4px 8px',
                            color: '#cbd5e1',
                            fontSize: 11,
                            cursor: 'pointer',
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '62%' }}>{h.expr}</span>
                          <span style={{ fontWeight: 700, color: '#38bdf8' }}>= {h.result}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Klawiatura naukowa 5-kolumnowa z wizualnymi szablonami */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    style={{ ...sciKeyStyle('fn'), background: secondFn ? 'rgba(56,189,248,0.28)' : 'rgba(255,255,255,0.08)', color: secondFn ? '#38bdf8' : '#e2e8f0' }}
                    onClick={() => setSecondFn((p) => !p)}
                  >
                    2nd
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText('π')}>π</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText('e')}>e</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('danger')} onClick={() => sciEditorRef.current?.clear()}>C</button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    style={sciKeyStyle('danger')}
                    onClick={() => sciEditorRef.current?.backspace()}
                    title="Cofnij"
                  >
                    <Delete size={14} />
                  </button>

                  {/* Wiersz wizualnych potęg, ułamków i pierwiastków */}
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    style={sciKeyStyle('fn')}
                    onClick={() => sciEditorRef.current?.insertPower(secondFn ? '3' : '2')}
                    title={secondFn ? 'Sześcian (klikalny wykładnik 3)' : 'Kwadrat (klikalny wykładnik 2)'}
                  >
                    <span>□<sup style={{ color: '#38bdf8' }}>{secondFn ? '3' : '2'}</sup></span>
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    style={sciKeyStyle('fn')}
                    onClick={() => sciEditorRef.current?.insertPower()}
                    title="Dowolna potęga z polem podstawy i wykładnika"
                  >
                    <span>□<sup style={{ color: '#38bdf8' }}>□</sup></span>
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    style={sciKeyStyle('fn')}
                    onClick={() => sciEditorRef.current?.insertFrac()}
                    title="Ułamek zwykły a/b"
                  >
                    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', lineHeight: 0.85, fontSize: 9.5 }}>
                      <span>□</span>
                      <span style={{ width: 12, height: 1, background: '#38bdf8', margin: '1px 0' }} />
                      <span>□</span>
                    </span>
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    style={sciKeyStyle('fn')}
                    onClick={() => sciEditorRef.current?.insertRoot(secondFn ? '3' : undefined)}
                    title={secondFn ? 'Pierwiastek 3. stopnia (kliknij 3, aby zmienić stopień)' : 'Pierwiastek kwadratowy √□'}
                  >
                    {secondFn ? <span><sup style={{ color: '#38bdf8' }}>3</sup>√□</span> : '√□'}
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    style={sciKeyStyle('fn')}
                    onClick={() => sciEditorRef.current?.insertRoot('')}
                    title="Pierwiastek n-tego stopnia (wpisz własne n i kliknij wnętrze)"
                  >
                    <span><sup style={{ color: '#38bdf8' }}>n</sup>√□</span>
                  </button>

                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText(secondFn ? 'asin()' : 'sin()', 1)}>
                    {secondFn ? 'asin' : 'sin'}
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText(secondFn ? 'acos()' : 'cos()', 1)}>
                    {secondFn ? 'acos' : 'cos'}
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText(secondFn ? 'atan()' : 'tan()', 1)}>
                    {secondFn ? 'atan' : 'tan'}
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText(secondFn ? 'acot()' : 'cot()', 1)}>
                    {secondFn ? 'acot' : 'cot'}
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => sciEditorRef.current?.insertAbs()} title="Wartość bezwzględna">
                    |□|
                  </button>

                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText(secondFn ? 'exp()' : 'ln()', 1)}>
                    {secondFn ? 'eˣ' : 'ln'}
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => {
                    if (secondFn) {
                      sciEditorRef.current?.insertText('10');
                      sciEditorRef.current?.insertPower();
                    } else {
                      insertSciText('log()', 1);
                    }
                  }}>
                    {secondFn ? '10□' : 'log'}
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    style={sciKeyStyle('fn')}
                    onClick={() => secondFn ? sciEditorRef.current?.insertLogBase() : insertSciText('log2()', 1)}
                    title={secondFn ? 'Logarytm przy dowolnej podstawie logₐ(b)' : 'Logarytm o podstawie 2'}
                  >
                    {secondFn ? <span>log<sub style={{ color: '#38bdf8' }}>a</sub>b</span> : 'log₂'}
                  </button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText('!')}>n!</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText('mod(, )', 3)}>mod</button>

                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText('(')}>(</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText(')')}>)</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText('nCr(, )', 3)}>nCr</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText('nPr(, )', 3)}>nPr</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('op')} onClick={() => insertSciText('÷')}>÷</button>

                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('7')}>7</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('8')}>8</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('9')}>9</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText('ans')}>Ans</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('op')} onClick={() => insertSciText('×')}>×</button>

                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('4')}>4</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('5')}>5</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('6')}>6</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText(', ')}>,</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('op')} onClick={() => insertSciText('−')}>−</button>

                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('1')}>1</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('2')}>2</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('3')}>3</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('fn')} onClick={() => insertSciText('%')}>%</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('op')} onClick={() => insertSciText('+')}>+</button>

                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('00')}>00</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('0')}>0</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={sciKeyStyle('num')} onClick={() => insertSciText('.')}>.</button>
                  <button onMouseDown={(e) => e.preventDefault()} style={{ ...sciKeyStyle('eq'), gridColumn: 'span 2' }} onClick={commitSciEval}>=</button>
                </div>
              </>
            )}

            {/* ---- ZAKŁADKA 2: SOLVER RÓWNAŃ I UKŁADÓW (WIELU ZMIENNYCH + POTĘGI) ---- */}
            {sciTab === 'equations' && (
              <>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    onClick={() => setEqMode('single')}
                    style={{
                      flex: 1,
                      padding: '6px 8px',
                      borderRadius: 8,
                      border: eqMode === 'single' ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                      background: eqMode === 'single' ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.04)',
                      color: eqMode === 'single' ? '#38bdf8' : '#cbd5e1',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Równanie z x
                  </button>
                  <button
                    onClick={() => setEqMode('system')}
                    style={{
                      flex: 1,
                      padding: '6px 8px',
                      borderRadius: 8,
                      border: eqMode === 'system' ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                      background: eqMode === 'system' ? 'rgba(56,189,248,0.16)' : 'rgba(255,255,255,0.04)',
                      color: eqMode === 'system' ? '#38bdf8' : '#cbd5e1',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Układ równań {'{'}
                  </button>
                </div>

                {eqMode === 'single' ? (
                  <>
                    <MathFormulaEditor
                      ref={eqEditorRef}
                      initialExpression="2x^2 - 5x + 2 = 0"
                      placeholder="np. 2x² - 5x + 2 = 0"
                      compact
                      onChange={handleEqEditorChange}
                    />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {[
                        { label: 'x', action: () => eqEditorRef.current?.insertText('x') },
                        { label: 'x²', action: () => eqEditorRef.current?.insertPower('2') },
                        { label: '□ʸ', action: () => eqEditorRef.current?.insertPower() },
                        { label: '√□', action: () => eqEditorRef.current?.insertRoot() },
                        { label: 'ⁿ√□', action: () => eqEditorRef.current?.insertRoot('') },
                        { label: 'a/b', action: () => eqEditorRef.current?.insertFrac() },
                        { label: '=', action: () => eqEditorRef.current?.insertText(' = ') },
                        { label: '◀', action: () => eqEditorRef.current?.moveCursor(-1) },
                        { label: '▶', action: () => eqEditorRef.current?.moveCursor(1) },
                        { label: '⌫', action: () => eqEditorRef.current?.backspace() },
                      ].map((btn) => (
                        <button
                          key={btn.label}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={btn.action}
                          style={{
                            padding: '3px 7px',
                            borderRadius: 6,
                            border: '1px solid rgba(56,189,248,0.28)',
                            background: 'rgba(56,189,248,0.1)',
                            color: '#7dd3fc',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {['2x + 5 = 13', 'x^2 - 5x + 6 = 0', 'x^2 + 2x + 5 = 0', 'sin(x) = 0.5'].map((ex) => (
                        <button
                          key={ex}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => eqEditorRef.current?.setFromPlain(ex)}
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            border: '1px solid rgba(255,255,255,0.1)',
                            background: 'rgba(255,255,255,0.05)',
                            color: '#94a3b8',
                            fontSize: 11,
                            cursor: 'pointer',
                          }}
                        >
                          {ex}
                        </button>
                      ))}
                    </div>

                    {singleEqSolution.error ? (
                      <div style={{ color: '#f87171', fontSize: 12, padding: 8, background: 'rgba(248,113,113,0.1)', borderRadius: 8 }}>
                        {singleEqSolution.error}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ background: 'rgba(56,189,248,0.14)', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 10, padding: '8px 10px' }}>
                          <div style={{ fontSize: 11, color: '#7dd3fc', fontWeight: 700, marginBottom: 2 }}>
                            {singleEqSolution.title}
                          </div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: '#ffffff', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                            {singleEqSolution.answer}
                          </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {singleEqSolution.steps.map((st, idx) => (
                            <div
                              key={idx}
                              style={{
                                background: 'rgba(255,255,255,0.04)',
                                borderRadius: 8,
                                padding: '6px 9px',
                                fontSize: 12,
                                color: '#e2e8f0',
                              }}
                            >
                              <span style={{ color: '#38bdf8', fontWeight: 700, marginRight: 6 }}>Krok {idx + 1}:</span>
                              {st}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {/* Dynamiczny edytor układu równań dla dowolnych niewiadomych (x, y, z, w...) i potęg */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'stretch',
                        gap: 8,
                        background: 'rgba(2,6,23,0.55)',
                        borderRadius: 12,
                        padding: '10px 10px',
                        border: '1px solid rgba(255,255,255,0.08)',
                      }}
                    >
                      {/* Skalująca się klamra układu równań */}
                      <svg
                        width="16"
                        viewBox="0 0 16 100"
                        preserveAspectRatio="none"
                        style={{ width: 16, minHeight: 60, flexShrink: 0 }}
                      >
                        <path
                          d="M14,2 C7,2 7,8 7,20 L7,42 C7,48 3,50 1,50 C3,50 7,52 7,58 L7,80 C7,92 7,98 14,98"
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      </svg>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                        {systemEquations.map((eq, idx) => (
                          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <input
                              ref={(el) => {
                                sysInputRefs.current[idx] = el;
                              }}
                              type="text"
                              value={eq}
                              onFocus={() => setActiveSysIdx(idx)}
                              onChange={(e) =>
                                setSystemEquations((prev) =>
                                  prev.map((row, rIdx) => (rIdx === idx ? e.target.value : row))
                                )
                              }
                              placeholder={`Równanie ${idx + 1} (np. x + y + z = 6)`}
                              style={{ ...inputStyle, padding: '6px 8px', fontSize: 12.5 }}
                            />
                            {systemEquations.length > 2 && (
                              <button
                                onClick={() => {
                                  setSystemEquations((prev) => prev.filter((_, rIdx) => rIdx !== idx));
                                  setActiveSysIdx(0);
                                }}
                                title="Usuń równanie"
                                style={{
                                  width: 26,
                                  height: 28,
                                  borderRadius: 7,
                                  border: '1px solid rgba(248,113,113,0.25)',
                                  background: 'rgba(248,113,113,0.1)',
                                  color: '#fca5a5',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        ))}
                        {systemEquations.length < 5 && (
                          <button
                            onClick={() => {
                              setSystemEquations((prev) => [...prev, '']);
                              setActiveSysIdx(systemEquations.length);
                            }}
                            style={{
                              border: '1px dashed rgba(56,189,248,0.4)',
                              background: 'rgba(56,189,248,0.06)',
                              color: '#7dd3fc',
                              borderRadius: 7,
                              padding: '4px 8px',
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 4,
                            }}
                          >
                            <Plus size={13} /> Dodaj równanie (kolejna zmienna)
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Pasek szybkiego wstawiania zmiennych i potęg */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {['x', 'y', 'z', 'w', '²', '³', '^', '√(', '='].map((sym) => (
                        <button
                          key={sym}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => insertIntoSystemRow(sym)}
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            border: '1px solid rgba(56,189,248,0.25)',
                            background: 'rgba(56,189,248,0.09)',
                            color: '#7dd3fc',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {sym}
                        </button>
                      ))}
                    </div>

                    {/* Przykładowe układy */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {[
                        {
                          label: '2 zmienne (x,y)',
                          eqs: ['2x + y = 5', 'x - y = 1'],
                        },
                        {
                          label: '3 zmienne (x,y,z)',
                          eqs: ['x + y + z = 6', '2x - y + z = 3', 'x + 2y - z = 2'],
                        },
                        {
                          label: 'Potęgi (x², y²)',
                          eqs: ['x² + y² = 25', 'x - y = 1'],
                        },
                        {
                          label: '3 zmienne z potęgami',
                          eqs: ['x² + y² + z² = 14', 'x + y + z = 6', 'x - y = -1'],
                        },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          onClick={() => {
                            setSystemEquations(preset.eqs);
                            setActiveSysIdx(0);
                          }}
                          style={{
                            padding: '3px 7px',
                            borderRadius: 6,
                            border: '1px solid rgba(255,255,255,0.1)',
                            background: 'rgba(255,255,255,0.05)',
                            color: '#94a3b8',
                            fontSize: 10.5,
                            cursor: 'pointer',
                          }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>

                    {systemSolution.error ? (
                      <div style={{ color: '#f87171', fontSize: 12, padding: 8, background: 'rgba(248,113,113,0.1)', borderRadius: 8 }}>
                        {systemSolution.error}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ background: 'rgba(56,189,248,0.14)', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 10, padding: '8px 10px' }}>
                          <div style={{ fontSize: 11, color: '#7dd3fc', fontWeight: 700, marginBottom: 3 }}>
                            {systemSolution.title}
                          </div>
                          {systemSolution.answers.map((ansLine, aIdx) => (
                            <div
                              key={aIdx}
                              style={{
                                fontSize: 14,
                                fontWeight: 700,
                                color: '#ffffff',
                                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                marginTop: aIdx > 0 ? 3 : 0,
                              }}
                            >
                              {ansLine}
                            </div>
                          ))}
                        </div>
                        {systemSolution.steps.map((st, idx) => (
                          <div key={idx} style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '6px 9px', fontSize: 11.5, color: '#e2e8f0' }}>
                            <span style={{ color: '#38bdf8', fontWeight: 700, marginRight: 6 }}>Krok {idx + 1}:</span>
                            {st}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* ---- ZAKŁADKA 3: ANALIZA FUNKCJI f(x) I WYKRES NA TABLICĘ ---- */}
            {sciTab === 'function' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8', whiteSpace: 'nowrap' }}>f(x) =</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <MathFormulaEditor
                      ref={funcEditorRef}
                      initialExpression="x^2 - 4"
                      placeholder="np. x² - 4"
                      compact
                      onChange={handleFuncEditorChange}
                    />
                  </div>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setAngleMode((m) => (m === 'DEG' ? 'RAD' : 'DEG'))}
                    style={{
                      padding: '6px 8px',
                      borderRadius: 8,
                      border: '1px solid rgba(56,189,248,0.35)',
                      background: 'rgba(56,189,248,0.14)',
                      color: '#38bdf8',
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {angleMode}
                  </button>
                </div>

                {/* Wizualne klawisze wstawiania do f(x) */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {[
                    { label: 'x', action: () => funcEditorRef.current?.insertText('x') },
                    { label: 'x²', action: () => funcEditorRef.current?.insertPower('2') },
                    { label: '□ʸ', action: () => funcEditorRef.current?.insertPower() },
                    { label: '√□', action: () => funcEditorRef.current?.insertRoot() },
                    { label: 'ⁿ√□', action: () => funcEditorRef.current?.insertRoot('') },
                    { label: 'a/b', action: () => funcEditorRef.current?.insertFrac() },
                    { label: '◀', action: () => funcEditorRef.current?.moveCursor(-1) },
                    { label: '▶', action: () => funcEditorRef.current?.moveCursor(1) },
                    { label: '⌫', action: () => funcEditorRef.current?.backspace() },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={btn.action}
                      style={{
                        padding: '3px 7px',
                        borderRadius: 6,
                        border: '1px solid rgba(56,189,248,0.28)',
                        background: 'rgba(56,189,248,0.1)',
                        color: '#7dd3fc',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {['x^2 - 4', 'sin(x)', 'x^3 - 3x', '0.5x + 1'].map((ex) => (
                    <button
                      key={ex}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => funcEditorRef.current?.setFromPlain(ex)}
                      style={{
                        padding: '3px 8px',
                        borderRadius: 6,
                        border: '1px solid rgba(255,255,255,0.1)',
                        background: 'rgba(255,255,255,0.05)',
                        color: '#94a3b8',
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                    >
                      {ex}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  <div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 2 }}>Punkt x₀</div>
                    <input value={funcX0} onChange={(e) => setFuncX0(e.target.value)} style={{ ...inputStyle, padding: '5px 8px', fontSize: 12 }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 2 }}>Zakres od a</div>
                    <input value={funcMin} onChange={(e) => setFuncMin(e.target.value)} style={{ ...inputStyle, padding: '5px 8px', fontSize: 12 }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8', marginBottom: 2 }}>Zakres do b</div>
                    <input value={funcMax} onChange={(e) => setFuncMax(e.target.value)} style={{ ...inputStyle, padding: '5px 8px', fontSize: 12 }} />
                  </div>
                </div>

                {renderFunctionSvg()}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
                  <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '6px 9px', fontSize: 11.5 }}>
                    <div style={{ color: '#94a3b8', fontSize: 10.5 }}>Wartość f({funcX0 || '0'})</div>
                    <div style={{ fontWeight: 700, color: '#38bdf8' }}>
                      {funcAnalysis.yAtX0 !== null ? formatNumber(funcAnalysis.yAtX0) : 'Błąd'}
                    </div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '6px 9px', fontSize: 11.5 }}>
                    <div style={{ color: '#94a3b8', fontSize: 10.5 }}>Pochodna f&apos;({funcX0 || '0'})</div>
                    <div style={{ fontWeight: 700, color: '#38bdf8' }}>
                      {funcAnalysis.derivativeAtX0 !== null ? formatNumber(funcAnalysis.derivativeAtX0) : '—'}
                    </div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '6px 9px', fontSize: 11.5 }}>
                    <div style={{ color: '#94a3b8', fontSize: 10.5 }}>Całka ∫ f(x)dx na [{funcMin}, {funcMax}]</div>
                    <div style={{ fontWeight: 700, color: '#4ade80' }}>
                      {funcAnalysis.integral !== null ? formatNumber(funcAnalysis.integral) : '—'}
                    </div>
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: '6px 9px', fontSize: 11.5 }}>
                    <div style={{ color: '#94a3b8', fontSize: 10.5 }}>Miejsca zerowe</div>
                    <div style={{ fontWeight: 700, color: '#fda4af', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {funcAnalysis.roots.length > 0
                        ? funcAnalysis.roots.slice(0, 4).map((r) => formatNumber(r)).join(', ')
                        : 'Brak na przedziale'}
                    </div>
                  </div>
                </div>

                {onPlotFunctionOnBoard && !funcAnalysis.error && funcAnalysis.samples.length > 1 && (
                  <button
                    onClick={() =>
                      onPlotFunctionOnBoard(
                        funcAnalysis.samples,
                        Number(funcMin) || -5,
                        Number(funcMax) || 5,
                        funcExpr
                      )
                    }
                    style={{
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: 'linear-gradient(135deg, rgba(2,132,199,0.9), rgba(37,99,235,0.9))',
                      color: '#ffffff',
                      borderRadius: 10,
                      padding: '8px 12px',
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Wrysuj wykres na tablicy (jako jeden obiekt)
                  </button>
                )}
              </>
            )}

            {/* ---- ZAKŁADKA 4: NARZĘDZIA LICZBOWE ---- */}
            {sciTab === 'tools' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* 1. Czynniki pierwsze */}
                <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: '8px 10px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#38bdf8', marginBottom: 6 }}>
                    Rozkład na czynniki pierwsze & Dzielniki
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input value={factorInput} onChange={(e) => setFactorInput(e.target.value)} style={{ ...inputStyle, width: 95, padding: '4px 8px' }} />
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>= {factorRes.formatted}</span>
                  </div>
                  {factorRes.divisors.length > 0 && (
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 5 }}>
                      Dzielniki ({factorRes.divisors.length}): {factorRes.divisors.slice(0, 18).join(', ')}
                      {factorRes.divisors.length > 18 ? '…' : ''}
                    </div>
                  )}
                </div>

                {/* 2. NWD i NWW */}
                <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: '8px 10px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#38bdf8', marginBottom: 6 }}>
                    NWD i NWW (algorytm Euklidesa)
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                    <span style={{ fontSize: 12 }}>a =</span>
                    <input value={gcdA} onChange={(e) => setGcdA(e.target.value)} style={{ ...inputStyle, width: 72, padding: '4px 6px' }} />
                    <span style={{ fontSize: 12 }}>b =</span>
                    <input value={gcdB} onChange={(e) => setGcdB(e.target.value)} style={{ ...inputStyle, width: 72, padding: '4px 6px' }} />
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#4ade80', marginLeft: 4 }}>
                      NWD={gcdRes.gcd} | NWW={gcdRes.lcm}
                    </span>
                  </div>
                  {gcdRes.steps.length > 0 && (
                    <div style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                      {gcdRes.steps.join('  →  ')}
                    </div>
                  )}
                </div>

                {/* 3. Skracanie ułamków */}
                <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: '8px 10px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#38bdf8', marginBottom: 6 }}>
                    Skracanie ułamków zwykłych
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input value={fracNum} onChange={(e) => setFracNum(e.target.value)} style={{ ...inputStyle, width: 64, padding: '4px 6px', textAlign: 'center' }} />
                    <span>/</span>
                    <input value={fracDen} onChange={(e) => setFracDen(e.target.value)} style={{ ...inputStyle, width: 64, padding: '4px 6px', textAlign: 'center' }} />
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#38bdf8', marginLeft: 4 }}>
                      = {fracRes.simplified}
                    </span>
                    {fracRes.mixed && <span style={{ fontSize: 11.5, color: '#cbd5e1' }}>({fracRes.mixed})</span>}
                    <span style={{ fontSize: 11.5, color: '#94a3b8', marginLeft: 'auto' }}>≈ {fracRes.decimal}</span>
                  </div>
                </div>

                {/* 4. Konwerter systemów liczbowych */}
                <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: '8px 10px', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#38bdf8', marginBottom: 6 }}>
                    Systemy liczbowe (DEC / BIN / OCT / HEX)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8' }}>DEC (10)</div>
                      <input value={baseValues.dec} onChange={(e) => handleBaseChange(e.target.value, 10)} style={{ ...inputStyle, padding: '4px 7px', fontSize: 12 }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8' }}>BIN (2)</div>
                      <input value={baseValues.bin} onChange={(e) => handleBaseChange(e.target.value, 2)} style={{ ...inputStyle, padding: '4px 7px', fontSize: 12 }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8' }}>OCT (8)</div>
                      <input value={baseValues.oct} onChange={(e) => handleBaseChange(e.target.value, 8)} style={{ ...inputStyle, padding: '4px 7px', fontSize: 12 }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 10, color: '#94a3b8' }}>HEX (16)</div>
                      <input value={baseValues.hex} onChange={(e) => handleBaseChange(e.target.value, 16)} style={{ ...inputStyle, padding: '4px 7px', fontSize: 12 }} />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Uchwyty zmiany rozmiaru okna (prawy, dolny, lewy oraz narożnik) */}
      <div
        onPointerDown={(e) => beginDragOrResize(e, 'resize-r')}
        onPointerMove={handleDragOrResizeMove}
        onPointerUp={endDragOrResize}
        onPointerCancel={endDragOrResize}
        style={{ position: 'absolute', top: 36, right: 0, bottom: 16, width: 6, cursor: 'ew-resize', touchAction: 'none' }}
      />
      <div
        onPointerDown={(e) => beginDragOrResize(e, 'resize-l')}
        onPointerMove={handleDragOrResizeMove}
        onPointerUp={endDragOrResize}
        onPointerCancel={endDragOrResize}
        style={{ position: 'absolute', top: 36, left: 0, bottom: 16, width: 6, cursor: 'ew-resize', touchAction: 'none' }}
      />
      <div
        onPointerDown={(e) => beginDragOrResize(e, 'resize-b')}
        onPointerMove={handleDragOrResizeMove}
        onPointerUp={endDragOrResize}
        onPointerCancel={endDragOrResize}
        style={{ position: 'absolute', left: 10, right: 16, bottom: 0, height: 6, cursor: 'ns-resize', touchAction: 'none' }}
      />
      <div
        onPointerDown={(e) => beginDragOrResize(e, 'resize-br')}
        onPointerMove={handleDragOrResizeMove}
        onPointerUp={endDragOrResize}
        onPointerCancel={endDragOrResize}
        title="Przeciągnij, aby zmienić rozmiar okna"
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          width: 18,
          height: 18,
          cursor: 'nwse-resize',
          touchAction: 'none',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'flex-end',
          padding: 3,
        }}
      >
        <svg width="10" height="10" viewBox="0 0 10 10" stroke="#64748b" strokeWidth="1.5" strokeLinecap="round">
          <line x1="9" y1="3" x2="3" y2="9" />
          <line x1="9" y1="7" x2="7" y2="9" />
        </svg>
      </div>
    </div>
  );
};
