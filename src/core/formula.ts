/**
 * A small, safe calculator for the formulas homebrew systems write ("10 + @agility", "floor(@might / 2)").
 * It reads numbers, @names, + - * / %, parentheses and a few functions. It never runs code: the text is
 * tokenised and parsed by hand. Lengths and depth are capped.
 */

export type FormulaResult = { ok: true; value: number } | { ok: false; error: string };

type Token = { t: "num"; v: number } | { t: "var"; v: string } | { t: "fn"; v: string } | { t: "op"; v: string };

const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  /** The 5e ability modifier of a score. */
  mod: (x) => Math.floor((x - 10) / 2),
  half: (x) => Math.floor(x / 2),
  /** choose(i, a, b, c…): the i-th of the values, counting from 1 (0 or past the end gives 0). For things that depend on a choice. */
  choose: (i, ...values) => values[Math.floor(i) - 1] ?? 0,
  /** if(test, a, b): a when the test isn't zero, else b (0 when left out). */
  if: (test, a = 0, b = 0) => (test !== 0 ? a : b),
  /** clamp(x, low, high): x, kept between the two. */
  clamp: (x, low = -Infinity, high = Infinity) => Math.max(low, Math.min(high, x)),
  /** steps(x, 3, 7, 12): how many of the numbers x has reached. For things that grow at certain levels. */
  steps: (x, ...at) => at.filter((n) => x >= n).length,
  pow: (x, y = 2) => x ** y,
  sqrt: (x) => Math.sqrt(x),
};

/** Names that count as 0 when nothing gives them a value. */
export const MAYBE = /^(has|on)_/;

const MAX_LENGTH = 200;
const MAX_DEPTH = 20;

function tokenize(text: string): Token[] | string {
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      const m = /^\d+(?:\.\d+)?/.exec(text.slice(i));
      if (!m) return `unexpected "${c}"`;
      out.push({ t: "num", v: Number(m[0]) });
      i += m[0].length;
    } else if (c === "@") {
      const m = /^@([a-z][a-z0-9_]*)/.exec(text.slice(i));
      if (!m) return "a @ must be followed by a name";
      out.push({ t: "var", v: m[1] });
      i += m[0].length;
    } else if (/[a-z]/i.test(c)) {
      const m = /^[a-z][a-z0-9_]*/i.exec(text.slice(i))!;
      if (!Object.hasOwn(FUNCTIONS, m[0].toLowerCase()) || text[i + m[0].length] !== "(") return `unknown word "${m[0]}" (write @${m[0].toLowerCase()} to use a value)`;
      out.push({ t: "fn", v: m[0].toLowerCase() });
      i += m[0].length;
    } else if (["<=", ">=", "==", "!=", "&&", "||"].includes(text.slice(i, i + 2))) {
      out.push({ t: "op", v: text.slice(i, i + 2) });
      i += 2;
    } else if ("+-*/%(),<>!".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
    } else return `unexpected "${c}"`;
  }
  return out;
}

/** Evaluates a formula with the given values. Unknown names, bad syntax and division by zero are reported, not thrown. */
export function evalFormula(text: string, vars: Record<string, number> = {}): FormulaResult {
  if (text.length > MAX_LENGTH) return { ok: false, error: "the formula is too long" };
  const lexed = tokenize(text);
  if (typeof lexed === "string") return { ok: false, error: lexed };
  const tokens: Token[] = lexed;
  let pos = 0;
  const fail = (error: string): never => {
    throw new Error(error);
  };
  const peek = () => tokens[pos];
  const isOp = (v: string) => peek()?.t === "op" && (peek() as { v: string }).v === v;

  /** or -> and -> comparison -> sum. Comparisons give 1 or 0, so a formula can say "@health <= 2". */
  function expr(depth: number): number {
    if (depth > MAX_DEPTH) return fail("nested too deeply");
    let left = andExpr(depth);
    while (isOp("||")) {
      pos++;
      const right = andExpr(depth);
      left = left !== 0 || right !== 0 ? 1 : 0;
    }
    return left;
  }
  function andExpr(depth: number): number {
    let left = compare(depth);
    while (isOp("&&")) {
      pos++;
      const right = compare(depth);
      left = left !== 0 && right !== 0 ? 1 : 0;
    }
    return left;
  }
  function compare(depth: number): number {
    const left = sum(depth);
    for (const op of ["<=", ">=", "==", "!=", "<", ">"]) {
      if (isOp(op)) {
        pos++;
        const right = sum(depth);
        return (op === "<=" ? left <= right : op === ">=" ? left >= right : op === "==" ? left === right : op === "!=" ? left !== right : op === "<" ? left < right : left > right) ? 1 : 0;
      }
    }
    return left;
  }
  function sum(depth: number): number {
    let left = term(depth);
    while (isOp("+") || isOp("-")) {
      const op = (tokens[pos++] as { v: string }).v;
      const right = term(depth);
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }
  function term(depth: number): number {
    let left = unary(depth);
    while (isOp("*") || isOp("/") || isOp("%")) {
      const op = (tokens[pos++] as { v: string }).v;
      const right = unary(depth);
      if ((op === "/" || op === "%") && right === 0) return fail("division by zero");
      left = op === "*" ? left * right : op === "/" ? left / right : left % right;
    }
    return left;
  }
  function unary(depth: number): number {
    if (isOp("-")) {
      pos++;
      return -unary(depth);
    }
    if (isOp("+")) {
      pos++;
      return unary(depth);
    }
    if (isOp("!")) {
      pos++;
      return unary(depth) === 0 ? 1 : 0;
    }
    return primary(depth);
  }
  function primary(depth: number): number {
    const tk = tokens[pos++];
    if (!tk) return fail("the formula ends too soon");
    if (tk.t === "num") return tk.v;
    if (tk.t === "var") {
      // What a character may or may not have: a feature taken (@has_mage), a condition (@on_wounded). 0 when they don't.
      if (!(tk.v in vars) && MAYBE.test(tk.v)) return 0;
      if (!(tk.v in vars)) return fail(`unknown value @${tk.v}`);
      return vars[tk.v];
    }
    if (tk.t === "fn") {
      if (!isOp("(")) return fail(`${tk.v} needs ( )`);
      pos++;
      const args: number[] = [];
      if (!isOp(")")) {
        args.push(expr(depth + 1));
        while (isOp(",")) {
          pos++;
          args.push(expr(depth + 1));
        }
      }
      if (!isOp(")")) return fail("a ) is missing");
      pos++;
      if (args.length === 0) return fail(`${tk.v} needs a number`);
      return FUNCTIONS[tk.v](...args);
    }
    if (tk.v === "(") {
      const v = expr(depth + 1);
      if (!isOp(")")) return fail("a ) is missing");
      pos++;
      return v;
    }
    return fail(`unexpected "${tk.v}"`);
  }
  try {
    const value = expr(0);
    if (pos < tokens.length) return { ok: false, error: `unexpected "${(tokens[pos] as { v: string | number }).v}"` };
    if (!Number.isFinite(value)) return { ok: false, error: "the result isn't a number" };
    return { ok: true, value: Math.floor(value) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Names a formula uses (@might -> "might"), to check them without evaluating. */
export function formulaNames(text: string): string[] {
  return [...new Set([...text.matchAll(/@([a-z][a-z0-9_]*)/g)].map((m) => m[1]))];
}
