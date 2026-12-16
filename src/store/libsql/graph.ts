import type { CodeEdge, CodeSymbol, EdgeFilter, ScannedFile, SymbolFilter } from '../../types.js';
import { deleteStatements, writeStatements } from './graph-write.js';
import type { StoredGraph } from './graph-diff.js';
import {
  asText,
  incrementalSteps,
  STORED_EDGE_COLUMNS,
  STORED_SYMBOL_COLUMNS,
  storedFingerprint,
} from './graph-diff.js';
import type { GraphRows } from '../adapter.js';
import type { Client, Value } from './driver.js';
import { run, runInOrder } from './driver.js';
import { changedCount } from './rows.js';
import { toEdge, toSymbol } from '../sqlite/rows.js';

export async function upsertGraph(client: Client, scan: GraphRows): Promise<void> {
  await runInOrder(client, writeStatements(scan));
}

const READ_PAGE = 20000;

async function readKeyed(
  client: Client,
  table: string,
  key: string,
  columns: string,
  fileColumn: string,
  project: string,
  files: string[] | null,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const scope = files === null ? '' : ` AND ${fileColumn} IN (SELECT value FROM json_each(?))`;
  const select = columns ? `${key}, ${columns}` : key;
  let after = '';
  for (;;) {
    const args: Value[] = [project];
    if (files !== null) args.push(JSON.stringify(files));
    args.push(after, READ_PAGE);
    const res = await client.execute({
      sql: `SELECT ${select} FROM ${table} WHERE project = ?${scope} AND ${key} > ?
            ORDER BY ${key} LIMIT ?`,
      args,
    });
    for (const row of res.rows) {
      const values = Object.values(row);
      out.set(asText(values[0]) ?? '', storedFingerprint(values.slice(1)));
    }
    if (res.rows.length < READ_PAGE) return out;
    after = asText(Object.values(res.rows[res.rows.length - 1] ?? {})[0]) ?? '';
  }
}

const FILES_PER_READ = 200;

async function readStored(
  client: Client,
  project: string,
  files: string[] | null,
  scan: GraphRows,
): Promise<StoredGraph> {
  let wanted = files;
  if (wanted === null) {
    const cached = await readKeyed(client, 'scanned_files', 'path', '', 'path', project, null);
    wanted = [...new Set([...cached.keys(), ...scan.files.map((file) => file.path)])];
  }
  const stored: StoredGraph = { symbols: new Map(), edges: new Map(), files: new Set() };
  for (let i = 0; i < wanted.length; i += FILES_PER_READ) {
    const part = wanted.slice(i, i + FILES_PER_READ);
    const [symbols, edges, paths] = await Promise.all([
      readKeyed(client, 'symbols', 'id', STORED_SYMBOL_COLUMNS, 'file', project, part),
      readKeyed(client, 'symbol_edges', 'id', STORED_EDGE_COLUMNS, 'file', project, part),
      readKeyed(client, 'scanned_files', 'path', '', 'path', project, part),
    ]);
    for (const [id, print] of symbols) stored.symbols.set(id, print);
    for (const [id, print] of edges) stored.edges.set(id, print);
    for (const path of paths.keys()) stored.files.add(path);
  }
  return stored;
}

export async function replaceGraph(
  client: Client,
  project: string,
  files: string[] | null,
  scan: GraphRows,
): Promise<void> {
  if (files !== null && files.length === 0) {
    await runInOrder(client, writeStatements(scan));
    return;
  }
  const stored = await readStored(client, project, files, scan);
  const { steps } = incrementalSteps(project, stored, scan);
  for (const step of steps) await client.execute(step);
  const others = {
    symbols: scan.symbols.filter((row) => row.project !== project),
    edges: scan.edges.filter((row) => row.project !== project),
    files: scan.files.filter((row) => row.project !== project),
  };
  if (others.symbols.length + others.edges.length + others.files.length > 0) {
    await runInOrder(client, writeStatements(others));
  }
}

export async function removeGraph(
  client: Client,
  project: string,
  files?: string[],
): Promise<number> {
  const scoped = files !== undefined && files.length > 0;
  const [symbols] = await run(client, deleteStatements(project, scoped ? files : null));
  return changedCount(symbols?.rowsAffected);
}

const SYMBOL_COLUMNS = 'id, name, kind, file, line, lang, signature';
const EDGE_COLUMNS =
  'id, src_id, src_name, dst_id, dst_name, relation, confidence, score, file, line';

export async function findSymbols(client: Client, filter: SymbolFilter): Promise<CodeSymbol[]> {
  const conditions = ['project = ?'];
  const args: Value[] = [filter.project];
  if (filter.name) {
    conditions.push('name = ?');
    args.push(filter.name);
  }
  if (filter.file) {
    conditions.push('file = ?');
    args.push(filter.file);
  }
  args.push(filter.limit ?? 500);
  const res = await client.execute({
    sql: `SELECT ${SYMBOL_COLUMNS} FROM symbols WHERE ${conditions.join(' AND ')}
          ORDER BY file, line LIMIT ?`,
    args,
  });
  return res.rows.map((row) => toSymbol({ ...row, project: filter.project }));
}

export async function symbolNames(
  client: Client,
  project: string,
  limit: number,
): Promise<string[]> {
  const res = await client.execute({
    sql: 'SELECT name FROM symbols WHERE project = ? ORDER BY file, line LIMIT ?',
    args: [project, limit],
  });
  return res.rows.map((row) => row['name'] as string);
}

export async function findEdges(client: Client, filter: EdgeFilter): Promise<CodeEdge[]> {
  const listed = 'IN (SELECT value FROM json_each(?))';
  const lookups: string[] = [];
  const args: Value[] = [];
  for (const [column, ids] of [
    ['src_id', filter.srcIds],
    ['dst_id', filter.dstIds],
  ] as const) {
    if (!ids || ids.length === 0) continue;
    lookups.push(`SELECT id FROM symbol_edges WHERE project = ? AND ${column} ${listed}`);
    args.push(filter.project, JSON.stringify(ids));
  }
  for (const [side, names] of [
    ['src', filter.unresolvedSrcNames],
    ['dst', filter.unresolvedDstNames],
  ] as const) {
    if (!names || names.length === 0) continue;
    lookups.push(
      `SELECT id FROM symbol_edges WHERE project = ? AND ${side}_id = '' AND ${side}_name ${listed}`,
    );
    args.push(filter.project, JSON.stringify(names));
  }
  let where: string;
  if (lookups.length > 0) {
    where = `id IN (${lookups.join(' UNION ')})`;
  } else {
    where = 'project = ?';
    args.push(filter.project);
  }
  if (filter.dstName !== undefined) {
    const suffix = `.${filter.dstName}`;
    where += ' AND (dst_name = ? OR substr(dst_name, -length(?)) = ?)';
    args.push(filter.dstName, suffix, suffix);
  }
  args.push(filter.limit ?? 2000);
  const res = await client.execute({
    sql: `SELECT ${EDGE_COLUMNS} FROM symbol_edges WHERE ${where}
          ORDER BY file, line, id LIMIT ?`,
    args,
  });
  return res.rows.map((row) => toEdge({ ...row, project: filter.project }));
}

export async function scannedFiles(
  client: Client,
  project: string,
  limit?: number,
): Promise<ScannedFile[]> {
  const res = await client.execute({
    sql: `SELECT path, hash, scanned_at FROM scanned_files WHERE project = ?${limit === undefined ? '' : ' LIMIT ?'}`,
    args: limit === undefined ? [project] : [project, limit],
  });
  return res.rows.map((row) => ({
    project,
    path: row['path'] as string,
    hash: row['hash'] as string,
    scannedAt: Number(row['scanned_at']),
  }));
}
