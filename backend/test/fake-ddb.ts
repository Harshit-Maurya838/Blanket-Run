// In-memory stand-in for the DynamoDB document client, so tests run the handlers' real
// condition and update expressions. Supports only the expression syntax this codebase uses.
// shortcut: no DynamoDB Local; if expressions get fancier (lists, size(), IN), switch to it.
import { ddb } from "../src/lib/db.ts";

type Item = Record<string, any>;
type Ctx = { names: Record<string, string>; values: Record<string, unknown> };

const table = new Map<string, Item>();
const keyOf = (k: Item) => `${k.PK}|${k.SK}`;

function tokenize(expr: string): string[] {
  return expr.match(/<>|<=|>=|[=<>(),+-]|[#:]?[A-Za-z0-9_]+(?:\.[#A-Za-z0-9_]+)*/g) ?? [];
}

function pathParts(tok: string, ctx: Ctx): string[] {
  return tok.split(".").map((p) => (p.startsWith("#") ? ctx.names[p] : p));
}

function getPath(item: Item, parts: string[]): unknown {
  return parts.reduce<any>((o, p) => (o == null ? undefined : o[p]), item);
}

function setPath(item: Item, parts: string[], value: unknown) {
  const parent = parts.slice(0, -1).reduce<any>((o, p) => o[p], item);
  parent[parts.at(-1)!] = value;
}

function removePath(item: Item, parts: string[]) {
  const parent = getPath(item, parts.slice(0, -1)) as Item | undefined;
  if (parent) delete parent[parts.at(-1)!];
}

class Parser {
  i = 0;
  toks: string[];
  item: Item;
  ctx: Ctx;
  constructor(toks: string[], item: Item, ctx: Ctx) {
    this.toks = toks;
    this.item = item;
    this.ctx = ctx;
  }
  peek() { return this.toks[this.i]; }
  next() { return this.toks[this.i++]; }
  eat(t: string) {
    if (this.next() !== t) throw new Error(`fake-ddb: expected ${t} at ${this.i}`);
  }
  operand(): unknown {
    const t = this.next();
    if (t.startsWith(":")) return this.ctx.values[t];
    if (t === "if_not_exists") {
      this.eat("(");
      const v = getPath(this.item, pathParts(this.next(), this.ctx));
      this.eat(",");
      const d = this.operand();
      this.eat(")");
      return v === undefined ? d : v;
    }
    return getPath(this.item, pathParts(t, this.ctx));
  }
  or(): boolean {
    let v = this.and();
    while (this.peek() === "OR") { this.next(); v = this.and() || v; }
    return v;
  }
  and(): boolean {
    let v = this.not();
    while (this.peek() === "AND") { this.next(); v = this.not() && v; }
    return v;
  }
  not(): boolean {
    if (this.peek() === "NOT") { this.next(); return !this.not(); }
    return this.primary();
  }
  primary(): boolean {
    const t = this.peek();
    if (t === "(") { this.next(); const v = this.or(); this.eat(")"); return v; }
    if (t === "attribute_exists" || t === "attribute_not_exists") {
      this.next(); this.eat("(");
      const v = getPath(this.item, pathParts(this.next(), this.ctx));
      this.eat(")");
      return t === "attribute_exists" ? v !== undefined : v === undefined;
    }
    if (t === "begins_with") {
      this.next(); this.eat("(");
      const v = this.operand(); this.eat(","); const p = this.operand(); this.eat(")");
      return typeof v === "string" && v.startsWith(String(p));
    }
    const a = this.operand() as any;
    const op = this.next();
    const b = this.operand() as any;
    // DynamoDB comparisons with a missing attribute are false.
    if (a === undefined || b === undefined) return op === "<>" ? a !== b : false;
    switch (op) {
      case "=": return a === b;
      case "<>": return a !== b;
      case "<": return a < b;
      case "<=": return a <= b;
      case ">": return a > b;
      case ">=": return a >= b;
    }
    throw new Error(`fake-ddb: unknown operator ${op}`);
  }
}

function check(expr: string | undefined, item: Item | undefined, ctx: Ctx): boolean {
  if (!expr) return true;
  return new Parser(tokenize(expr), structuredClone(item ?? {}), ctx).or();
}

function applyUpdate(expr: string, old: Item, ctx: Ctx): Item {
  const next = structuredClone(old);
  const p = new Parser(tokenize(expr), old, ctx); // operands read the old item, as DynamoDB does
  let mode = "";
  while (p.peek() !== undefined) {
    const t = p.next();
    if (t === "SET" || t === "REMOVE") { mode = t; continue; }
    if (t === ",") continue;
    const parts = pathParts(t, ctx);
    if (mode === "REMOVE") { removePath(next, parts); continue; }
    p.eat("=");
    let v = p.operand() as any;
    while (p.peek() === "+" || p.peek() === "-") {
      const op = p.next(); const r = p.operand() as any;
      v = op === "+" ? v + r : v - r;
    }
    setPath(next, parts, v);
  }
  return next;
}

function ctxOf(input: any): Ctx {
  return { names: input.ExpressionAttributeNames ?? {}, values: input.ExpressionAttributeValues ?? {} };
}

function conditionFailed(): Error {
  return Object.assign(new Error("The conditional request failed"), { name: "ConditionalCheckFailedException" });
}

export const calls: { name: string; input: any }[] = [];

async function send(cmd: { constructor: { name: string }; input: any }): Promise<any> {
  const name = cmd.constructor.name;
  const input = cmd.input;
  calls.push({ name, input });
  switch (name) {
    case "GetCommand":
      return { Item: structuredClone(table.get(keyOf(input.Key))) };
    case "PutCommand":
      table.set(keyOf(input.Item), structuredClone(input.Item));
      return {};
    case "ScanCommand": {
      const ctx = ctxOf(input);
      const items = [...table.values()].filter((i) => check(input.FilterExpression, i, ctx));
      return { Items: structuredClone(items) };
    }
    case "UpdateCommand": {
      const ctx = ctxOf(input);
      const old = table.get(keyOf(input.Key));
      if (!check(input.ConditionExpression, old, ctx)) throw conditionFailed();
      const next = applyUpdate(input.UpdateExpression, old ?? { ...input.Key }, ctx);
      table.set(keyOf(input.Key), next);
      return { Attributes: input.ReturnValues === "ALL_NEW" ? structuredClone(next) : undefined };
    }
    case "TransactWriteCommand": {
      const ups = input.TransactItems.map((t: any) => t.Update);
      const reasons = ups.map((u: any) =>
        check(u.ConditionExpression, table.get(keyOf(u.Key)), ctxOf(u))
          ? { Code: "None" }
          : { Code: "ConditionalCheckFailed" },
      );
      if (reasons.some((r: any) => r.Code !== "None")) {
        throw Object.assign(new Error("Transaction cancelled"), {
          name: "TransactionCanceledException",
          CancellationReasons: reasons,
        });
      }
      for (const u of ups) {
        const old = table.get(keyOf(u.Key)) ?? { ...u.Key };
        table.set(keyOf(u.Key), applyUpdate(u.UpdateExpression, old, ctxOf(u)));
      }
      return {};
    }
  }
  throw new Error(`fake-ddb: unsupported ${name}`);
}

(ddb as any).send = send;

export function reset(items: Item[] = []) {
  table.clear();
  calls.length = 0;
  for (const i of items) table.set(keyOf(i), structuredClone(i));
}

export function get(PK: string): Item | undefined {
  return structuredClone(table.get(`${PK}|META`));
}

export function put(item: Item) {
  table.set(keyOf(item), structuredClone(item));
}
