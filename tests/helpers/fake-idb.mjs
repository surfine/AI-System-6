// A small IndexedDB stand-in for the storage-port contract: stores are Maps,
// requests and transactions fire the events the port listens for, and a
// readwrite transaction keeps a snapshot it restores when the port aborts it
// (the write-fence rollback).
//
// Scope is exactly what the port uses: open/upgrade, key-path and out-of-line
// keys, get/getAll/getAllKeys/count/put/add/delete/clear, one index per store,
// and deleteDatabase. It is not a general IndexedDB implementation.

export function createFakeIndexedDB() {
  const databases = new Map();

  const eventTarget = () => ({
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
  });
  const fire = (target, type) => {
    setTimeout(() => {
      const event = { type, target };
      target[`on${type}`]?.(event);
      for (const listener of target.listeners[type] || []) listener(event);
    }, 0);
  };

  function createDatabase(name, version) {
    const stores = new Map();
    const storeNames = {
      contains: (store) => stores.has(store),
      get length() { return stores.size; },
      item: (index) => [...stores.keys()][index] ?? null,
      [Symbol.iterator]: () => stores.keys(),
    };

    function storeHandle(schema) {
      return {
        createIndex(indexName, keyPath) {
          schema.indexes.set(indexName, keyPath);
          return { name: indexName, keyPath };
        },
      };
    }

    function makeTransaction(names, mode) {
      const list = Array.isArray(names) ? names : [names];
      const snapshot = new Map(list.map((store) => [store, stores.has(store) ? new Map(stores.get(store).data) : null]));
      const tx = eventTarget();
      tx.mode = mode;
      tx.error = null;
      let pending = 0;
      let finished = false;

      const maybeComplete = () => {
        setTimeout(() => {
          if (finished || pending > 0) return;
          finished = true;
          fire(tx, "complete");
        }, 0);
      };
      const request = (produce) => {
        const req = eventTarget();
        pending += 1;
        Promise.resolve().then(produce).then(
          (value) => { req.result = value; fire(req, "success"); pending -= 1; maybeComplete(); },
          (error) => { req.error = error; fire(req, "error"); pending -= 1; maybeComplete(); },
        );
        return req;
      };

      tx.abort = () => {
        if (finished) return;
        finished = true;
        for (const [store, data] of snapshot) {
          if (data && stores.has(store)) stores.get(store).data = new Map(data);
        }
        tx.error = new Error("aborted");
        fire(tx, "abort");
      };

      tx.objectStore = (storeName) => {
        const schema = stores.get(storeName);
        if (!schema) throw new Error(`fake IndexedDB: no store ${storeName}`);
        // IndexedDB compares array keys by value; a Map compares by identity.
        const normalizeKey = (key) => Array.isArray(key) ? `array:${JSON.stringify(key)}` : key;
        const keyFor = (value, key) => {
          if (schema.keyPath !== null) return value?.[schema.keyPath];
          if (key !== undefined) return key;
          if (schema.autoIncrement) return schema.nextKey++;
          return undefined;
        };
        return {
          get: (key) => request(() => schema.data.get(normalizeKey(key))),
          getAll: () => request(() => [...schema.data.values()]),
          getAllKeys: () => request(() => [...schema.data.keys()].map((key) => schema.keys.get(key) ?? key)),
          count: () => request(() => schema.data.size),
          put(value, key) {
            return request(() => {
              const primary = keyFor(value, key);
              if (primary === undefined) throw new Error("fake IndexedDB: put without a key");
              schema.data.set(normalizeKey(primary), value);
              schema.keys.set(normalizeKey(primary), primary);
              return primary;
            });
          },
          delete: (key) => request(() => {
            schema.data.delete(normalizeKey(key));
            schema.keys.delete(normalizeKey(key));
          }),
          clear: () => request(() => { schema.data.clear(); schema.keys.clear(); }),
          index(indexName) {
            const keyPath = schema.indexes.get(indexName);
            if (!keyPath) throw new Error(`fake IndexedDB: no index ${indexName}`);
            return {
              getAll: (value) => request(() => [...schema.data.values()].filter((record) => record?.[keyPath] === value)),
            };
          },
        };
      };

      return tx;
    }

    return {
      name,
      version,
      objectStoreNames: storeNames,
      createObjectStore(storeName, options = {}) {
        const schema = {
          keyPath: options.keyPath ?? null,
          autoIncrement: options.autoIncrement === true,
          indexes: new Map(),
          data: new Map(),
          keys: new Map(),
          nextKey: 1,
        };
        stores.set(storeName, schema);
        return storeHandle(schema);
      },
      transaction: makeTransaction,
      close() {},
    };
  }

  const indexedDB = {
    open(name, version) {
      const req = eventTarget();
      setTimeout(() => {
        let database = databases.get(name);
        const wanted = version ?? 1;
        const upgrading = !database || wanted > database.version;
        if (!database) {
          database = createDatabase(name, wanted);
          databases.set(name, database);
        } else if (upgrading) {
          database.version = wanted;
        }
        req.result = database;
        if (upgrading) {
          req.transaction = { abort() {} };
          req.onupgradeneeded?.({ type: "upgradeneeded", target: req });
          for (const listener of req.listeners.upgradeneeded || []) listener({ type: "upgradeneeded", target: req });
        }
        fire(req, "success");
      }, 0);
      return req;
    },
    deleteDatabase(name) {
      const req = eventTarget();
      setTimeout(() => {
        databases.delete(name);
        fire(req, "success");
      }, 0);
      return req;
    },
    databases: async () => [...databases].map(([name, database]) => ({ name, version: database.version })),
  };

  return { indexedDB, databases };
}
