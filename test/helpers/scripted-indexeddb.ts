/**
 * A minimal IndexedDB for tests that run a transaction over very large data.
 *
 * Reads are scripted: getAll() returns the array a test registered for the
 * store and get() the record registered for the key. They are handed over as
 * they are and never cloned, so a test can serve an array of a million
 * references to one object. Writes are recorded and change nothing.
 *
 * lib/idb.ts opens its connection once per process, so a test file that uses
 * this runs in its own process (see runsInIsolatedProcess) and installs it
 * before the first transaction.
 */
export type ScriptedWrite =
  | { type: "put"; store: string; record: unknown }
  | { type: "delete"; store: string; key: unknown };

export interface ScriptedIndexedDB {
  /** What getAll() returns by store name; a store without an entry reads as empty. */
  stores: Map<string, unknown[]>;
  /** What get() returns by store name and key; a key without an entry reads as undefined. */
  records: Map<string, Map<string, unknown>>;
  /** Every put and delete, oldest first. */
  writes: ScriptedWrite[];
  /** Forgets the scripted reads and the recorded writes. */
  reset: () => void;
}

interface ScriptedRequest {
  result: unknown;
  error: Error | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
}

interface ScriptedTransaction {
  error: Error | null;
  oncomplete: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
  objectStore: (name: string) => {
    getAll: () => ScriptedRequest;
    get: (key: string) => ScriptedRequest;
    put: (record: unknown) => ScriptedRequest;
    delete: (key: unknown) => ScriptedRequest;
  };
  abort: () => void;
}

function createRequest(): ScriptedRequest {
  return { result: undefined, error: null, onsuccess: null, onerror: null };
}

function createTransaction(script: ScriptedIndexedDB): ScriptedTransaction {
  const reads: Array<() => void> = [];
  const read = (produce: () => unknown): ScriptedRequest => {
    const request = createRequest();
    reads.push(() => {
      request.result = produce();
      request.onsuccess?.();
    });
    return request;
  };
  const transaction: ScriptedTransaction = {
    error: null,
    oncomplete: null,
    onerror: null,
    onabort: null,
    objectStore: (name) => ({
      getAll: () => read(() => script.stores.get(name) ?? []),
      get: (key) => read(() => script.records.get(name)?.get(key)),
      put: (record) => {
        script.writes.push({ type: "put", store: name, record });
        return createRequest();
      },
      delete: (key) => {
        script.writes.push({ type: "delete", store: name, key });
        return createRequest();
      },
    }),
    abort: () => transaction.onabort?.(),
  };
  // lib/idb.ts attaches the handlers and runs the transaction callback, which issues every request, before this runs.
  queueMicrotask(() => {
    for (const complete of reads) {
      complete();
    }
    transaction.oncomplete?.();
  });
  return transaction;
}

interface ScriptedOpenRequest {
  result: object;
  error: Error | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  onupgradeneeded: (() => void) | null;
}

export function installScriptedIndexedDB(): ScriptedIndexedDB {
  const script: ScriptedIndexedDB = {
    stores: new Map(),
    records: new Map(),
    writes: [],
    reset: () => {
      script.stores.clear();
      script.records.clear();
      script.writes.length = 0;
    },
  };
  const database = {
    onversionchange: null,
    transaction: () => createTransaction(script),
    close: () => {},
  };
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: {
      open: (): ScriptedOpenRequest => {
        const request: ScriptedOpenRequest = {
          result: database,
          error: null,
          onsuccess: null,
          onerror: null,
          onupgradeneeded: null,
        };
        queueMicrotask(() => request.onsuccess?.());
        return request;
      },
    },
  });
  return script;
}
