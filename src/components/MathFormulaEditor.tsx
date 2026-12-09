import React, {
  useState,
  useImperativeHandle,
  forwardRef,
  useEffect,
  useRef,
} from 'react';

export type MathNode =
  | { id: string; kind: 'char'; ch: string }
  | { id: string; kind: 'power'; base: MathNode[]; exp: MathNode[] }
  | { id: string; kind: 'root'; showIndex: boolean; index: MathNode[]; radicand: MathNode[] }
  | { id: string; kind: 'frac'; num: MathNode[]; den: MathNode[] }
  | { id: string; kind: 'log'; base: MathNode[]; arg: MathNode[] }
  | { id: string; kind: 'abs'; inner: MathNode[] };

export interface CursorPos {
  slotId: string;
  pos: number;
}

export interface MathFormulaEditorHandle {
  insertText: (text: string, cursorBackChars?: number) => void;
  insertPower: (presetExp?: string) => void;
  insertRoot: (presetIndex?: string) => void;
  insertFrac: () => void;
  insertLogBase: () => void;
  insertAbs: () => void;
  moveCursor: (dir: -1 | 1) => void;
  backspace: () => void;
  clear: () => void;
  setFromPlain: (expr: string) => void;
  focus: () => void;
}

interface MathFormulaEditorProps {
  initialExpression?: string;
  placeholder?: string;
  compact?: boolean;
  onChange: (serializedExpr: string, hasEmptySlots: boolean) => void;
  onEnter?: () => void;
}

let nodeCounter = 1;
function uid(): string {
  return `mn_${nodeCounter++}`;
}

export function makeChar(ch: string): MathNode {
  return { id: uid(), kind: 'char', ch };
}

export function serializeMathNodes(nodes: MathNode[]): { text: string; hasEmptySlots: boolean } {
  let out = '';
  let hasEmptySlots = false;

  for (const n of nodes) {
    if (n.kind === 'char') {
      if (n.ch === '×' || n.ch === '·') out += '*';
      else if (n.ch === '÷') out += '/';
      else if (n.ch === '−') out += '-';
      else if (n.ch === 'π') out += 'pi';
      else if (n.ch === 'φ') out += 'phi';
      else out += n.ch;
    } else if (n.kind === 'power') {
      const b = serializeMathNodes(n.base);
      const e = serializeMathNodes(n.exp);
      if (!b.text.trim() || !e.text.trim()) hasEmptySlots = true;
      if (b.hasEmptySlots || e.hasEmptySlots) hasEmptySlots = true;
      out += `((${b.text || '0'})^(${e.text || '1'}))`;
    } else if (n.kind === 'root') {
      const r = serializeMathNodes(n.radicand);
      if (!r.text.trim() || r.hasEmptySlots) hasEmptySlots = true;
      if (!n.showIndex) {
        out += `sqrt(${r.text || '0'})`;
      } else {
        const idx = serializeMathNodes(n.index);
        if (!idx.text.trim() || idx.hasEmptySlots) hasEmptySlots = true;
        out += `root((${idx.text || '2'}), (${r.text || '0'}))`;
      }
    } else if (n.kind === 'frac') {
      const num = serializeMathNodes(n.num);
      const den = serializeMathNodes(n.den);
      if (!num.text.trim() || !den.text.trim() || num.hasEmptySlots || den.hasEmptySlots) {
        hasEmptySlots = true;
      }
      out += `((${num.text || '0'})/(${den.text || '1'}))`;
    } else if (n.kind === 'log') {
      const b = serializeMathNodes(n.base);
      const a = serializeMathNodes(n.arg);
      if (!b.text.trim() || !a.text.trim() || b.hasEmptySlots || a.hasEmptySlots) {
        hasEmptySlots = true;
      }
      out += `logb((${b.text || '10'}), (${a.text || '1'}))`;
    } else if (n.kind === 'abs') {
      const inn = serializeMathNodes(n.inner);
      if (!inn.text.trim() || inn.hasEmptySlots) hasEmptySlots = true;
      out += `abs(${inn.text || '0'})`;
    }
  }

  return { text: out, hasEmptySlots };
}

/**
 * Konwertuje proste wyrażenie tekstowe (np. "x^2 - 4" lub "2*sin(30) + sqrt(16)")
 * na drzewo wizualne, aby przykłady i historia od razu wyglądały jak zapis matematyczny.
 */
export function plainToMathNodes(expr: string): MathNode[] {
  const s = expr
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/\*/g, '·')
    .replace(/pi\b/gi, 'π');

  const out: MathNode[] = [];
  let i = 0;

  const readBalanced = (startIdx: number): { inner: string; nextIdx: number } | null => {
    if (s[startIdx] !== '(') return null;
    let depth = 0;
    let j = startIdx;
    while (j < s.length) {
      if (s[j] === '(') depth++;
      else if (s[j] === ')') {
        depth--;
        if (depth === 0) {
          return { inner: s.slice(startIdx + 1, j), nextIdx: j + 1 };
        }
      }
      j++;
    }
    return null;
  };

  while (i < s.length) {
    if (s.startsWith('sqrt(', i)) {
      const bal = readBalanced(i + 4);
      if (bal) {
        out.push({
          id: uid(),
          kind: 'root',
          showIndex: false,
          index: [],
          radicand: plainToMathNodes(bal.inner),
        });
        i = bal.nextIdx;
        continue;
      }
    }
    if (s.startsWith('cbrt(', i)) {
      const bal = readBalanced(i + 4);
      if (bal) {
        out.push({
          id: uid(),
          kind: 'root',
          showIndex: true,
          index: [makeChar('3')],
          radicand: plainToMathNodes(bal.inner),
        });
        i = bal.nextIdx;
        continue;
      }
    }
    if (s[i] === '^') {
      // Podnieś poprzedni nawias (...) lub prosty token do podstawy potęgi
      const baseNodes: MathNode[] = [];
      if (out.length > 0 && out[out.length - 1].kind === 'char' && (out[out.length - 1] as { kind: 'char'; ch: string }).ch === ')') {
        let depth = 0;
        while (out.length > 0) {
          const popped = out.pop()!;
          baseNodes.unshift(popped);
          if (popped.kind === 'char') {
            if (popped.ch === ')') depth++;
            else if (popped.ch === '(') {
              depth--;
              if (depth === 0) break;
            }
          }
        }
      } else {
        while (out.length > 0) {
          const last = out[out.length - 1];
          if (last.kind === 'char' && /[0-9a-zA-Z.πφ]/.test(last.ch)) {
            baseNodes.unshift(out.pop()!);
          } else {
            break;
          }
        }
      }
      i++;
      let expNodes: MathNode[] = [];
      if (s[i] === '(') {
        const bal = readBalanced(i);
        if (bal) {
          expNodes = plainToMathNodes(bal.inner);
          i = bal.nextIdx;
        }
      } else {
        let expStr = '';
        if (s[i] === '-' || s[i] === '+') expStr += s[i++];
        while (i < s.length && /[0-9a-zA-Z.]/.test(s[i])) {
          expStr += s[i++];
        }
        expNodes = expStr.split('').map(makeChar);
      }
      out.push({
        id: uid(),
        kind: 'power',
        base: baseNodes,
        exp: expNodes,
      });
      continue;
    }

    out.push(makeChar(s[i]));
    i++;
  }
  return out;
}

function getSlotNodes(root: MathNode[], slotId: string): MathNode[] | null {
  if (slotId === 'root') return root;
  const [nodeId, part] = slotId.split(':');
  for (const n of root) {
    if (n.id === nodeId) {
      if (n.kind === 'power') return part === 'base' ? n.base : n.exp;
      if (n.kind === 'root') return part === 'index' ? n.index : n.radicand;
      if (n.kind === 'frac') return part === 'num' ? n.num : n.den;
      if (n.kind === 'log') return part === 'base' ? n.base : n.arg;
      if (n.kind === 'abs') return n.inner;
    }
    if (n.kind === 'power') {
      const f = getSlotNodes(n.base, slotId) || getSlotNodes(n.exp, slotId);
      if (f) return f;
    } else if (n.kind === 'root') {
      const f = getSlotNodes(n.index, slotId) || getSlotNodes(n.radicand, slotId);
      if (f) return f;
    } else if (n.kind === 'frac') {
      const f = getSlotNodes(n.num, slotId) || getSlotNodes(n.den, slotId);
      if (f) return f;
    } else if (n.kind === 'log') {
      const f = getSlotNodes(n.base, slotId) || getSlotNodes(n.arg, slotId);
      if (f) return f;
    } else if (n.kind === 'abs') {
      const f = getSlotNodes(n.inner, slotId);
      if (f) return f;
    }
  }
  return null;
}

function replaceSlotNodes(
  nodes: MathNode[],
  slotId: string,
  updater: (cur: MathNode[]) => MathNode[]
): MathNode[] {
  if (slotId === 'root') {
    return updater(nodes);
  }
  const [nodeId, part] = slotId.split(':');
  return nodes.map((n) => {
    if (n.id === nodeId) {
      if (n.kind === 'power') {
        return part === 'base'
          ? { ...n, base: updater(n.base) }
          : { ...n, exp: updater(n.exp) };
      }
      if (n.kind === 'root') {
        return part === 'index'
          ? { ...n, index: updater(n.index) }
          : { ...n, radicand: updater(n.radicand) };
      }
      if (n.kind === 'frac') {
        return part === 'num'
          ? { ...n, num: updater(n.num) }
          : { ...n, den: updater(n.den) };
      }
      if (n.kind === 'log') {
        return part === 'base'
          ? { ...n, base: updater(n.base) }
          : { ...n, arg: updater(n.arg) };
      }
      if (n.kind === 'abs') {
        return { ...n, inner: updater(n.inner) };
      }
    }
    if (n.kind === 'power') {
      return {
        ...n,
        base: replaceSlotNodes(n.base, slotId, updater),
        exp: replaceSlotNodes(n.exp, slotId, updater),
      };
    }
    if (n.kind === 'root') {
      return {
        ...n,
        index: replaceSlotNodes(n.index, slotId, updater),
        radicand: replaceSlotNodes(n.radicand, slotId, updater),
      };
    }
    if (n.kind === 'frac') {
      return {
        ...n,
        num: replaceSlotNodes(n.num, slotId, updater),
        den: replaceSlotNodes(n.den, slotId, updater),
      };
    }
    if (n.kind === 'log') {
      return {
        ...n,
        base: replaceSlotNodes(n.base, slotId, updater),
        arg: replaceSlotNodes(n.arg, slotId, updater),
      };
    }
    if (n.kind === 'abs') {
      return {
        ...n,
        inner: replaceSlotNodes(n.inner, slotId, updater),
      };
    }
    return n;
  });
}

function getChildSlotIds(node: MathNode): string[] {
  if (node.kind === 'power') return [`${node.id}:base`, `${node.id}:exp`];
  if (node.kind === 'root') {
    return node.showIndex ? [`${node.id}:index`, `${node.id}:radicand`] : [`${node.id}:radicand`];
  }
  if (node.kind === 'frac') return [`${node.id}:num`, `${node.id}:den`];
  if (node.kind === 'log') return [`${node.id}:base`, `${node.id}:arg`];
  if (node.kind === 'abs') return [`${node.id}:inner`];
  return [];
}

function findParentOfSlot(
  nodes: MathNode[],
  parentSlotId: string,
  targetSlotId: string
): { parentSlotId: string; nodeIndex: number; subSlots: string[]; subIndex: number } | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const subs = getChildSlotIds(n);
    const subIdx = subs.indexOf(targetSlotId);
    if (subIdx !== -1) {
      return { parentSlotId, nodeIndex: i, subSlots: subs, subIndex: subIdx };
    }
    for (const sId of subs) {
      const childNodes = getSlotNodes(nodes, sId);
      if (childNodes) {
        const deep = findParentOfSlot(childNodes, sId, targetSlotId);
        if (deep) return deep;
      }
    }
  }
  return null;
}

export const MathFormulaEditor = forwardRef<MathFormulaEditorHandle, MathFormulaEditorProps>(
  ({ initialExpression = '', placeholder = 'Wpisz wyrażenie...', compact = false, onChange, onEnter }, ref) => {
    const [nodes, setNodes] = useState<MathNode[]>(() => plainToMathNodes(initialExpression));
    const [cursor, setCursor] = useState<CursorPos>(() => ({
      slotId: 'root',
      pos: plainToMathNodes(initialExpression).length,
    }));
    const [isFocused, setIsFocused] = useState<boolean>(true);
    const containerRef = useRef<HTMLDivElement>(null);
    const hiddenInputRef = useRef<HTMLInputElement>(null);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    const focusEditor = () => {
      setIsFocused(true);
      const inp = hiddenInputRef.current;
      if (inp) {
        try {
          inp.focus({ preventScroll: true });
        } catch {
          inp.focus();
        }
      } else {
        containerRef.current?.focus();
      }
    };

    // Emit serialized change whenever nodes update
    useEffect(() => {
      const { text, hasEmptySlots } = serializeMathNodes(nodes);
      onChangeRef.current(text, hasEmptySlots);
    }, [nodes]);

    const getCurSlot = (tree: MathNode[], cur: CursorPos): MathNode[] => {
      return getSlotNodes(tree, cur.slotId) || tree;
    };

    const insertChars = (str: string, backChars = 0) => {
      const chars = str.split('').map(makeChar);
      setNodes((prev) =>
        replaceSlotNodes(prev, cursor.slotId, (slot) => {
          const idx = Math.max(0, Math.min(slot.length, cursor.pos));
          return [...slot.slice(0, idx), ...chars, ...slot.slice(idx)];
        })
      );
      setCursor((prev) => ({
        slotId: prev.slotId,
        pos: Math.max(0, prev.pos + chars.length - backChars),
      }));
    };

    const liftTokenBeforeCursor = (
      slot: MathNode[],
      pos: number
    ): { remainingLeft: MathNode[]; lifted: MathNode[] } => {
      const clamped = Math.max(0, Math.min(slot.length, pos));
      const left = slot.slice(0, clamped);
      const lifted: MathNode[] = [];
      if (left.length > 0 && left[left.length - 1].kind === 'char' && (left[left.length - 1] as { kind: 'char'; ch: string }).ch === ')') {
        let depth = 0;
        while (left.length > 0) {
          const popped = left.pop()!;
          lifted.unshift(popped);
          if (popped.kind === 'char') {
            if (popped.ch === ')') depth++;
            else if (popped.ch === '(') {
              depth--;
              if (depth === 0) break;
            }
          }
        }
      } else {
        while (left.length > 0) {
          const last = left[left.length - 1];
          if (last.kind === 'char' && /[0-9a-zA-Z.πφ]/.test(last.ch)) {
            lifted.unshift(left.pop()!);
          } else {
            break;
          }
        }
      }
      return { remainingLeft: left, lifted };
    };

    const insertPower = (presetExp?: string) => {
      const newId = uid();
      const slot = getCurSlot(nodes, cursor);
      const clamped = Math.max(0, Math.min(slot.length, cursor.pos));
      const { remainingLeft, lifted } = liftTokenBeforeCursor(slot, clamped);
      const nextCursor: CursorPos =
        lifted.length > 0
          ? presetExp
            ? { slotId: cursor.slotId, pos: remainingLeft.length + 1 }
            : { slotId: `${newId}:exp`, pos: 0 }
          : { slotId: `${newId}:base`, pos: 0 };

      setNodes((prev) =>
        replaceSlotNodes(prev, cursor.slotId, (cur) => {
          const c = Math.max(0, Math.min(cur.length, cursor.pos));
          const { remainingLeft: rem, lifted: lft } = liftTokenBeforeCursor(cur, c);
          const right = cur.slice(c);
          const expNodes = presetExp ? presetExp.split('').map(makeChar) : [];
          const pNode: MathNode = {
            id: newId,
            kind: 'power',
            base: lft,
            exp: expNodes,
          };
          return [...rem, pNode, ...right];
        })
      );
      setCursor(nextCursor);
    };

    const insertRoot = (presetIndex?: string) => {
      const newId = uid();
      const showIndex = presetIndex !== undefined;
      const indexNodes = presetIndex ? presetIndex.split('').map(makeChar) : [];
      const rNode: MathNode = {
        id: newId,
        kind: 'root',
        showIndex,
        index: indexNodes,
        radicand: [],
      };
      setNodes((prev) =>
        replaceSlotNodes(prev, cursor.slotId, (slot) => {
          const idx = Math.max(0, Math.min(slot.length, cursor.pos));
          return [...slot.slice(0, idx), rNode, ...slot.slice(idx)];
        })
      );
      // Jeśli ⁿ√□ (presetIndex === ''), ustaw kursor na polu stopnia n; inaczej od razu pod pierwiastkiem!
      setCursor(
        presetIndex === ''
          ? { slotId: `${newId}:index`, pos: 0 }
          : { slotId: `${newId}:radicand`, pos: 0 }
      );
    };

    const insertFrac = () => {
      const newId = uid();
      const slot = getCurSlot(nodes, cursor);
      const clamped = Math.max(0, Math.min(slot.length, cursor.pos));
      const { lifted } = liftTokenBeforeCursor(slot, clamped);
      const nextCursor: CursorPos =
        lifted.length > 0
          ? { slotId: `${newId}:den`, pos: 0 }
          : { slotId: `${newId}:num`, pos: 0 };

      setNodes((prev) =>
        replaceSlotNodes(prev, cursor.slotId, (cur) => {
          const c = Math.max(0, Math.min(cur.length, cursor.pos));
          const { remainingLeft: rem, lifted: lft } = liftTokenBeforeCursor(cur, c);
          const right = cur.slice(c);
          const fNode: MathNode = {
            id: newId,
            kind: 'frac',
            num: lft,
            den: [],
          };
          return [...rem, fNode, ...right];
        })
      );
      setCursor(nextCursor);
    };

    const insertLogBase = () => {
      const newId = uid();
      const lNode: MathNode = { id: newId, kind: 'log', base: [], arg: [] };
      setNodes((prev) =>
        replaceSlotNodes(prev, cursor.slotId, (slot) => {
          const idx = Math.max(0, Math.min(slot.length, cursor.pos));
          return [...slot.slice(0, idx), lNode, ...slot.slice(idx)];
        })
      );
      setCursor({ slotId: `${newId}:base`, pos: 0 });
    };

    const insertAbs = () => {
      const newId = uid();
      const aNode: MathNode = { id: newId, kind: 'abs', inner: [] };
      setNodes((prev) =>
        replaceSlotNodes(prev, cursor.slotId, (slot) => {
          const idx = Math.max(0, Math.min(slot.length, cursor.pos));
          return [...slot.slice(0, idx), aNode, ...slot.slice(idx)];
        })
      );
      setCursor({ slotId: `${newId}:inner`, pos: 0 });
    };

    const moveCursor = (dir: -1 | 1) => {
      const curSlot = getCurSlot(nodes, cursor);
      if (dir === -1) {
        if (cursor.pos > 0) {
          const target = curSlot[cursor.pos - 1];
          const childSubs = getChildSlotIds(target);
          if (childSubs.length > 0) {
            const lastSub = childSubs[childSubs.length - 1];
            const subNodes = getSlotNodes(nodes, lastSub) || [];
            setCursor({ slotId: lastSub, pos: subNodes.length });
          } else {
            setCursor({ slotId: cursor.slotId, pos: cursor.pos - 1 });
          }
          return;
        }
        const parent = findParentOfSlot(nodes, 'root', cursor.slotId);
        if (parent) {
          if (parent.subIndex > 0) {
            const prevSub = parent.subSlots[parent.subIndex - 1];
            const prevNodes = getSlotNodes(nodes, prevSub) || [];
            setCursor({ slotId: prevSub, pos: prevNodes.length });
          } else {
            setCursor({ slotId: parent.parentSlotId, pos: parent.nodeIndex });
          }
        }
      } else {
        if (cursor.pos < curSlot.length) {
          const target = curSlot[cursor.pos];
          const childSubs = getChildSlotIds(target);
          if (childSubs.length > 0) {
            setCursor({ slotId: childSubs[0], pos: 0 });
          } else {
            setCursor({ slotId: cursor.slotId, pos: cursor.pos + 1 });
          }
          return;
        }
        const parent = findParentOfSlot(nodes, 'root', cursor.slotId);
        if (parent) {
          if (parent.subIndex + 1 < parent.subSlots.length) {
            const nextSub = parent.subSlots[parent.subIndex + 1];
            setCursor({ slotId: nextSub, pos: 0 });
          } else {
            setCursor({ slotId: parent.parentSlotId, pos: parent.nodeIndex + 1 });
          }
        }
      }
    };

    const backspace = () => {
      const curSlot = getCurSlot(nodes, cursor);
      if (cursor.pos > 0) {
        const delNode = curSlot[cursor.pos - 1];
        // Jeśli usuwamy złożony szablon bezpośrednio przed kursorem, wejdź do jego końca lub usuń cały pusty
        const subs = getChildSlotIds(delNode);
        if (subs.length > 0) {
          const allEmpty = subs.every((sId) => (getSlotNodes(nodes, sId) || []).length === 0);
          if (!allEmpty) {
            const lastSub = subs[subs.length - 1];
            const subNodes = getSlotNodes(nodes, lastSub) || [];
            setCursor({ slotId: lastSub, pos: subNodes.length });
            return;
          }
        }
        setNodes((prev) =>
          replaceSlotNodes(prev, cursor.slotId, (slot) => [
            ...slot.slice(0, cursor.pos - 1),
            ...slot.slice(cursor.pos),
          ])
        );
        setCursor({ slotId: cursor.slotId, pos: cursor.pos - 1 });
        return;
      }

      // Na początku pod-slota: jeśli ten i sąsiednie pod-sloty puste, usuń cały szablon
      const parent = findParentOfSlot(nodes, 'root', cursor.slotId);
      if (parent) {
        const curNodes = getSlotNodes(nodes, cursor.slotId) || [];
        if (curNodes.length === 0) {
          const allEmpty = parent.subSlots.every((sId) => (getSlotNodes(nodes, sId) || []).length === 0);
          if (allEmpty) {
            setNodes((prev) =>
              replaceSlotNodes(prev, parent.parentSlotId, (slot) => [
                ...slot.slice(0, parent.nodeIndex),
                ...slot.slice(parent.nodeIndex + 1),
              ])
            );
            setCursor({ slotId: parent.parentSlotId, pos: parent.nodeIndex });
            return;
          }
        }
        moveCursor(-1);
      }
    };

    const clear = () => {
      setNodes([]);
      setCursor({ slotId: 'root', pos: 0 });
    };

    const setFromPlain = (expr: string) => {
      const parsed = plainToMathNodes(expr);
      setNodes(parsed);
      setCursor({ slotId: 'root', pos: parsed.length });
    };

    useImperativeHandle(ref, () => ({
      insertText: insertChars,
      insertPower,
      insertRoot,
      insertFrac,
      insertLogBase,
      insertAbs,
      moveCursor,
      backspace,
      clear,
      setFromPlain,
      focus: focusEditor,
    }));

    const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
      e.stopPropagation();
      if (e.key === 'Unidentified' || e.key === 'Process' || e.nativeEvent.isComposing) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveCursor(-1);
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'Tab') {
        e.preventDefault();
        moveCursor(1);
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        onEnter?.();
        return;
      }
      if (e.key === '^') {
        e.preventDefault();
        insertPower();
        return;
      }
      if (e.key === 'Escape') {
        setIsFocused(false);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
        if (/[0-9a-zA-Z+\-*/().%,!= ]/.test(e.key)) {
          e.preventDefault();
          insertChars(e.key);
        }
      }
    };

    const renderSlot = (slotNodes: MathNode[], slotId: string, hint?: string, mini = false) => {
      const isActiveSlot = isFocused && cursor.slotId === slotId;
      const isEmpty = slotNodes.length === 0;
      const isSub = slotId !== 'root';

      return (
        <span
          onClick={(e) => {
            e.stopPropagation();
            setCursor({ slotId, pos: slotNodes.length });
            focusEditor();
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            flexWrap: isSub ? 'nowrap' : 'wrap',
            minWidth: isEmpty ? (mini ? 16 : 22) : undefined,
            minHeight: isEmpty ? (mini ? 17 : 22) : undefined,
            padding: isSub ? (isEmpty ? '1px 4px' : '1px 3px') : '2px 0',
            borderRadius: isSub ? 5 : 0,
            border: isSub
              ? isActiveSlot
                ? '1.5px solid #38bdf8'
                : isEmpty
                  ? '1px dashed rgba(56, 189, 248, 0.55)'
                  : '1px solid rgba(255, 255, 255, 0.14)'
              : 'none',
            background: isSub
              ? isActiveSlot
                ? 'rgba(56, 189, 248, 0.16)'
                : isEmpty
                  ? 'rgba(56, 189, 248, 0.06)'
                  : 'rgba(255, 255, 255, 0.03)'
              : 'transparent',
            verticalAlign: 'middle',
            cursor: 'text',
            lineHeight: 1.25,
          }}
        >
          {isEmpty && !isActiveSlot && (
            <span
              style={{
                fontSize: mini ? 10 : 12,
                color: hint ? '#7dd3fc' : 'rgba(148, 163, 184, 0.7)',
                fontWeight: 600,
                margin: '0 auto',
                userSelect: 'none',
              }}
            >
              {hint || (slotId === 'root' ? '' : '□')}
            </span>
          )}
          {slotId === 'root' && isEmpty && !isFocused && (
            <span style={{ fontSize: 12.5, color: '#64748b', userSelect: 'none' }}>{placeholder}</span>
          )}

          {slotNodes.map((n, idx) => {
            const caretBefore = isActiveSlot && cursor.pos === idx;
            return (
              <React.Fragment key={n.id}>
                {caretBefore && <Caret mini={mini} />}
                {renderNode(n, slotId, idx)}
              </React.Fragment>
            );
          })}
          {isActiveSlot && cursor.pos === slotNodes.length && <Caret mini={mini} />}
        </span>
      );
    };

    const renderNode = (node: MathNode, parentSlotId: string, idx: number) => {
      if (node.kind === 'char') {
        return (
          <span
            onClick={(e) => {
              e.stopPropagation();
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              const nextPos = e.clientX > rect.left + rect.width / 2 ? idx + 1 : idx;
              setCursor({ slotId: parentSlotId, pos: nextPos });
              focusEditor();
            }}
            style={{
              padding: '0 0.5px',
              color: /[+\-*/=÷×−]/.test(node.ch) ? '#7dd3fc' : '#f8fafc',
              userSelect: 'none',
            }}
          >
            {node.ch}
          </span>
        );
      }

      if (node.kind === 'power') {
        return (
          <span style={{ display: 'inline-flex', alignItems: 'flex-start', margin: '0 2px', verticalAlign: 'middle' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center' }}>
              {renderSlot(node.base, `${node.id}:base`)}
            </span>
            <span style={{ fontSize: '0.74em', transform: 'translateY(-7px)', marginLeft: 2, display: 'inline-flex' }}>
              {renderSlot(node.exp, `${node.id}:exp`, undefined, true)}
            </span>
          </span>
        );
      }

      if (node.kind === 'root') {
        return (
          <span style={{ display: 'inline-flex', alignItems: 'stretch', margin: '0 3px', verticalAlign: 'middle' }}>
            {node.showIndex && (
              <span
                style={{
                  fontSize: '0.72em',
                  transform: 'translateY(-4px)',
                  marginRight: -2,
                  alignSelf: 'flex-start',
                  zIndex: 2,
                }}
                title="Kliknij, aby wpisać lub zmienić stopień pierwiastka"
              >
                {renderSlot(node.index, `${node.id}:index`, 'n', true)}
              </span>
            )}
            {/* Symbol pierwiastka z kreską nad wyrażeniem */}
            <span style={{ display: 'inline-flex', alignItems: 'stretch' }}>
              <svg
                width="13"
                height="24"
                viewBox="0 0 13 24"
                preserveAspectRatio="none"
                style={{ display: 'block', flexShrink: 0 }}
              >
                <polyline
                  points="1,14 4.5,22 11.5,2 13,2"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span
                style={{
                  borderTop: '1.6px solid #38bdf8',
                  padding: '2px 4px 1px 2px',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                {renderSlot(node.radicand, `${node.id}:radicand`)}
              </span>
            </span>
          </span>
        );
      }

      if (node.kind === 'frac') {
        return (
          <span
            style={{
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 3px',
              verticalAlign: 'middle',
              fontSize: '0.85em',
            }}
          >
            <span style={{ paddingBottom: 2 }}>{renderSlot(node.num, `${node.id}:num`, undefined, true)}</span>
            <span style={{ width: '100%', minWidth: 20, height: 1.5, background: '#38bdf8', margin: '1px 0' }} />
            <span style={{ paddingTop: 2 }}>{renderSlot(node.den, `${node.id}:den`, undefined, true)}</span>
          </span>
        );
      }

      if (node.kind === 'log') {
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', margin: '0 2px', verticalAlign: 'middle' }}>
            <span style={{ color: '#cbd5e1', fontWeight: 600 }}>log</span>
            <span style={{ fontSize: '0.72em', transform: 'translateY(6px)', marginLeft: 1, marginRight: 2 }}>
              {renderSlot(node.base, `${node.id}:base`, 'a', true)}
            </span>
            <span style={{ color: '#94a3b8' }}>(</span>
            {renderSlot(node.arg, `${node.id}:arg`)}
            <span style={{ color: '#94a3b8' }}>)</span>
          </span>
        );
      }

      if (node.kind === 'abs') {
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', margin: '0 2px', verticalAlign: 'middle' }}>
            <span style={{ color: '#38bdf8', fontWeight: 700, fontSize: '1.15em', marginRight: 1 }}>|</span>
            {renderSlot(node.inner, `${node.id}:inner`)}
            <span style={{ color: '#38bdf8', fontWeight: 700, fontSize: '1.15em', marginLeft: 1 }}>|</span>
          </span>
        );
      }

      return null;
    };

    const handleHiddenInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = e.target.value;
      if (!val) return;
      e.target.value = '';
      if (val === '^') {
        insertPower();
        return;
      }
      const normalized = val
        .replace(/\*/g, '×')
        .replace(/\//g, '÷')
        .replace(/-/g, '−');
      const filtered = Array.from(normalized)
        .filter((ch) => /[0-9a-zA-Z+\-*/().%,!= ×÷−^]/.test(ch))
        .join('');
      if (filtered.includes('^')) {
        const parts = filtered.split('^');
        if (parts[0]) insertChars(parts[0]);
        insertPower();
      } else if (filtered) {
        insertChars(filtered);
      }
    };

    return (
      <div
        ref={containerRef}
        onClick={(e) => {
          e.stopPropagation();
          focusEditor();
        }}
        style={{
          position: 'relative',
          minHeight: compact ? 36 : 44,
          padding: compact ? '6px 9px' : '8px 10px',
          background: 'rgba(2, 6, 23, 0.72)',
          border: isFocused ? '1px solid rgba(56, 189, 248, 0.65)' : '1px solid rgba(56, 189, 248, 0.28)',
          borderRadius: 11,
          fontSize: compact ? 14 : 16,
          fontWeight: 600,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          overflowX: 'auto',
          outline: 'none',
          cursor: 'text',
          boxSizing: 'border-box',
        }}
      >
        <input
          ref={hiddenInputRef}
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label={placeholder}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onKeyDown={handleKeyDown}
          onChange={handleHiddenInputChange}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: 1,
            height: 1,
            opacity: 0,
            fontSize: 16,
            border: 'none',
            padding: 0,
            margin: 0,
            background: 'transparent',
            color: 'transparent',
            pointerEvents: 'none',
          }}
        />
        {renderSlot(nodes, 'root')}
      </div>
    );
  }
);

const Caret: React.FC<{ mini?: boolean }> = ({ mini }) => (
  <span
    style={{
      display: 'inline-block',
      width: 1.8,
      height: mini ? 13 : 17,
      background: '#38bdf8',
      margin: '0 0.5px',
      borderRadius: 1,
      animation: 'pulseGlow 1s infinite',
    }}
  />
);
