import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check } from '../lib/check.mjs';
import { createStore } from '../../dist/store/index.js';
import { isRemoteDatabase, withLocalGraph } from '../../dist/store/local-graph.js';
import { graphIsLocal } from '../../dist/context.js';
import { ConfigSchema } from '../../dist/config/index.js';

const rows = (project) => ({
  symbols: [
    {
      id: `${project}-s`,
      project,
      name: 'run',
      kind: 'function',
      file: 'a.ts',
      line: 1,
      lang: 'typescript',
      signature: '',
    },
  ],
  edges: [
    {
      id: `${project}-e`,
      project,
      srcId: `${project}-s`,
      srcName: 'run',
      dstId: '',
      dstName: 'other',
      relation: 'calls',
      confidence: 'INFERRED',
      score: 1,
      file: 'a.ts',
      line: 2,
    },
  ],
  files: [{ project, path: 'a.ts', hash: 'h', scannedAt: 1 }],
});

export default async function run() {
  const dir = mkdtempSync(join(tmpdir(), 'local-graph-'));
  try {
    const memory = await createStore(join(dir, 'memory.db'));
    await memory.init();
    let opened = 0;
    const store = withLocalGraph(memory, async () => {
      opened += 1;
      return createStore(join(dir, 'graph.db'));
    });

    await store.upsertSession({ id: 's1', project: '/p', startedAt: 1 });
    check('a memory-only call does not open the local graph', opened === 0);

    await store.replaceGraph('/p', null, rows('/p'));
    await store.replaceGraph('/q', null, rows('/q'));
    const graph = await createStore(join(dir, 'graph.db'));
    await graph.init();
    check(
      'graph rows go to the local file, not the memory database',
      (await graph.scannedFiles('/p')).length === 1 &&
        (await memory.scannedFiles('/p')).length === 0 &&
        opened === 1,
    );
    check(
      'graph lookups read the local file',
      (await store.findEdges({ project: '/p', srcIds: ['/p-s'] })).length === 1 &&
        (await store.findSymbols({ project: '/p', name: 'run' })).length === 1,
    );
    check('sessions stay in the memory database', (await memory.getSession('s1')) !== null);

    await store.remove({ project: '/p' });
    check(
      'forgetting a project also clears its local graph, and only that project',
      (await graph.scannedFiles('/p')).length === 0 &&
        (await graph.scannedFiles('/q')).length === 1,
    );
    await graph.close();
    await store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  check(
    'remote connection strings are told apart from local files',
    ['libsql://x.turso.io', 'https://x.turso.io', 'postgres://h/db', 'mongodb+srv://h'].every(
      isRemoteDatabase,
    ) && !['/home/me/memory.db', 'file:/x.db', 'sqlite:///x.db'].some(isRemoteDatabase),
  );
  const config = (database, store) => ConfigSchema.parse({ database, graph: { store } });
  check(
    'the graph is local by default for every remote database, and in a local one it stays put',
    graphIsLocal(config('libsql://x.turso.io', 'auto')) &&
      graphIsLocal(config('postgres://h/db', 'auto')) &&
      graphIsLocal(config('mongodb+srv://h/db', 'auto')) &&
      !graphIsLocal(config('/home/me/memory.db', 'auto')) &&
      !graphIsLocal(config('libsql://x.turso.io', 'database')) &&
      graphIsLocal(config('/home/me/memory.db', 'local')),
  );
}

export async function stableEdgeIds() {
  const { execFileSync } = await import('node:child_process');
  const { writeFileSync } = await import('node:fs');
  const { scanRepository } = await import('../../dist/graph/index.js');
  const dir = mkdtempSync(join(tmpdir(), 'edge-ids-'));
  const cache = mkdtempSync(join(tmpdir(), 'edge-ids-cache-'));
  const previous = process.env.CLAUDE_DB_GRAPH_CACHE;
  process.env.CLAUDE_DB_GRAPH_CACHE = cache;
  try {
    const body = [
      'export function helper(n: number) { return n + 1; }',
      'export function main() {',
      '  helper(1);',
      '  helper(2); helper(3);',
      '}',
    ];
    const scan = async (lines) => {
      writeFileSync(join(dir, 'a.ts'), lines.join('\n'));
      execFileSync('git', ['-C', dir, 'add', '-A']);
      const result = await scanRepository({ root: dir, project: '/edge-ids', force: true });
      return result.edges.filter((edge) => edge.dstName === 'helper');
    };
    execFileSync('git', ['-C', dir, 'init', '-q']);
    const before = await scan(body);
    const after = await scan(['// a comment', '// and another', ...body]);
    const ids = (edges) =>
      edges
        .map((edge) => edge.id)
        .sort()
        .join(',');
    check(
      'edges keep their ids when lines above them move',
      before.length === 3 && ids(before) === ids(after),
      `${before.length} edges`,
    );
    check(
      'and carry the new line numbers',
      after.every((edge) => before.find((old) => old.id === edge.id)?.line === edge.line - 2),
    );
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_DB_GRAPH_CACHE;
    else process.env.CLAUDE_DB_GRAPH_CACHE = previous;
    rmSync(dir, { recursive: true, force: true });
    rmSync(cache, { recursive: true, force: true });
  }
}
