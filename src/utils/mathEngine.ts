// Silnik matematyczny WhiteVoid (bez eval() — bezpieczny parser wyrażeń, solver równań i analiza funkcji)

export type AngleMode = 'DEG' | 'RAD';

export interface EvalOptions {
  angleMode?: AngleMode;
  ans?: number;
  x?: number;
  vars?: Record<string, number>;
  splitImplicitVars?: boolean;
}

export interface EvalResult {
  value: number;
  formatted: string;
  fraction: string | null;
  steps: string[];
  error?: string;
}

export interface EquationSolution {
  title: string;
  steps: string[];
  answer: string;
  roots: number[];
  error?: string;
}

export interface SystemSolution {
  title: string;
  variables: string[];
  steps: string[];
  answers: string[];
  solutions: Record<string, number>[];
  error?: string;
}

export interface FunctionAnalysis {
  samples: { x: number; y: number }[];
  yAtX0: number | null;
  derivativeAtX0: number | null;
  integral: number | null;
  roots: number[];
  minPoint: { x: number; y: number } | null;
  maxPoint: { x: number; y: number } | null;
  error?: string;
}

export interface ParsedCircle {
  valid: boolean;
  isPoint: boolean;
  a: number;
  b: number;
  r: number;
  canonicalEq: string;
  generalEq: string;
  error?: string;
}

type Token =
  | { type: 'num'; value: number; raw: string }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }
  | { type: 'percent' }
  | { type: 'fact' };

// Funkcja Gamma (aproksymacja Lanczosa) dla niecałkowitych silni
function gammaFn(z: number): number {
  if (z < 0.5) {
    return Math.PI / (Math.sin(Math.PI * z) * gammaFn(1 - z));
  }
  const p = [
    676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406,
    12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7,
  ];
  const g = 7;
  const x = z - 1;
  let a = 0.9999999999998099;
  for (let i = 0; i < p.length; i++) {
    a += p[i] / (x + i + 1);
  }
  const t = x + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * a;
}

export function factorial(n: number): number {
  if (!Number.isFinite(n) || n > 170) return NaN;
  if (n < 0 && Number.isInteger(n)) return NaN;
  if (Number.isInteger(n) && n >= 0) {
    let res = 1;
    for (let i = 2; i <= n; i++) res *= i;
    return res;
  }
  return gammaFn(n + 1);
}

export function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function lcmInt(a: number, b: number): number {
  const x = Math.abs(Math.round(a));
  const y = Math.abs(Math.round(b));
  if (x === 0 || y === 0) return 0;
  return (x / gcdInt(x, y)) * y;
}

function nCr(n: number, r: number): number {
  const ni = Math.round(n);
  const ri = Math.round(r);
  if (ni < 0 || ri < 0 || ri > ni) return NaN;
  if (ri === 0 || ri === ni) return 1;
  const k = Math.min(ri, ni - ri);
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = (res * (ni - k + i)) / i;
  }
  return Math.round(res);
}

function nPr(n: number, r: number): number {
  const ni = Math.round(n);
  const ri = Math.round(r);
  if (ni < 0 || ri < 0 || ri > ni) return NaN;
  let res = 1;
  for (let i = 0; i < ri; i++) {
    res *= ni - i;
  }
  return res;
}

export function formatNumber(val: number): string {
  if (Number.isNaN(val)) return 'Błąd';
  if (!Number.isFinite(val)) return val > 0 ? '∞' : '-∞';
  const cleaned = Math.abs(val) < 1e-12 ? 0 : val;
  if (Math.abs(cleaned) >= 1e12 || (cleaned !== 0 && Math.abs(cleaned) < 1e-8)) {
    return cleaned.toExponential(8).replace(/\.?0+e/, 'e');
  }
  const rounded = Number(cleaned.toPrecision(12));
  return String(rounded);
}

export function decimalToFraction(val: number, maxDenom = 10000): string | null {
  if (!Number.isFinite(val)) return null;
  if (Math.abs(val) < 1e-12) return '0';
  if (Number.isInteger(val)) return String(val);

  // Sprawdź dokładną wielokrotność π (np. π/2, 2π/3)
  const piRatio = val / Math.PI;
  const piFrac = findRational(piRatio, 64);
  if (piFrac && Math.abs(piRatio - piFrac.p / piFrac.q) < 1e-9 && Math.abs(piFrac.p) <= 64) {
    const sign = piFrac.p < 0 ? '-' : '';
    const ap = Math.abs(piFrac.p);
    const numStr = ap === 1 ? 'π' : `${ap}π`;
    return piFrac.q === 1 ? `${sign}${numStr}` : `${sign}${numStr}/${piFrac.q}`;
  }

  const frac = findRational(val, maxDenom);
  if (!frac) return null;
  if (Math.abs(val - frac.p / frac.q) > 1e-9) return null;
  if (frac.q === 1) return String(frac.p);
  return `${frac.p}/${frac.q}`;
}

function findRational(x: number, maxDenom: number): { p: number; q: number } | null {
  if (!Number.isFinite(x)) return null;
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x);
  let h1 = 1, h0 = 0;
  let k1 = 0, k0 = 1;
  let b = absX;
  for (let i = 0; i < 32; i++) {
    const a = Math.floor(b);
    const auxH = a * h1 + h0;
    const auxK = a * k1 + k0;
    if (auxK > maxDenom) break;
    h0 = h1;
    h1 = auxH;
    k0 = k1;
    k1 = auxK;
    const rem = b - a;
    if (rem < 1e-12) break;
    b = 1 / rem;
  }
  if (k1 === 0) return null;
  return { p: sign * h1, q: k1 };
}

function normalizeExprString(raw: string): string {
  return raw
    .replace(/⁰/g, '^0')
    .replace(/¹/g, '^1')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/⁵/g, '^5')
    .replace(/⁶/g, '^6')
    .replace(/⁷/g, '^7')
    .replace(/⁸/g, '^8')
    .replace(/⁹/g, '^9')
    .replace(/×|·/g, '*')
    .replace(/÷/g, '/')
    .replace(/−|–/g, '-')
    .replace(/π/g, 'pi')
    .replace(/φ/g, 'phi')
    .replace(/√\(/g, 'sqrt(')
    .replace(/√([0-9a-zA-Z.]+)/g, 'sqrt($1)')
    .replace(/∛\(/g, 'cbrt(')
    .replace(/∛([0-9a-zA-Z.]+)/g, 'cbrt($1)')
    .replace(/\*\*/g, '^')
    .trim();
}

function tokenize(input: string, splitImplicitVars = false): Token[] {
  const s = normalizeExprString(input);
  const tokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let hasDot = false;
      while (i < s.length && (/[0-9]/.test(s[i]) || (s[i] === '.' && !hasDot))) {
        if (s[i] === '.') hasDot = true;
        numStr += s[i];
        i++;
      }
      // Notacja naukowa (np. 1.5e-3)
      if (i < s.length && (s[i] === 'e' || s[i] === 'E')) {
        const nextCh = s[i + 1];
        if (/[0-9]/.test(nextCh || '') || ((nextCh === '+' || nextCh === '-') && /[0-9]/.test(s[i + 2] || ''))) {
          numStr += s[i++];
          if (s[i] === '+' || s[i] === '-') numStr += s[i++];
          while (i < s.length && /[0-9]/.test(s[i])) {
            numStr += s[i++];
          }
        }
      }
      const val = Number(numStr);
      if (Number.isNaN(val)) throw new Error(`Nieprawidłowa liczba: ${numStr}`);
      tokens.push({ type: 'num', value: val, raw: numStr });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i++];
      }
      const lower = id.toLowerCase();
      const reservedConsts = lower === 'pi' || lower === 'e' || lower === 'phi' || lower === 'ans';
      if (splitImplicitVars && !isFunctionName(lower) && !reservedConsts && /^[a-z]+$/.test(lower) && lower.length > 1) {
        for (const chVar of lower) {
          tokens.push({ type: 'ident', value: chVar });
        }
      } else {
        tokens.push({ type: 'ident', value: lower });
      }
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (ch === '%') {
      tokens.push({ type: 'percent' });
      i++;
      continue;
    }
    if (ch === '!') {
      tokens.push({ type: 'fact' });
      i++;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '°') {
      // Ignoruj symbol stopnia przy trybie DEG, lub przekonwertuj w trybie RAD w przyszłości
      i++;
      continue;
    }
    throw new Error(`Nieznany znak: "${ch}"`);
  }

  // Wstawienie niejawnego mnożenia, np. 2pi, 2(3+4), (1+2)(3+4), 2sin(30), x(x+1), 2x
  const withImplicitMul: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const cur = tokens[idx];
    const prev = withImplicitMul[withImplicitMul.length - 1];
    if (prev) {
      const prevEndsValue =
        prev.type === 'num' ||
        prev.type === 'rparen' ||
        prev.type === 'percent' ||
        prev.type === 'fact' ||
        (prev.type === 'ident' && !isFunctionName(prev.value));
      const curStartsValue =
        cur.type === 'num' || cur.type === 'lparen' || cur.type === 'ident';
      if (prevEndsValue && curStartsValue) {
        withImplicitMul.push({ type: 'op', value: '*' });
      }
    }
    withImplicitMul.push(cur);
  }

  return withImplicitMul;
}

const FUNCTION_NAMES = new Set([
  'sin', 'cos', 'tan', 'tg', 'cot', 'ctg', 'sec', 'csc',
  'asin', 'arcsin', 'acos', 'arccos', 'atan', 'arctg', 'atan2', 'acot', 'arcctg',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'sqrt', 'cbrt', 'root', 'abs', 'ln', 'log', 'log10', 'log2', 'logb',
  'exp', 'floor', 'ceil', 'round', 'sign', 'mod', 'ncr', 'npr', 'gcd', 'nwd', 'lcm', 'nww',
]);

function isFunctionName(name: string): boolean {
  return FUNCTION_NAMES.has(name.toLowerCase());
}

function splitConstantPrefixIdent(
  ident: string,
  hasX: boolean
): string[] | null {
  // Jeśli użytkownik wpisze np. "pi", "e", "x", albo sklejone "2x" (już rozdzielone przez tokenizer)
  // ale np. "pix" lub "ax"? Zostawmy proste znane zmienne:
  if (ident === 'x' && hasX) return ['x'];
  if (ident === 'pi' || ident === 'e' || ident === 'phi' || ident === 'ans') return [ident];
  return null;
}

export function evaluateExpression(rawExpr: string, options: EvalOptions = {}): EvalResult {
  const angleMode: AngleMode = options.angleMode ?? 'DEG';
  const ansVal = options.ans ?? 0;
  const xVal = options.x;
  const steps: string[] = [];

  try {
    if (!rawExpr.trim()) {
      return { value: 0, formatted: '0', fraction: '0', steps: [] };
    }
    const tokens = tokenize(rawExpr, Boolean(options.splitImplicitVars || options.vars));
    if (tokens.length === 0) {
      return { value: 0, formatted: '0', fraction: '0', steps: [] };
    }

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const toRad = (v: number) => (angleMode === 'DEG' ? (v * Math.PI) / 180 : v);
    const fromRad = (v: number) => (angleMode === 'DEG' ? (v * 180) / Math.PI : v);

    const callFunction = (name: string, args: number[]): number => {
      const a0 = args[0];
      const a1 = args[1];
      let res: number;
      switch (name) {
        case 'sin': res = Math.sin(toRad(a0)); break;
        case 'cos': res = Math.cos(toRad(a0)); break;
        case 'tan':
        case 'tg': res = Math.tan(toRad(a0)); break;
        case 'cot':
        case 'ctg': {
          const t = Math.tan(toRad(a0));
          res = Math.abs(t) < 1e-15 ? NaN : 1 / t;
          break;
        }
        case 'sec': res = 1 / Math.cos(toRad(a0)); break;
        case 'csc': res = 1 / Math.sin(toRad(a0)); break;
        case 'asin':
        case 'arcsin': res = fromRad(Math.asin(a0)); break;
        case 'acos':
        case 'arccos': res = fromRad(Math.acos(a0)); break;
        case 'atan':
        case 'arctg': res = fromRad(Math.atan(a0)); break;
        case 'acot':
        case 'arcctg': res = fromRad(Math.PI / 2 - Math.atan(a0)); break;
        case 'sinh': res = Math.sinh(a0); break;
        case 'cosh': res = Math.cosh(a0); break;
        case 'tanh': res = Math.tanh(a0); break;
        case 'asinh': res = Math.asinh(a0); break;
        case 'acosh': res = Math.acosh(a0); break;
        case 'atanh': res = Math.atanh(a0); break;
        case 'sqrt':
          if (a0 < 0) throw new Error('Pierwiastek z liczby ujemnej (rzeczywisty)');
          res = Math.sqrt(a0);
          break;
        case 'cbrt': res = Math.cbrt(a0); break;
        case 'root':
          if (args.length < 2) throw new Error('Funkcja root(stopień, liczba) wymaga 2 argumentów');
          if (a1 < 0 && Math.round(a0) % 2 === 0) throw new Error('Parzysty pierwiastek z liczby ujemnej');
          res = a1 < 0 ? -Math.pow(-a1, 1 / a0) : Math.pow(a1, 1 / a0);
          break;
        case 'abs': res = Math.abs(a0); break;
        case 'ln':
          if (a0 <= 0) throw new Error('Logarytm wymaga argumentu dodatniego');
          res = Math.log(a0);
          break;
        case 'log':
        case 'log10':
          if (a0 <= 0) throw new Error('Logarytm wymaga argumentu dodatniego');
          res = Math.log10(a0);
          break;
        case 'log2':
          if (a0 <= 0) throw new Error('Logarytm wymaga argumentu dodatniego');
          res = Math.log2(a0);
          break;
        case 'logb':
          if (args.length < 2) throw new Error('Funkcja logb(podstawa, liczba) wymaga 2 argumentów');
          if (a0 <= 0 || a0 === 1 || a1 <= 0) throw new Error('Nieprawidłowa podstawa lub argument logarytmu');
          res = Math.log(a1) / Math.log(a0);
          break;
        case 'exp': res = Math.exp(a0); break;
        case 'floor': res = Math.floor(a0); break;
        case 'ceil': res = Math.ceil(a0); break;
        case 'round': res = Math.round(a0); break;
        case 'sign': res = Math.sign(a0); break;
        case 'mod':
          if (args.length < 2) throw new Error('Funkcja mod(a, b) wymaga 2 argumentów');
          res = ((a0 % a1) + a1) % a1;
          break;
        case 'ncr':
          if (args.length < 2) throw new Error('Funkcja nCr(n, r) wymaga 2 argumentów');
          res = nCr(a0, a1);
          break;
        case 'npr':
          if (args.length < 2) throw new Error('Funkcja nPr(n, r) wymaga 2 argumentów');
          res = nPr(a0, a1);
          break;
        case 'gcd':
        case 'nwd':
          if (args.length < 2) throw new Error('Funkcja NWD(a, b) wymaga 2 argumentów');
          res = gcdInt(a0, a1);
          break;
        case 'lcm':
        case 'nww':
          if (args.length < 2) throw new Error('Funkcja NWW(a, b) wymaga 2 argumentów');
          res = lcmInt(a0, a1);
          break;
        default:
          throw new Error(`Nieznana funkcja: ${name}`);
      }
      if (steps.length < 10) {
        const argsStr = args.map((v) => formatNumber(v)).join(', ');
        steps.push(`${name}(${argsStr}) = ${formatNumber(res)}`);
      }
      return res;
    };

    const parseExpression = (): number => parseAddSub();

    const parseAddSub = (): number => {
      let left = parseMulDiv();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[+-]$/)) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseMulDiv();
        const next = op === '+' ? left + right : left - right;
        if (steps.length < 10) {
          steps.push(`${formatNumber(left)} ${op} ${formatNumber(right)} = ${formatNumber(next)}`);
        }
        left = next;
      }
      return left;
    };

    const parseMulDiv = (): number => {
      let left = parseUnary();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value.match(/^[*/]$/)) {
        const op = (consume() as { type: 'op'; value: string }).value;
        const right = parseUnary();
        if (op === '/' && right === 0) throw new Error('Dzielenie przez zero');
        const next = op === '*' ? left * right : left / right;
        if (steps.length < 10) {
          steps.push(`${formatNumber(left)} ${op === '*' ? '×' : '÷'} ${formatNumber(right)} = ${formatNumber(next)}`);
        }
        left = next;
      }
      return left;
    };

    // Unary +/- has LOWER precedence than power (standard math: -x^2 = -(x^2))
    const parseUnary = (): number => {
      const tok = peek();
      if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        const val = parseUnary();
        return tok.value === '-' ? -val : val;
      }
      return parsePower();
    };

    const parsePower = (): number => {
      const base = parsePostfix();
      const tok = peek();
      if (tok?.type === 'op' && tok.value === '^') {
        consume();
        const exp = parseUnary(); // right-associative, allows 2^-3
        const res = Math.pow(base, exp);
        if (steps.length < 10) {
          steps.push(`${formatNumber(base)}^${formatNumber(exp)} = ${formatNumber(res)}`);
        }
        return res;
      }
      return base;
    };

    const parsePostfix = (): number => {
      let val = parsePrimary();
      while (peek()?.type === 'percent' || peek()?.type === 'fact') {
        const tok = consume();
        if (tok.type === 'percent') {
          val = val / 100;
        } else if (tok.type === 'fact') {
          const f = factorial(val);
          if (Number.isNaN(f)) throw new Error('Błędny argument silni');
          if (steps.length < 10) {
            steps.push(`${formatNumber(val)}! = ${formatNumber(f)}`);
          }
          val = f;
        }
      }
      return val;
    };

    const parsePrimary = (): number => {
      const tok = peek();
      if (!tok) throw new Error('Nieoczekiwany koniec wyrażenia');

      if (tok.type === 'num') {
        consume();
        return tok.value;
      }

      if (tok.type === 'lparen') {
        consume();
        const val = parseExpression();
        if (peek()?.type !== 'rparen') {
          throw new Error('Brak zamykającego nawiasu ")"');
        }
        consume();
        return val;
      }

      if (tok.type === 'ident') {
        consume();
        const name = tok.value;
        if (peek()?.type === 'lparen') {
          consume(); // '('
          const args: number[] = [];
          if (peek()?.type !== 'rparen') {
            args.push(parseExpression());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseExpression());
            }
          }
          if (peek()?.type !== 'rparen') {
            throw new Error(`Brak zamykającego nawiasu dla ${name}(...)`);
          }
          consume();
          return callFunction(name, args);
        }

        if (name === 'pi') return Math.PI;
        if (name === 'e') return Math.E;
        if (name === 'phi') return (1 + Math.sqrt(5)) / 2;
        if (name === 'ans') return ansVal;
        if (options.vars && Object.prototype.hasOwnProperty.call(options.vars, name)) {
          return options.vars[name];
        }
        if (name === 'x') {
          if (xVal === undefined) throw new Error('Zmienna "x" jest dostępna w zakładce Równania i Funkcje');
          return xVal;
        }
        const split = splitConstantPrefixIdent(name, xVal !== undefined);
        if (split) {
          // Zwróć wartość stałej
          if (split[0] === 'x' && xVal !== undefined) return xVal;
        }
        throw new Error(`Nieznany symbol: "${name}"`);
      }

      throw new Error('Nieprawidłowa składnia wyrażenia');
    };

    const value = parseExpression();
    if (pos < tokens.length) {
      throw new Error('Nieoczekiwany fragment na końcu wyrażenia');
    }

    const formatted = formatNumber(value);
    const fraction = decimalToFraction(value);
    return { value, formatted, fraction, steps };
  } catch (err) {
    return {
      value: NaN,
      formatted: 'Błąd',
      fraction: null,
      steps: [],
      error: err instanceof Error ? err.message : 'Błąd obliczeń',
    };
  }
}

/**
 * Rozwiązuje równanie jednej zmiennej (np. "2x + 5 = 13", "x^2 - 5x + 6 = 0", "sin(x) = 0.5")
 * wraz z polskim opisem krok po kroku (styl Photomath).
 */
export function solveSingleVariableEquation(rawEq: string, angleMode: AngleMode = 'DEG'): EquationSolution {
  const cleaned = rawEq.trim();
  if (!cleaned) {
    return { title: 'Równanie', steps: [], answer: '', roots: [], error: 'Wpisz równanie, np. 2x^2 - 5x + 2 = 0' };
  }

  const parts = cleaned.split('=');
  if (parts.length > 2) {
    return { title: 'Równanie', steps: [], answer: '', roots: [], error: 'Równanie może zawierać najwyżej jeden znak "="' };
  }
  const lhs = parts[0].trim();
  const rhs = parts.length === 2 ? parts[1].trim() : '0';
  if (!lhs || !rhs) {
    return { title: 'Równanie', steps: [], answer: '', roots: [], error: 'Uzupełnij obie strony równania' };
  }

  const diffExpr = `(${lhs}) - (${rhs})`;
  const f = (x: number): number => evaluateExpression(diffExpr, { angleMode, x }).value;

  const f0 = f(0);
  const f1 = f(1);
  const fm1 = f(-1);
  const f2 = f(2);
  const fm2 = f(-2);

  if ([f0, f1, fm1, f2, fm2].every((v) => Number.isFinite(v))) {
    // Sprawdź czy F(x) jest wielomianem stopnia <= 2: F(x) = a*x^2 + b*x + c
    const c = f0;
    const a = (f1 + fm1 - 2 * c) / 2;
    const b = (f1 - fm1) / 2;

    const err2 = Math.abs(f2 - (4 * a + 2 * b + c));
    const errM2 = Math.abs(fm2 - (4 * a - 2 * b + c));
    const errHalf = Math.abs(f(0.5) - (0.25 * a + 0.5 * b + c));

    if (err2 < 1e-7 && errM2 < 1e-7 && errHalf < 1e-7) {
      const steps: string[] = [`Przenosimy wszystko na lewą stronę: (${lhs}) - (${rhs}) = 0`];

      if (Math.abs(a) < 1e-10) {
        // Równanie liniowe: b*x + c = 0
        if (Math.abs(b) < 1e-10) {
          if (Math.abs(c) < 1e-10) {
            steps.push('Wyrażenie upraszcza się do tożsamości 0 = 0.');
            return { title: 'Równanie tożsamościowe', steps, answer: 'x ∈ ℝ (nieskończenie wiele rozwiązań)', roots: [] };
          }
          steps.push(`Otrzymujemy sprzeczność: ${formatNumber(c)} = 0.`);
          return { title: 'Równanie sprzeczne', steps, answer: 'Brak rozwiązań (x ∈ ∅)', roots: [] };
        }
        const root = -c / b;
        const frac = decimalToFraction(root);
        steps.push(`Postać liniowa: ${formatNumber(b)}x ${c >= 0 ? '+' : '-'} ${formatNumber(Math.abs(c))} = 0`);
        steps.push(`Przenosimy wyraz wolny: ${formatNumber(b)}x = ${formatNumber(-c)}`);
        steps.push(`Dzielimy obie strony przez ${formatNumber(b)}: x = ${formatNumber(-c)} / ${formatNumber(b)}`);
        const ansStr = frac && frac !== formatNumber(root) ? `x = ${frac} ≈ ${formatNumber(root)}` : `x = ${formatNumber(root)}`;
        return { title: 'Równanie liniowe', steps, answer: ansStr, roots: [root] };
      }

      // Równanie kwadratowe: a*x^2 + b*x + c = 0
      const aS = formatNumber(a);
      const bS = b === 0 ? '' : b > 0 ? ` + ${formatNumber(b)}x` : ` - ${formatNumber(Math.abs(b))}x`;
      const cS = c === 0 ? '' : c > 0 ? ` + ${formatNumber(c)}` : ` - ${formatNumber(Math.abs(c))}`;
      steps.push(`Postać ogólna: ${aS}x²${bS}${cS} = 0`);
      steps.push(`Współczynniki: a = ${formatNumber(a)}, b = ${formatNumber(b)}, c = ${formatNumber(c)}`);

      const delta = b * b - 4 * a * c;
      steps.push(`Wyróżnik Δ = b² - 4ac = (${formatNumber(b)})² - 4·(${formatNumber(a)})·(${formatNumber(c)}) = ${formatNumber(delta)}`);

      if (delta > 1e-10) {
        const sqrtDelta = Math.sqrt(delta);
        const x1 = (-b - sqrtDelta) / (2 * a);
        const x2 = (-b + sqrtDelta) / (2 * a);
        const f1Str = decimalToFraction(x1);
        const f2Str = decimalToFraction(x2);
        steps.push(`√Δ = ${formatNumber(sqrtDelta)}`);
        steps.push(`x₁ = (-b - √Δ) / (2a) = ${f1Str && f1Str !== formatNumber(x1) ? `${f1Str} (≈ ${formatNumber(x1)})` : formatNumber(x1)}`);
        steps.push(`x₂ = (-b + √Δ) / (2a) = ${f2Str && f2Str !== formatNumber(x2) ? `${f2Str} (≈ ${formatNumber(x2)})` : formatNumber(x2)}`);
        const r1 = f1Str && f1Str !== formatNumber(x1) ? `${f1Str} ≈ ${formatNumber(x1)}` : formatNumber(x1);
        const r2 = f2Str && f2Str !== formatNumber(x2) ? `${f2Str} ≈ ${formatNumber(x2)}` : formatNumber(x2);
        return {
          title: 'Równanie kwadratowe (Δ > 0)',
          steps,
          answer: `x₁ = ${r1}   |   x₂ = ${r2}`,
          roots: [x1, x2].sort((u, v) => u - v),
        };
      } else if (Math.abs(delta) <= 1e-10) {
        const x0 = -b / (2 * a);
        const f0Str = decimalToFraction(x0);
        steps.push('Δ = 0 — równanie ma jedno podwójne rozwiązanie:');
        steps.push(`x₀ = -b / (2a) = ${formatNumber(x0)}`);
        const r0 = f0Str && f0Str !== formatNumber(x0) ? `${f0Str} ≈ ${formatNumber(x0)}` : formatNumber(x0);
        return {
          title: 'Równanie kwadratowe (Δ = 0)',
          steps,
          answer: `x₀ = ${r0}`,
          roots: [x0],
        };
      } else {
        const re = -b / (2 * a);
        const im = Math.sqrt(-delta) / Math.abs(2 * a);
        steps.push('Δ < 0 — brak pierwiastków rzeczywistych. Rozwiązania w zbiorze liczb zespolonych ℂ:');
        steps.push(`Re(x) = -b/(2a) = ${formatNumber(re)},   Im(x) = √|Δ|/(2a) = ${formatNumber(im)}`);
        return {
          title: 'Równanie kwadratowe (Δ < 0, zespolone)',
          steps,
          answer: `x₁,₂ = ${formatNumber(re)} ± ${formatNumber(im)}i`,
          roots: [],
        };
      }
    }
  }

  // Ogólne równanie nieliniowe — wyszukiwanie numeryczne w przedziale [-50, 50]
  const foundRoots = findNumericRoots(diffExpr, -50, 50, 1000, angleMode);
  const steps = [
    `Sprowadzamy do postaci f(x) = (${lhs}) - (${rhs}) = 0`,
    'Zastosowano numeryczną metodę bisekcji w przedziale [-50, 50].',
  ];
  if (foundRoots.length === 0) {
    return {
      title: 'Równanie nieliniowe',
      steps,
      answer: 'Nie znaleziono pierwiastków rzeczywistych w przedziale [-50, 50]',
      roots: [],
    };
  }
  const formattedRoots = foundRoots.slice(0, 6).map((r, idx) => {
    const frac = decimalToFraction(r);
    return `x${idx + 1} ≈ ${frac && frac !== formatNumber(r) ? `${frac} (${formatNumber(r)})` : formatNumber(r)}`;
  });
  return {
    title: 'Równanie nieliniowe (rozwiązanie numeryczne)',
    steps,
    answer: formattedRoots.join('  |  '),
    roots: foundRoots,
  };
}

/**
 * Rozwiązuje układ 2 równań liniowych metodą wyznaczników (Cramera):
 * a1*x + b1*y = c1
 * a2*x + b2*y = c2
 */
export function solveLinearSystem2x2(
  a1: number,
  b1: number,
  c1: number,
  a2: number,
  b2: number,
  c2: number
): EquationSolution {
  if ([a1, b1, c1, a2, b2, c2].some((v) => !Number.isFinite(v))) {
    return { title: 'Układ równań', steps: [], answer: '', roots: [], error: 'Wprowadź poprawne liczby we wszystkich polach' };
  }

  const w = a1 * b2 - a2 * b1;
  const wx = c1 * b2 - c2 * b1;
  const wy = a1 * c2 - a2 * c1;

  const steps: string[] = [
    `Układ: ${formatNumber(a1)}x + ${formatNumber(b1)}y = ${formatNumber(c1)}  oraz  ${formatNumber(a2)}x + ${formatNumber(b2)}y = ${formatNumber(c2)}`,
    `Wyznacznik główny W = (${formatNumber(a1)})·(${formatNumber(b2)}) - (${formatNumber(a2)})·(${formatNumber(b1)}) = ${formatNumber(w)}`,
    `Wyznacznik Wx = (${formatNumber(c1)})·(${formatNumber(b2)}) - (${formatNumber(c2)})·(${formatNumber(b1)}) = ${formatNumber(wx)}`,
    `Wyznacznik Wy = (${formatNumber(a1)})·(${formatNumber(c2)}) - (${formatNumber(a2)})·(${formatNumber(c1)}) = ${formatNumber(wy)}`,
  ];

  if (Math.abs(w) < 1e-12) {
    if (Math.abs(wx) < 1e-12 && Math.abs(wy) < 1e-12) {
      steps.push('W = 0, Wx = 0 i Wy = 0 → układ nieoznaczony (nieskończenie wiele rozwiązań).');
      return { title: 'Układ nieoznaczony', steps, answer: 'Nieskończenie wiele rozwiązań', roots: [] };
    }
    steps.push('W = 0 oraz Wx ≠ 0 lub Wy ≠ 0 → układ sprzeczny.');
    return { title: 'Układ sprzeczny', steps, answer: 'Brak rozwiązań', roots: [] };
  }

  const x = wx / w;
  const y = wy / w;
  const fx = decimalToFraction(x);
  const fy = decimalToFraction(y);
  const xStr = fx && fx !== formatNumber(x) ? `${fx} ≈ ${formatNumber(x)}` : formatNumber(x);
  const yStr = fy && fy !== formatNumber(y) ? `${fy} ≈ ${formatNumber(y)}` : formatNumber(y);

  steps.push(`x = Wx / W = ${formatNumber(wx)} / ${formatNumber(w)} = ${xStr}`);
  steps.push(`y = Wy / W = ${formatNumber(wy)} / ${formatNumber(w)} = ${yStr}`);

  return {
    title: 'Układ równań (metoda wyznaczników)',
    steps,
    answer: `x = ${xStr},   y = ${yStr}`,
    roots: [x, y],
  };
}

const CANONICAL_VAR_ORDER = ['x', 'y', 'z', 'w', 't', 'u', 'v', 'a', 'b', 'c', 'm', 'n', 'p', 'q'];

export function extractVariables(expressions: string[]): string[] {
  const found = new Set<string>();
  const reserved = new Set(['pi', 'e', 'phi', 'ans']);
  for (const expr of expressions) {
    if (!expr.trim()) continue;
    try {
      const tokens = tokenize(expr, true);
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok.type === 'ident') {
          const nextIsParen = tokens[i + 1]?.type === 'lparen';
          if (!nextIsParen && !isFunctionName(tok.value) && !reserved.has(tok.value)) {
            found.add(tok.value);
          }
        }
      }
    } catch {
      // ignoruj błędną składnię podczas ekstrakcji zmiennych
    }
  }
  return Array.from(found).sort((a, b) => {
    const ia = CANONICAL_VAR_ORDER.indexOf(a);
    const ib = CANONICAL_VAR_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

function solveLinearDense(A: number[][], b: number[]): { status: 'unique' | 'inconsistent' | 'indeterminate'; x: number[] } {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > maxAbs) {
        maxAbs = Math.abs(M[r][col]);
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-10) {
      // Sprawdź sprzeczność w pozostałych wierszach
      for (let r = col; r < n; r++) {
        const rowZero = M[r].slice(0, n).every((v) => Math.abs(v) < 1e-9);
        if (rowZero && Math.abs(M[r][n]) > 1e-7) {
          return { status: 'inconsistent', x: [] };
        }
      }
      return { status: 'indeterminate', x: [] };
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      if (Math.abs(factor) < 1e-14) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    if (Math.abs(M[i][i]) < 1e-10) {
      return Math.abs(sum) > 1e-7
        ? { status: 'inconsistent', x: [] }
        : { status: 'indeterminate', x: [] };
    }
    x[i] = sum / M[i][i];
  }
  return { status: 'unique', x };
}

function formatVarAssignment(varName: string, val: number): string {
  const cleaned = Math.abs(val) < 1e-10 ? 0 : Math.abs(val - Math.round(val)) < 1e-8 ? Math.round(val) : val;
  const frac = decimalToFraction(cleaned);
  const decStr = formatNumber(cleaned);
  if (frac && frac !== decStr) {
    return `${varName} = ${frac} ≈ ${decStr}`;
  }
  return `${varName} = ${decStr}`;
}

/**
 * Uniwersalny solver układów równań dla dowolnej liczby niewiadomych (x, y, z, w, ...)
 * obsługujący zarówno układy liniowe (eliminacja Gaussa), jak i nieliniowe z potęgami (Newton-Raphson).
 */
export function solveEquationSystem(
  rawEquations: string[],
  angleMode: AngleMode = 'DEG'
): SystemSolution {
  const eqs = rawEquations.map((e) => e.trim()).filter(Boolean);
  if (eqs.length < 2) {
    return {
      title: 'Układ równań',
      variables: [],
      steps: [],
      answers: [],
      solutions: [],
      error: 'Wpisz co najmniej 2 równania',
    };
  }

  const diffExprs: string[] = [];
  for (const eq of eqs) {
    const parts = eq.split('=');
    if (parts.length > 2) {
      return {
        title: 'Układ równań',
        variables: [],
        steps: [],
        answers: [],
        solutions: [],
        error: `Równanie "${eq}" zawiera więcej niż jeden znak "="`,
      };
    }
    const lhs = parts[0].trim();
    const rhs = parts.length === 2 ? parts[1].trim() : '0';
    if (!lhs || !rhs) {
      return {
        title: 'Układ równań',
        variables: [],
        steps: [],
        answers: [],
        solutions: [],
        error: `Uzupełnij obie strony równania "${eq}"`,
      };
    }
    diffExprs.push(`(${lhs}) - (${rhs})`);
  }

  const vars = extractVariables(diffExprs);
  if (vars.length === 0) {
    return {
      title: 'Układ równań',
      variables: [],
      steps: [],
      answers: [],
      solutions: [],
      error: 'Nie wykryto żadnej zmiennej (użyj np. x, y, z, w)',
    };
  }

  const evalVec = (v: number[]): number[] => {
    const map: Record<string, number> = {};
    for (let j = 0; j < vars.length; j++) map[vars[j]] = v[j];
    return diffExprs.map((expr) =>
      evaluateExpression(expr, { angleMode, vars: map, splitImplicitVars: true }).value
    );
  };

  const n = vars.length;
  const m = diffExprs.length;

  // Test błędu składniowego przed analizą
  const testPoint = new Array(n).fill(1.2345);
  const probeMap: Record<string, number> = {};
  vars.forEach((vr, idx) => { probeMap[vr] = testPoint[idx]; });
  for (const expr of diffExprs) {
    const r = evaluateExpression(expr, { angleMode, vars: probeMap, splitImplicitVars: true });
    if (r.error && r.error.includes('Nieznany')) {
      return { title: 'Układ równań', variables: vars, steps: [], answers: [], solutions: [], error: r.error };
    }
  }

  // Test liniowości układu: F(v) ≈ A*v - b
  const zeros = new Array(n).fill(0);
  const f0 = evalVec(zeros);
  let isLinear = f0.every((val) => Number.isFinite(val));
  const A: number[][] = Array.from({ length: m }, () => new Array(n).fill(0));
  const b: number[] = f0.map((val) => -val);

  if (isLinear) {
    for (let j = 0; j < n; j++) {
      const ej = new Array(n).fill(0);
      ej[j] = 1;
      const fej = evalVec(ej);
      if (fej.some((val) => !Number.isFinite(val))) {
        isLinear = false;
        break;
      }
      for (let i = 0; i < m; i++) {
        A[i][j] = fej[i] - f0[i];
      }
    }
  }

  if (isLinear) {
    const checkSeeds = [
      vars.map((_, j) => 1.3 + j * 0.41),
      vars.map((_, j) => -0.7 - j * 0.63),
      vars.map((_, j) => (j % 2 === 0 ? 2.1 : -1.5) + j * 0.25),
    ];
    for (const vec of checkSeeds) {
      const fVec = evalVec(vec);
      for (let i = 0; i < m; i++) {
        let linVal = f0[i];
        for (let j = 0; j < n; j++) linVal += A[i][j] * vec[j];
        if (!Number.isFinite(fVec[i]) || Math.abs(fVec[i] - linVal) > 1e-6) {
          isLinear = false;
          break;
        }
      }
      if (!isLinear) break;
    }
  }

  if (m !== n) {
    return {
      title: `Układ równań (${m} równania, ${n} niewiadome)`,
      variables: vars,
      steps: [
        `Wykryte zmienne (${n}): ${vars.join(', ')}`,
        `Liczba równań (${m}) różni się od liczby niewiadomych (${n}).`,
      ],
      answers: [],
      solutions: [],
      error: `Dla jednoznacznego rozwiązania liczba równań (${m}) powinna być równa liczbie niewiadomych (${n}: ${vars.join(', ')}).`,
    };
  }

  const steps: string[] = [
    `Wykryte niewiadome (${n}): ${vars.join(', ')}`,
    ...eqs.map((e, i) => `Równanie ${i + 1}: ${e}`),
  ];

  // Przypadek A: Układ liniowy (eliminacja Gaussa)
  if (isLinear) {
    steps.push('Rozpoznano układ równań liniowych — zastosowano metodę eliminacji Gaussa.');
    const res = solveLinearDense(A, b);
    if (res.status === 'inconsistent') {
      steps.push('W trakcie eliminacji uzyskano równanie sprzeczne (0 = stała ≠ 0).');
      return {
        title: `Układ liniowy (${n} niewiadome) — sprzeczny`,
        variables: vars,
        steps,
        answers: ['Brak rozwiązań (układ sprzeczny)'],
        solutions: [],
      };
    }
    if (res.status === 'indeterminate') {
      steps.push('Wyznacznik układu wynosi 0 przy zerowych kolumnach wyrazów wolnych — układ nieoznaczony.');
      return {
        title: `Układ liniowy (${n} niewiadome) — nieoznaczony`,
        variables: vars,
        steps,
        answers: ['Nieskończenie wiele rozwiązań (układ nieoznaczony)'],
        solutions: [],
      };
    }

    const solObj: Record<string, number> = {};
    const formattedParts: string[] = [];
    for (let j = 0; j < n; j++) {
      const cleaned = Math.abs(res.x[j]) < 1e-10 ? 0 : res.x[j];
      solObj[vars[j]] = cleaned;
      const assign = formatVarAssignment(vars[j], cleaned);
      formattedParts.push(assign);
      steps.push(`Wyznaczono: ${assign}`);
    }
    return {
      title: `Układ liniowy (${vars.join(', ')})`,
      variables: vars,
      steps,
      answers: [formattedParts.join('   |   ')],
      solutions: [solObj],
    };
  }

  // Przypadek B: Układ nieliniowy (potęgi, iloczyny zmiennych, pierwiastki itp.) -> Newton-Raphson z wieloma startami
  steps.push('Rozpoznano układ nieliniowy (z potęgami lub nieliniowymi wyrazami) — uruchomiono numeryczną metodę Newtona-Raphsona.');

  const seeds: number[][] = [];
  seeds.push(new Array(n).fill(0));
  seeds.push(new Array(n).fill(1));
  seeds.push(new Array(n).fill(-1));
  if (n === 2) {
    const grid2 = [-4.5, -2.5, -1, 0.2, 1.5, 3.2, 5];
    for (const a of grid2) {
      for (const b2 of grid2) {
        seeds.push([a, b2]);
      }
    }
  } else if (n === 3) {
    const grid3 = [-3.2, -0.7, 1.4, 3.8];
    for (const a of grid3) {
      for (const b2 of grid3) {
        for (const c of grid3) {
          seeds.push([a, b2, c]);
        }
      }
    }
    seeds.push([1, 2, 3], [2, 1, 3], [-1, 2, 3], [1, -2, 3], [-2, -1, 3]);
  } else {
    const primes = [2.1, 3.3, 5.7, 7.1, 11.3, 13.7];
    for (let sIdx = 0; sIdx < 96; sIdx++) {
      const vec: number[] = [];
      for (let j = 0; j < n; j++) {
        const angle = (sIdx + 1) * primes[j % primes.length];
        vec.push(4.5 * Math.sin(angle));
      }
      seeds.push(vec);
    }
  }

  const foundVectors: number[][] = [];
  const h = 1e-6;

  for (const seed of seeds) {
    let v = [...seed];
    let converged = false;

    for (let iter = 0; iter < 45; iter++) {
      const fv = evalVec(v);
      if (fv.some((val) => !Number.isFinite(val))) break;
      const normInf = Math.max(...fv.map((val) => Math.abs(val)));
      if (normInf < 1e-9) {
        converged = true;
        break;
      }
      const norm2 = fv.reduce((acc, val) => acc + val * val, 0);

      // Numeryczny Jacobian różnicami centralnymi
      const J: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
      let jacOk = true;
      for (let j = 0; j < n; j++) {
        const vp = [...v];
        const vm = [...v];
        vp[j] += h;
        vm[j] -= h;
        const fp = evalVec(vp);
        const fm = evalVec(vm);
        for (let i = 0; i < n; i++) {
          if (!Number.isFinite(fp[i]) || !Number.isFinite(fm[i])) {
            jacOk = false;
            break;
          }
          J[i][j] = (fp[i] - fm[i]) / (2 * h);
        }
        if (!jacOk) break;
      }
      if (!jacOk) break;

      const negF = fv.map((val) => -val);
      let stepRes = solveLinearDense(J, negF);
      if (stepRes.status !== 'unique') {
        // Lekka regularyzacja Levenberga-Marquardta przy osobliwym Jacobianie
        const regJ = J.map((row, ri) => row.map((val, ci) => (ri === ci ? val + 1e-5 : val)));
        stepRes = solveLinearDense(regJ, negF);
        if (stepRes.status !== 'unique') break;
      }

      // Line search (tłumienie kroku)
      let alpha = 1.0;
      let accepted = false;
      for (let ls = 0; ls < 8; ls++) {
        const cand = v.map((val, j) => val + alpha * stepRes.x[j]);
        const fCand = evalVec(cand);
        if (fCand.every((val) => Number.isFinite(val))) {
          const candNorm2 = fCand.reduce((acc, val) => acc + val * val, 0);
          if (candNorm2 < norm2 || alpha < 0.02) {
            v = cand;
            accepted = true;
            break;
          }
        }
        alpha *= 0.5;
      }
      if (!accepted) break;
      if (Math.max(...stepRes.x.map((d) => Math.abs(d))) * alpha < 1e-10) {
        const check = evalVec(v);
        if (check.every((val) => Number.isFinite(val)) && Math.max(...check.map(Math.abs)) < 1e-6) {
          converged = true;
        }
        break;
      }
    }

    if (converged) {
      const fCheck = evalVec(v);
      const maxRes = Math.max(...fCheck.map((val) => (Number.isFinite(val) ? Math.abs(val) : Infinity)));
      if (maxRes < 1e-5 && v.every((val) => Number.isFinite(val) && Math.abs(val) < 1e6)) {
        const cleanedVec = v.map((val) =>
          Math.abs(val) < 1e-9 ? 0 : Math.abs(val - Math.round(val)) < 1e-7 ? Math.round(val) : val
        );
        const isDup = foundVectors.some((existing) => {
          const dist = Math.hypot(...existing.map((ev, j) => ev - cleanedVec[j]));
          return dist < 1e-3;
        });
        if (!isDup) {
          foundVectors.push(cleanedVec);
          if (foundVectors.length >= 8) break;
        }
      }
    }
  }

  if (foundVectors.length === 0) {
    steps.push('Nie udało się znaleźć rzeczywistego rozwiązania spełniającego wszystkie równania jednocześnie.');
    return {
      title: `Układ nieliniowy (${vars.join(', ')})`,
      variables: vars,
      steps,
      answers: ['Brak znalezionych rozwiązań rzeczywistych'],
      solutions: [],
    };
  }

  foundVectors.sort((u, w) => {
    for (let i = 0; i < n; i++) {
      if (Math.abs(u[i] - w[i]) > 1e-4) return u[i] - w[i];
    }
    return 0;
  });

  const solutions: Record<string, number>[] = [];
  const answers: string[] = [];

  foundVectors.forEach((vec, idx) => {
    const obj: Record<string, number> = {};
    const parts: string[] = [];
    for (let j = 0; j < n; j++) {
      obj[vars[j]] = vec[j];
      parts.push(formatVarAssignment(vars[j], vec[j]));
    }
    solutions.push(obj);
    const ansLine = parts.join('   |   ');
    answers.push(ansLine);
    steps.push(`Rozwiązanie #${idx + 1} (zweryfikowane numerycznie): ${ansLine}`);
  });

  return {
    title: `Układ nieliniowy (${vars.join(', ')}) — znaleziono ${foundVectors.length} rozw.`,
    variables: vars,
    steps,
    answers,
    solutions,
  };
}

/**
 * Parsuje dowolne równanie okręgu wpisane przez użytkownika, np.:
 * (x - 2)^2 + (y + 1)^2 = 16, (x - 3)^2 + (y - 2)^2 = 0, x^2 + y^2 - 4x + 6y - 3 = 0
 */
export function parseCircleEquation(rawEq: string): ParsedCircle {
  const cleaned = rawEq.trim();
  if (!cleaned) {
    return {
      valid: false,
      isPoint: false,
      a: 0,
      b: 0,
      r: 0,
      canonicalEq: '',
      generalEq: '',
      error: 'Wpisz równanie okręgu, np. (x - 2)² + (y + 1)² = 16 lub = 0',
    };
  }

  const parts = cleaned.split('=');
  if (parts.length > 2) {
    return {
      valid: false,
      isPoint: false,
      a: 0,
      b: 0,
      r: 0,
      canonicalEq: '',
      generalEq: '',
      error: 'Równanie może zawierać tylko jeden znak "="',
    };
  }
  const lhs = parts[0].trim();
  const rhs = parts.length === 2 ? parts[1].trim() : '0';
  if (!lhs || !rhs) {
    return {
      valid: false,
      isPoint: false,
      a: 0,
      b: 0,
      r: 0,
      canonicalEq: '',
      generalEq: '',
      error: 'Uzupełnij obie strony równania okręgu',
    };
  }

  const diffExpr = `(${lhs}) - (${rhs})`;
  const evalXY = (x: number, y: number) =>
    evaluateExpression(diffExpr, { vars: { x, y }, splitImplicitVars: true });

  const r00 = evalXY(0, 0);
  if (r00.error || !Number.isFinite(r00.value)) {
    return {
      valid: false,
      isPoint: false,
      a: 0,
      b: 0,
      r: 0,
      canonicalEq: '',
      generalEq: '',
      error: r00.error || 'Błąd składni równania okręgu',
    };
  }

  const f00 = r00.value;
  const f10 = evalXY(1, 0).value;
  const fm10 = evalXY(-1, 0).value;
  const f01 = evalXY(0, 1).value;
  const f0m1 = evalXY(0, -1).value;
  const f11 = evalXY(1, 1).value;

  if (![f10, fm10, f01, f0m1, f11].every(Number.isFinite)) {
    return {
      valid: false,
      isPoint: false,
      a: 0,
      b: 0,
      r: 0,
      canonicalEq: '',
      generalEq: '',
      error: 'Nieprawidłowe wartości w równaniu',
    };
  }

  // F(x, y) = A x² + B xy + C y² + D x + E y + F0
  const F0 = f00;
  const A = (f10 + fm10 - 2 * F0) / 2;
  const D = (f10 - fm10) / 2;
  const C = (f01 + f0m1 - 2 * F0) / 2;
  const E = (f01 - f0m1) / 2;
  const B = f11 - A - C - D - E - F0;

  // Weryfikacja, czy F(x, y) jest dokładnie wielomianem stopnia 2
  const checkPts: [number, number][] = [
    [2, -1],
    [-1.5, 2.5],
  ];
  for (const [cx, cy] of checkPts) {
    const actual = evalXY(cx, cy).value;
    const expected = A * cx * cx + B * cx * cy + C * cy * cy + D * cx + E * cy + F0;
    if (!Number.isFinite(actual) || Math.abs(actual - expected) > 1e-5) {
      return {
        valid: false,
        isPoint: false,
        a: 0,
        b: 0,
        r: 0,
        canonicalEq: '',
        generalEq: '',
        error: 'To równanie nie jest równaniem okręgu (stopień ≠ 2)',
      };
    }
  }

  if (Math.abs(A) < 1e-9 || Math.abs(A - C) > 1e-5 || Math.abs(B) > 1e-5) {
    return {
      valid: false,
      isPoint: false,
      a: 0,
      b: 0,
      r: 0,
      canonicalEq: '',
      generalEq: '',
      error: 'Współczynniki przy x² i y² muszą być równe i niezerowe (brak wyrazu xy)',
    };
  }

  const dNorm = D / A;
  const eNorm = E / A;
  const fNorm = F0 / A;
  const centerA = Math.abs(dNorm) < 1e-12 ? 0 : -dNorm / 2;
  const centerB = Math.abs(eNorm) < 1e-12 ? 0 : -eNorm / 2;
  const rSq = centerA * centerA + centerB * centerB - fNorm;

  const fmtPart = (v: number, sym: string) =>
    Math.abs(v) < 1e-10 ? sym : v > 0 ? `(${sym} − ${formatNumber(v)})` : `(${sym} + ${formatNumber(-v)})`;
  const fmtLinear = (coef: number, sym: string) =>
    Math.abs(coef) < 1e-10 ? '' : coef > 0 ? ` + ${formatNumber(coef)}${sym}` : ` − ${formatNumber(-coef)}${sym}`;
  const fmtConst = (val: number) =>
    Math.abs(val) < 1e-10 ? '' : val > 0 ? ` + ${formatNumber(val)}` : ` − ${formatNumber(-val)}`;

  if (rSq < -1e-9) {
    return {
      valid: false,
      isPoint: false,
      a: centerA,
      b: centerB,
      r: 0,
      canonicalEq: `${fmtPart(centerA, 'x')}² + ${fmtPart(centerB, 'y')}² = ${formatNumber(rSq)}`,
      generalEq: `x² + y²${fmtLinear(dNorm, 'x')}${fmtLinear(eNorm, 'y')}${fmtConst(fNorm)} = 0`,
      error: `Brak okręgu na płaszczyźnie rzeczywistej (r² = ${formatNumber(rSq)} < 0)`,
    };
  }

  const isPoint = Math.abs(rSq) <= 1e-9;
  const r = isPoint ? 0 : Math.sqrt(rSq);
  const canonicalEq = `${fmtPart(centerA, 'x')}² + ${fmtPart(centerB, 'y')}² = ${isPoint ? '0' : formatNumber(rSq)}`;
  const generalEq = `x² + y²${fmtLinear(dNorm, 'x')}${fmtLinear(eNorm, 'y')}${fmtConst(fNorm)} = 0`;

  return {
    valid: true,
    isPoint,
    a: centerA,
    b: centerB,
    r,
    canonicalEq,
    generalEq,
  };
}

/**
 * Znajduje punkty przecięcia dwóch funkcji f1(x) i f2(x) w zadanym przedziale [xMin, xMax].
 */
export function findFunctionIntersections(
  expr1: string,
  expr2: string,
  xMin: number,
  xMax: number,
  angleMode: AngleMode = 'RAD'
): { x: number; y: number }[] {
  if (!expr1.trim() || !expr2.trim() || xMax <= xMin) return [];
  const diffExpr = `(${expr1}) - (${expr2})`;
  const candidateXs = findNumericRoots(diffExpr, xMin, xMax, 450, angleMode);
  const intersections: { x: number; y: number }[] = [];

  for (const rx of candidateXs) {
    const r1 = evaluateExpression(expr1, { angleMode, x: rx }).value;
    const r2 = evaluateExpression(expr2, { angleMode, x: rx }).value;
    if (!Number.isFinite(r1) || !Number.isFinite(r2)) continue;
    if (Math.abs(r1 - r2) > 1e-2 || Math.abs(r1) > 1e5) continue;

    const cleanX = Math.abs(rx) < 1e-9 ? 0 : Math.abs(rx - Math.round(rx)) < 1e-7 ? Math.round(rx) : rx;
    const cleanY = Math.abs(r1) < 1e-9 ? 0 : Math.abs(r1 - Math.round(r1)) < 1e-7 ? Math.round(r1) : r1;

    if (!intersections.some((p) => Math.hypot(p.x - cleanX, p.y - cleanY) < 1e-3)) {
      intersections.push({ x: cleanX, y: cleanY });
      if (intersections.length >= 12) break;
    }
  }

  return intersections.sort((p1, p2) => p1.x - p2.x);
}

function findNumericRoots(
  expr: string,
  xMin: number,
  xMax: number,
  stepsCount: number,
  angleMode: AngleMode
): number[] {
  const roots: number[] = [];
  const step = (xMax - xMin) / stepsCount;
  const evalX = (x: number) => evaluateExpression(expr, { angleMode, x }).value;

  let prevX = xMin;
  let prevY = evalX(prevX);

  for (let i = 1; i <= stepsCount; i++) {
    const curX = xMin + i * step;
    const curY = evalX(curX);
    if (Number.isFinite(prevY) && Number.isFinite(curY)) {
      if (Math.abs(curY) < 1e-10) {
        if (!roots.some((r) => Math.abs(r - curX) < 1e-3)) roots.push(curX);
      } else if (prevY * curY < 0) {
        let lo = prevX;
        let hi = curX;
        let fLo = prevY;
        for (let iter = 0; iter < 40; iter++) {
          const mid = (lo + hi) / 2;
          const fMid = evalX(mid);
          if (!Number.isFinite(fMid)) break;
          if (Math.abs(fMid) < 1e-12) {
            lo = mid;
            hi = mid;
            break;
          }
          if (fLo * fMid <= 0) {
            hi = mid;
          } else {
            lo = mid;
            fLo = fMid;
          }
        }
        const root = (lo + hi) / 2;
        if (Math.abs(evalX(root)) < 1e-3 && !roots.some((r) => Math.abs(r - root) < 1e-3)) {
          roots.push(root);
        }
      }
    }
    prevX = curX;
    prevY = curY;
  }
  return roots;
}

export function analyzeFunction(
  expr: string,
  x0: number,
  xMin: number,
  xMax: number,
  angleMode: AngleMode = 'RAD'
): FunctionAnalysis {
  if (!expr.trim() || xMax <= xMin) {
    return {
      samples: [],
      yAtX0: null,
      derivativeAtX0: null,
      integral: null,
      roots: [],
      minPoint: null,
      maxPoint: null,
      error: 'Podaj poprawny wzór funkcji i przedział [a, b]',
    };
  }

  const probe = evaluateExpression(expr, { angleMode, x: x0 });
  if (probe.error && !Number.isFinite(probe.value) && probe.error.includes('Nieznany')) {
    return {
      samples: [],
      yAtX0: null,
      derivativeAtX0: null,
      integral: null,
      roots: [],
      minPoint: null,
      maxPoint: null,
      error: probe.error,
    };
  }

  const f = (x: number) => evaluateExpression(expr, { angleMode, x }).value;

  // Próbkowanie 160 punktów do wykresu
  const samplesCount = 160;
  const samples: { x: number; y: number }[] = [];
  let minPoint: { x: number; y: number } | null = null;
  let maxPoint: { x: number; y: number } | null = null;

  for (let i = 0; i <= samplesCount; i++) {
    const sx = xMin + ((xMax - xMin) * i) / samplesCount;
    const sy = f(sx);
    samples.push({ x: sx, y: sy });
    if (Number.isFinite(sy) && Math.abs(sy) < 1e6) {
      if (!minPoint || sy < minPoint.y) minPoint = { x: sx, y: sy };
      if (!maxPoint || sy > maxPoint.y) maxPoint = { x: sx, y: sy };
    }
  }

  const yAtX0 = Number.isFinite(probe.value) ? probe.value : null;

  // Pochodna centralna 4. rzędu w x0
  const h = 1e-4;
  const fp2 = f(x0 + 2 * h);
  const fp1 = f(x0 + h);
  const fm1 = f(x0 - h);
  const fm2 = f(x0 - 2 * h);
  const deriv =
    Number.isFinite(fp2) && Number.isFinite(fp1) && Number.isFinite(fm1) && Number.isFinite(fm2)
      ? (-fp2 + 8 * fp1 - 8 * fm1 + fm2) / (12 * h)
      : null;

  // Całka oznaczona na [xMin, xMax] złożoną regułą Simpsona (400 podprzedziałów)
  const nSimp = 400;
  const hs = (xMax - xMin) / nSimp;
  let sum = 0;
  let integralOk = true;
  for (let i = 0; i <= nSimp; i++) {
    const xi = xMin + i * hs;
    const yi = f(xi);
    if (!Number.isFinite(yi) || Math.abs(yi) > 1e8) {
      integralOk = false;
      break;
    }
    const coef = i === 0 || i === nSimp ? 1 : i % 2 === 1 ? 4 : 2;
    sum += coef * yi;
  }
  const integral = integralOk ? (hs / 3) * sum : null;

  const roots = findNumericRoots(expr, xMin, xMax, 300, angleMode);

  return {
    samples,
    yAtX0,
    derivativeAtX0: deriv,
    integral,
    roots,
    minPoint,
    maxPoint,
  };
}

export function primeFactorization(n: number): {
  factors: number[];
  formatted: string;
  divisors: number[];
  isPrime: boolean;
} {
  const num = Math.floor(Math.abs(n));
  if (num < 2 || !Number.isFinite(num) || num > 1e12) {
    return {
      factors: [],
      formatted: num === 1 ? '1' : 'Podaj liczbę całkowitą ≥ 2',
      divisors: num === 1 ? [1] : [],
      isPrime: false,
    };
  }

  let rem = num;
  const counts = new Map<number, number>();
  const factors: number[] = [];

  for (let d = 2; d * d <= rem; d++) {
    while (rem % d === 0) {
      factors.push(d);
      counts.set(d, (counts.get(d) || 0) + 1);
      rem = Math.floor(rem / d);
    }
  }
  if (rem > 1) {
    factors.push(rem);
    counts.set(rem, (counts.get(rem) || 0) + 1);
  }

  const supMap: Record<string, string> = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  };
  const toSup = (k: number) =>
    String(k)
      .split('')
      .map((c) => supMap[c] || c)
      .join('');

  const formatted = Array.from(counts.entries())
    .map(([p, k]) => (k === 1 ? `${p}` : `${p}${toSup(k)}`))
    .join(' · ');

  // Dzielniki
  const divisors: number[] = [];
  if (num <= 1e7) {
    for (let d = 1; d * d <= num; d++) {
      if (num % d === 0) {
        divisors.push(d);
        if (d * d !== num) divisors.push(num / d);
      }
    }
    divisors.sort((a, b) => a - b);
  }

  return {
    factors,
    formatted,
    divisors,
    isPrime: factors.length === 1,
  };
}

export function gcdWithSteps(a: number, b: number): {
  gcd: number;
  lcm: number;
  steps: string[];
} {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  const steps: string[] = [];
  if (x === 0 && y === 0) return { gcd: 0, lcm: 0, steps: ['NWD(0, 0) = 0'] };

  let curA = Math.max(x, y);
  let curB = Math.min(x, y);
  while (curB !== 0) {
    const q = Math.floor(curA / curB);
    const r = curA % curB;
    steps.push(`${curA} = ${q} · ${curB} + ${r}`);
    curA = curB;
    curB = r;
  }
  const g = curA;
  const l = x === 0 || y === 0 ? 0 : (x / g) * y;
  return { gcd: g, lcm: l, steps };
}

export function simplifyFractionPair(num: number, den: number): {
  simplified: string;
  mixed: string | null;
  decimal: string;
  error?: string;
} {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) {
    return { simplified: '-', mixed: null, decimal: '-', error: 'Mianownik nie może być zerem' };
  }
  const n = Math.round(num);
  const d = Math.round(den);
  const g = gcdInt(n, d);
  const sign = (n < 0) !== (d < 0) ? -1 : 1;
  const sn = sign * Math.abs(n / g);
  const sd = Math.abs(d / g);
  const simplified = sd === 1 ? `${sn}` : `${sn}/${sd}`;
  let mixed: string | null = null;
  if (sd > 1 && Math.abs(sn) > sd) {
    const whole = Math.trunc(sn / sd);
    const rem = Math.abs(sn % sd);
    mixed = `${whole} ${rem}/${sd}`;
  }
  return {
    simplified,
    mixed,
    decimal: formatNumber(n / d),
  };
}
