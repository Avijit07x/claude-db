import type { RemoveFilter } from '../types.js';
import type { MemoryStore } from './adapter.js';
import { isWholeScope } from './adapter.js';

type GraphMethod =
  | 'upsertGraph'
  | 'replaceGraph'
  | 'findSymbols'
  | 'symbolNames'
  | 'findEdges'
  | 'scannedFiles'
  | 'removeGraph';

const GRAPH_METHODS: ReadonlySet<string> = new Set<GraphMethod>([
  'upsertGraph',
  'replaceGraph',
  'findSymbols',
  'symbolNames',
  'findEdges',
  'scannedFiles',
  'removeGraph',
]);

export function withLocalGraph(
  memory: MemoryStore,
  openGraph: () => Promise<MemoryStore>,
): MemoryStore {
  let opened: Promise<MemoryStore> | null = null;
  const graph = (): Promise<MemoryStore> => {
    opened ??= openGraph().then(async (store) => {
      await store.init();
      return store;
    });
    return opened;
  };

  const overrides: Partial<MemoryStore> = {
    async close(): Promise<void> {
      const pending = opened;
      await Promise.all([memory.close(), pending?.then((store) => store.close())]);
    },

    async remove(filter: RemoveFilter): Promise<number> {
      const removed = await memory.remove(filter);
      if (isWholeScope(filter)) await (await graph()).remove(filter);
      return removed;
    },
  };

  return new Proxy(memory, {
    get(target, property, receiver) {
      if (typeof property === 'string' && property in overrides) {
        return overrides[property as keyof MemoryStore];
      }
      if (typeof property === 'string' && GRAPH_METHODS.has(property)) {
        return async (...args: unknown[]) => {
          const store = await graph();
          const method = Reflect.get(store, property) as (...a: unknown[]) => Promise<unknown>;
          return method.apply(store, args);
        };
      }
      const value: unknown = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') return value;
      return (value as (...args: unknown[]) => unknown).bind(target);
    },
  });
}

export function isRemoteDatabase(uri: string): boolean {
  return /^(mongodb(\+srv)?|postgres(ql)?|libsql|https?|wss?):\/\//i.test(uri.trim());
}
