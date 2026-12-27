/**
 * Local document store: JSON file persistence + a small query builder that
 * mirrors the subset of the Convex database API the app's backend modules use.
 *
 * Adapted from the original CodeForge backend's runtime/store.js: same file
 * format ({ tables, seq, clock, sessions, version }), same `table:seq` ids,
 * same debounced persistence. Differences: saveNow() for graceful shutdown,
 * paginate({ numItems, cursor }) honours its options, and the withIndex
 * builder also accepts gt/gte/lt/lte range constraints.
 */
import fs from "node:fs";
import path from "node:path";

const clone = doc => (doc ? { ...doc } : doc);
const tableOf = id => (typeof id === "string" ? id.split(":")[0] : "");

class Query {
  constructor(store, table) {
    this.store = store;
    this.table = table;
    this.filters = [];
    this.desc = false;
    this.limit = Infinity;
  }

  withIndex(_name, callback) {
    if (callback) {
      const builder = {
        eq: (field, value) => {
          this.filters.push(doc => doc[field] === value);
          return builder;
        },
        gt: (field, value) => {
          this.filters.push(doc => doc[field] > value);
          return builder;
        },
        gte: (field, value) => {
          this.filters.push(doc => doc[field] >= value);
          return builder;
        },
        lt: (field, value) => {
          this.filters.push(doc => doc[field] < value);
          return builder;
        },
        lte: (field, value) => {
          this.filters.push(doc => doc[field] <= value);
          return builder;
        },
      };
      callback(builder);
    }
    return this;
  }

  filter(callback) {
    const operand = (value, doc) =>
      value && typeof value === "object" && "__field" in value
        ? doc[value.__field]
        : value;
    const predicate = callback({
      field: name => ({ __field: name }),
      eq: (a, b) => doc => operand(a, doc) === operand(b, doc),
      neq: (a, b) => doc => operand(a, doc) !== operand(b, doc),
      gt: (a, b) => doc => operand(a, doc) > operand(b, doc),
      gte: (a, b) => doc => operand(a, doc) >= operand(b, doc),
      lt: (a, b) => doc => operand(a, doc) < operand(b, doc),
      lte: (a, b) => doc => operand(a, doc) <= operand(b, doc),
      and:
        (...fns) =>
        doc =>
          fns.every(fn => fn(doc)),
      or:
        (...fns) =>
        doc =>
          fns.some(fn => fn(doc)),
    });
    if (typeof predicate === "function") this.filters.push(predicate);
    return this;
  }

  order(direction) {
    this.desc = direction === "desc";
    return this;
  }

  take(count) {
    this.limit = count;
    return this.collect();
  }

  async collect() {
    let docs = this.store.all(this.table);
    for (const predicate of this.filters) {
      docs = docs.filter(doc => predicate(doc));
    }
    docs.sort((a, b) => a._creationTime - b._creationTime);
    if (this.desc) docs.reverse();
    if (Number.isFinite(this.limit)) docs = docs.slice(0, this.limit);
    return docs.map(clone);
  }

  async first() {
    const docs = await this.collect();
    return docs[0] ?? null;
  }

  async unique() {
    const docs = await this.collect();
    if (docs.length > 1)
      throw new Error(`Expected at most one document in "${this.table}"`);
    return docs[0] ?? null;
  }

  async paginate(options = {}) {
    const docs = await this.collect();
    const numItems = options.numItems ?? docs.length;
    let offset = 0;
    if (options.cursor) {
      const parsed = Number.parseInt(String(options.cursor), 10);
      if (Number.isFinite(parsed) && parsed >= 0) offset = parsed;
    }
    const page = docs.slice(offset, offset + numItems);
    const next = offset + page.length;
    return {
      page,
      isDone: next >= docs.length,
      continueCursor: next >= docs.length ? "" : String(next),
    };
  }

  async count() {
    return (await this.collect()).length;
  }
}

export class Store {
  constructor(file) {
    this.file = file;
    this.listeners = new Set();
    this.data = {
      tables: {},
      seq: 1,
      clock: Date.now(),
      sessions: {},
      version: 0,
    };
    this.load();
    this.saveTimer = null;
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, "utf8");
      const parsed = JSON.parse(raw);
      this.data = { ...this.data, ...parsed };
    } catch {
      // fresh database
    }
    this.data.tables ||= {};
    this.data.sessions ||= {};
    this.data.seq ||= 1;
    this.data.clock ||= Date.now();
    this.data.version ||= 0;
  }

  saveNow() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data));
    } catch (error) {
      console.error("[store] failed to persist:", error.message);
    }
  }

  scheduleSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 120);
    this.saveTimer.unref?.();
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  touch() {
    this.data.version += 1;
    this.scheduleSave();
    for (const listener of this.listeners) {
      try {
        listener(this.data.version);
      } catch {
        // listeners must not break writes
      }
    }
  }

  all(table) {
    return Object.values(this.data.tables[table] || {});
  }

  insert(table, document) {
    if (!table || typeof table !== "string")
      throw new Error("db.insert requires a table name");
    const id = `${table}:${(this.data.seq++).toString(36)}`;
    const doc = {
      ...document,
      _id: id,
      _creationTime: this.data.clock++,
    };
    this.data.tables[table] ||= {};
    this.data.tables[table][id] = doc;
    this.touch();
    return id;
  }

  get(id) {
    if (typeof id !== "string" || !id.includes(":")) return null;
    const doc = this.data.tables[tableOf(id)]?.[id];
    return doc ? clone(doc) : null;
  }

  patch(id, patch) {
    const table = tableOf(id);
    const doc = this.data.tables[table]?.[id];
    if (!doc) throw new Error(`Document "${id}" not found`);
    Object.assign(doc, patch);
    this.touch();
    return doc._id;
  }

  replace(id, document) {
    const table = tableOf(id);
    const existing = this.data.tables[table]?.[id];
    if (!existing) throw new Error(`Document "${id}" not found`);
    this.data.tables[table][id] = {
      ...document,
      _id: id,
      _creationTime: existing._creationTime,
    };
    this.touch();
    return id;
  }

  delete(id) {
    const table = tableOf(id);
    if (this.data.tables[table]?.[id]) {
      delete this.data.tables[table][id];
      this.touch();
    }
  }

  query(table) {
    return new Query(this, table);
  }
}
