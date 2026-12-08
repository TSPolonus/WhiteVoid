// Silnik matematyczny WhiteVoid (bez eval() — bezpieczny parser wyrażeń, solver równań i analiza funkcji)

export type AngleMode = 'DEG' | 'RAD';

export interface EvalOptions {
  angleMode?: AngleMode;
  ans?: number;
  x?: number;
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

function tokenize(input: string): Token[] {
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
      tokens.push({ type: 'ident', value: id.toLowerCase() });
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
    const tokens = tokenize(rawExpr);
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
