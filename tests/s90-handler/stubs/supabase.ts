// LOCAL SYNTHETIC stub of supabase-js `createClient`. Implements ONLY the calls
// submit-audit-case makes, backed by an in-memory World. No network.
// RLS model (explicit): a client built with the synthetic service key bypasses RLS;
// a client built with any other key resolves the Bearer token to a user and
// - consultation_history: SELECT rows only where row.user_id === user.id
// - audit_cases: no user policy at all (SELECT/INSERT/UPDATE return nothing/error)
// Stub bugs are separated from handler bugs by stub.test.ts.

export const SYNTH_URL = "http://synthetic.invalid";
export const SYNTH_ANON = "synthetic-anon-key";
export const SYNTH_SERVICE = "synthetic-service-key";

type Row = Record<string, any>;
export class World {
  tables: Record<string, Row[]> = { consultation_history: [], audit_cases: [] };
  tokens = new Map<string, { id: string }>();
  caps = new Map<string, any>();
  rpcImpl = new Map<string, (args: any, user: { id: string } | null) => any>();
  log: Array<{ client: "user" | "admin"; op: string; table?: string; detail?: any }> = [];
  seq = 0;
  hooks: { beforeInsert?: (row: Row) => void } = {};
  nextId() {
    this.seq++;
    return `00000000-0000-4000-a000-${String(this.seq).padStart(12, "0")}`;
  }
  clone<T>(v: T): T {
    return v === undefined ? v : JSON.parse(JSON.stringify(v));
  }
  count(op: string, table: string, client?: string) {
    return this.log.filter((l) => l.op === op && l.table === table && (!client || l.client === client)).length;
  }
}

let current: World | null = null;
export function bindWorld(w: World) {
  current = w;
}
const W = () => {
  if (!current) throw new Error("World not bound");
  return current;
};

const UNIQUE: Record<string, string[]> = { audit_cases: ["source_consultation_id", "snapshot_version"] };

function project(row: Row, cols: string) {
  if (cols.trim() === "*") return JSON.parse(JSON.stringify(row));
  const out: Row = {};
  for (const c of cols.split(",").map((s) => s.trim()).filter(Boolean)) out[c] = row[c] === undefined ? null : JSON.parse(JSON.stringify(row[c]));
  return out;
}

class Query {
  private op: "select" | "insert" | "update" | null = null;
  private cols = "*";
  private filters: Array<[string, unknown]> = [];
  private payload: Row = {};
  private returning = false;
  constructor(private table: string, private kind: "user" | "admin", private user: { id: string } | null) {}
  select(cols = "*") {
    if (this.op === null) this.op = "select";
    else this.returning = true;
    this.cols = cols;
    return this;
  }
  insert(row: Row) {
    this.op = "insert";
    this.payload = row;
    return this;
  }
  update(row: Row) {
    this.op = "update";
    this.payload = row;
    return this;
  }
  eq(col: string, val: unknown) {
    this.filters.push([col, val]);
    return this;
  }
  maybeSingle() {
    return Promise.resolve(this.run("maybe"));
  }
  single() {
    return Promise.resolve(this.run("single"));
  }
  private visible(): Row[] {
    const w = W();
    const rows = w.tables[this.table] || [];
    if (this.kind === "admin") return rows;
    if (this.table === "consultation_history") return rows.filter((r) => r.user_id === this.user?.id);
    return []; // no user policy on audit_cases
  }
  private matches(r: Row) {
    return this.filters.every(([c, v]) => r[c] === v);
  }
  private run(mode: "maybe" | "single") {
    const w = W();
    w.log.push({ client: this.kind, op: this.op || "?", table: this.table, detail: { filters: this.filters.map((f) => f[0]) } });
    if (this.op === "select") {
      const rows = this.visible().filter((r) => this.matches(r));
      if (rows.length > 1) return { data: null, error: { code: "PGRST116", message: "multiple rows" } };
      if (rows.length === 0) return mode === "single" ? { data: null, error: { code: "PGRST116", message: "no rows" } } : { data: null, error: null };
      return { data: project(rows[0], this.cols), error: null };
    }
    if (this.kind !== "admin") return { data: null, error: { code: "42501", message: "rls: no policy" } };
    if (this.op === "insert") {
      const row = { id: w.nextId(), status: "pending", submitted_at: "2026-01-01T00:00:00.000Z", ...w.clone(this.payload) } as Row;
      const uq = UNIQUE[this.table];
      if (uq && (w.tables[this.table] || []).some((r) => uq.every((c) => r[c] === row[c]))) {
        return { data: null, error: { code: "23505", message: "duplicate key" } };
      }
      w.hooks.beforeInsert?.(row);
      w.tables[this.table].push(row);
      return { data: project(row, this.returning ? this.cols : "*"), error: null };
    }
    if (this.op === "update") {
      const rows = (w.tables[this.table] || []).filter((r) => this.matches(r));
      if (rows.length === 0) return { data: null, error: { code: "PGRST116", message: "no rows" } };
      Object.assign(rows[0], w.clone(this.payload));
      return { data: project(rows[0], this.returning ? this.cols : "*"), error: null };
    }
    return { data: null, error: { code: "XX000", message: "unsupported" } };
  }
}

export function createClient(url: string, key: string, opts: any = {}) {
  const w = W();
  const admin = key === SYNTH_SERVICE;
  const auth = String(opts?.global?.headers?.Authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const user = admin ? null : w.tokens.get(token) ?? null;
  const kind = admin ? "admin" : "user";
  return {
    auth: {
      getUser: () => {
        w.log.push({ client: kind, op: "auth.getUser" });
        return Promise.resolve(user ? { data: { user: { id: user.id } }, error: null } : { data: { user: null }, error: { message: "invalid jwt" } });
      },
    },
    rpc: (name: string, args: any = {}) => {
      w.log.push({ client: kind, op: "rpc", detail: name });
      if (name === "get_my_capabilities") {
        const c = user ? w.caps.get(user.id) : null;
        return Promise.resolve(c ? { data: [w.clone(c)], error: null } : { data: [], error: null });
      }
      const impl = w.rpcImpl.get(name);
      if (!impl) return Promise.resolve({ data: null, error: { code: "42883", message: `function ${name} does not exist` } });
      return Promise.resolve(impl(args, user)).then((d) => ({ data: w.clone(d), error: null }));
    },
    from: (table: string) => new Query(table, kind, user),
  };
}
