// Minimal in-memory IndexedDB for offline Node tests of the vault record API and the encrypted capture queue.
// Supports exactly what nexa-audio-checkpoint-p0.js and nexa-capture-v516.js use: open/upgrade, keyPath (+autoIncrement), indexes (getAll/getAllKeys), get/add/put/delete/getAll/count,
// ConstraintError on duplicate add, transaction complete/abort, onversionchange/onblocked. Failure injection: fake.fail = (op,store,value)=>Error|null.
export function makeFakeIndexedDB() {
  const dbs = new Map();   // name -> {version, stores: Map(name -> {keyPath, auto, next, rows: Map, indexes: Map(name->keyPath)})}
  const fake = { fail: null, opens: [] };
  const clone = (v) => { try { return structuredClone(v); } catch { return v; } };
  const keyOf = (st, v) => (st.keyPath ? v[st.keyPath] : undefined);
  const mkReq = () => ({ result: undefined, error: null, onsuccess: null, onerror: null });
  function Tx(db, names, mode) {
    const t = { mode, error: null, oncomplete: null, onabort: null, onerror: null, _pending: 0, _done: false, _aborted: false };
    const check = () => setTimeout(() => {
      if (t._done || t._pending > 0) return;
      t._done = true; t.oncomplete && t.oncomplete({});
    }, 0);
    const run = (fn, req, onErr) => {
      t._pending++;
      setTimeout(() => {
        if (t._aborted) { t._pending--; return; }
        try { req.result = fn(); req.onsuccess && req.onsuccess({ target: req }); }
        catch (e) {
          req.error = e;
          let prevented = false;
          if (req.onerror) req.onerror({ target: req, preventDefault: () => { prevented = true; } });
          if (!prevented || true) { /* real IDB aborts unless preventDefault; our callers never preventDefault */ t._aborted = true; t.error = e; setTimeout(() => { t.onabort && t.onabort({}); t.onerror && t.onerror({}); }, 0); }
        }
        t._pending--; check();
      }, 0);
      return req;
    };
    const store = (name) => {
      if (!names.includes(name)) throw new Error('NotFoundError');
      const st = db.stores.get(name);
      const inj = (op, v) => { if (fake.fail) { const e = fake.fail(op, name, v); if (e) throw e; } };
      const api = {
        name,
        get: (k) => run(() => { inj('get', k); return clone(st.rows.get(k)); }, mkReq()),
        getAll: () => run(() => { inj('getAll'); return [...st.rows.values()].map(clone); }, mkReq()),
        count: () => run(() => st.rows.size, mkReq()),
        add: (v) => run(() => {
          if (mode === 'readonly') throw Object.assign(new Error('ReadOnlyError'), { name: 'ReadOnlyError' });
          inj('add', v);
          const row = clone(v); let k = keyOf(st, row);
          if (k === undefined && st.auto) { k = st.next++; row[st.keyPath] = k; }
          if (st.rows.has(k)) throw Object.assign(new Error('Key already exists'), { name: 'ConstraintError' });
          st.rows.set(k, row); return k;
        }, mkReq()),
        put: (v) => run(() => {
          if (mode === 'readonly') throw Object.assign(new Error('ReadOnlyError'), { name: 'ReadOnlyError' });
          inj('put', v);
          const row = clone(v); let k = keyOf(st, row);
          if (k === undefined && st.auto) { k = st.next++; row[st.keyPath] = k; }
          st.rows.set(k, row); return k;
        }, mkReq()),
        delete: (k) => run(() => { inj('delete', k); st.rows.delete(k); }, mkReq()),
        index: (iname) => {
          const kp = st.indexes.get(iname); if (!kp) throw new Error('NotFoundError');
          const match = (v, q) => v[kp] === q;
          return {
            getAll: (q) => run(() => [...st.rows.values()].filter((v) => match(v, q)).map(clone), mkReq()),
            getAllKeys: (q) => run(() => [...st.rows.entries()].filter(([, v]) => match(v, q)).map(([k]) => k), mkReq()),
          };
        },
      };
      return api;
    };
    t.objectStore = store;
    t.abort = () => { t._aborted = true; setTimeout(() => t.onabort && t.onabort({}), 0); };
    check();   // an empty transaction completes by itself
    return t;
  }
  fake.open = (name, version) => {
    const req = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    setTimeout(() => {
      fake.opens.push(name + '@' + version);
      if (fake.failOpen) { const e = fake.failOpen(name); if (e) { req.error = e; req.onerror && req.onerror({}); return; } }
      let rec = dbs.get(name);
      const upgrading = !rec || rec.version < version;
      if (!rec) { rec = { version: 0, stores: new Map() }; dbs.set(name, rec); }
      const handle = {
        objectStoreNames: { contains: (n) => rec.stores.has(n) },
        createObjectStore: (n, opts = {}) => {
          const st = { keyPath: opts.keyPath, auto: !!opts.autoIncrement, next: 1, rows: new Map(), indexes: new Map() };
          rec.stores.set(n, st);
          return { createIndex: (i, kp) => { st.indexes.set(i, kp); } };
        },
        transaction: (names, mode) => Tx(rec, Array.isArray(names) ? names : [names], mode || 'readonly'),
        close() {}, onversionchange: null,
      };
      req.result = handle;
      if (upgrading) { rec.version = version; req.onupgradeneeded && req.onupgradeneeded({}); }
      req.onsuccess && req.onsuccess({});
    }, 0);
    return req;
  };
  // test helpers: raw access
  fake.raw = (dbName, store) => dbs.get(dbName)?.stores.get(store)?.rows;
  fake.seedV1 = (dbName, rows) => {   // a profile written by the S9.0 build: v1, store 'events' (autoIncrement id), index by_enc
    const st = { keyPath: 'id', auto: true, next: 1, rows: new Map(), indexes: new Map([['by_enc', 'key']]) };
    for (const r of rows) { const row = structuredClone(r); row.id = st.next++; st.rows.set(row.id, row); }
    dbs.set(dbName, { version: 1, stores: new Map([['events', st]]) });
  };
  fake.databases = async () => [...dbs.entries()].map(([name, r]) => ({ name, version: r.version }));
  fake.dump = (dbName) => JSON.stringify([...(dbs.get(dbName)?.stores.entries() || [])].map(([n, s]) => [n, [...s.rows.values()].map((r) => JSON.stringify(r, (k, v) => (v instanceof Uint8Array ? 'u8:' + Buffer.from(v).toString('hex') : v)))]));
  return fake;
}
