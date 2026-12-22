import type { DatabaseSync } from 'node:sqlite';
import type { CodeEdge, CodeSymbol, EdgeFilter, ScannedFile, SymbolFilter } from '../../types.js';
import type { Row } from './rows.js';
import { toEdge, toSymbol } from './rows.js';
import type { GraphRows } from '../adapter.js';

function writeGraphRows(db: DatabaseSync, scan: GraphRows): void {
  const symbol = db.prepare(
    `INSERT OR REPLACE INTO symbols
         (id, project, name, kind, file, line, lang, signature)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const edge = db.prepare(
    `INSERT OR REPLACE INTO symbol_edges
         (id, project, src_id, src_name, dst_id, dst_name,
          relation, confidence, score, file, line)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const file = db.prepare(
    `INSERT OR REPLACE INTO scanned_files (project, path, hash, scanned_at)
       VALUES (?, ?, ?, ?)`,
  );
  for (const s of scan.symbols) {
    symbol.run(s.id, s.project, s.name, s.kind, s.file, s.line, s.lang, s.signature);
  }
  for (const e of scan.edges) {
    edge.run(
      e.id,
      e.project,
      e.srcId,
      e.srcName,
      e.dstId,
      e.dstName,
      e.relation,
      e.confidence,
      e.score,
      e.file,
      e.line,
    );
  }
  for (const f of scan.files) file.run(f.project, f.path, f.hash, f.scannedAt);
}

const DELETE_BATCH = 500;

function deleteGraphRows(db: DatabaseSync, project: string, files: string[] | null): number {
  const batches: (string[] | null)[] = files === null ? [null] : [];
  for (let start = 0; files !== null && start < files.length; start += DELETE_BATCH) {
    batches.push(files.slice(start, start + DELETE_BATCH));
  }
  let removed = 0;
  for (const batch of batches) {
    const holes = batch?.map(() => '?').join(',');
    const where = batch ? `project = ? AND file IN (${holes})` : 'project = ?';
    const cacheWhere = batch ? `project = ? AND path IN (${holes})` : 'project = ?';
    const params = (batch ? [project, ...batch] : [project]) as never[];
    removed += Number(db.prepare(`DELETE FROM symbols WHERE ${where}`).run(...params).changes);
    db.prepare(`DELETE FROM symbol_edges WHERE ${where}`).run(...params);
    db.prepare(`DELETE FROM scanned_files WHERE ${cacheWhere}`).run(...params);
  }
  return removed;
}

function inTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec('BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export async function upsertGraph(db: DatabaseSync, scan: GraphRows): Promise<void> {
  inTransaction(db, () => writeGraphRows(db, scan));
}

export async function replaceGraph(
  db: DatabaseSync,
  project: string,
  files: string[] | null,
  scan: GraphRows,
): Promise<void> {
  inTransaction(db, () => {
    deleteGraphRows(db, project, files);
    writeGraphRows(db, scan);
  });
}

export async function findSymbols(db: DatabaseSync, filter: SymbolFilter): Promise<CodeSymbol[]> {
  const conditions = ['project = ?'];
  const params: unknown[] = [filter.project];
  if (filter.name) {
    conditions.push('name = ?');
    params.push(filter.name);
  }
  if (filter.file) {
    conditions.push('file = ?');
    params.push(filter.file);
  }
  params.push(filter.limit ?? 500);

  const rows = db
    .prepare(
      `SELECT * FROM symbols WHERE ${conditions.join(' AND ')}
         ORDER BY file, line LIMIT ?`,
    )
    .all(...(params as never[])) as Row[];
  return rows.map(toSymbol);
}

export async function symbolNames(
  db: DatabaseSync,
  project: string,
  limit: number,
): Promise<string[]> {
  const rows = db
    .prepare('SELECT name FROM symbols WHERE project = ? ORDER BY file, line LIMIT ?')
    .all(project, limit) as Row[];
  return rows.map((row) => row['name'] as string);
}

export async function findEdges(db: DatabaseSync, filter: EdgeFilter): Promise<CodeEdge[]> {
  const lookups: string[] = [];
  const lookupParams: unknown[] = [];
  const holes = (values: readonly string[]): string => values.map(() => '?').join(',');
  for (const [column, ids] of [
    ['src_id', filter.srcIds],
    ['dst_id', filter.dstIds],
  ] as const) {
    if (!ids || ids.length === 0) continue;
    lookups.push(`SELECT id FROM symbol_edges WHERE project = ? AND ${column} IN (${holes(ids)})`);
    lookupParams.push(filter.project, ...ids);
  }
  for (const [side, names] of [
    ['src', filter.unresolvedSrcNames],
    ['dst', filter.unresolvedDstNames],
  ] as const) {
    if (!names || names.length === 0) continue;
    lookups.push(
      `SELECT id FROM symbol_edges WHERE project = ? AND ${side}_name IN (${holes(names)}) AND ${side}_id = ''`,
    );
    lookupParams.push(filter.project, ...names);
  }

  let where: string;
  const params: unknown[] = [];
  if (lookups.length > 0) {
    where = `id IN (${lookups.join(' UNION ')})`;
    params.push(...lookupParams);
  } else {
    where = 'project = ?';
    params.push(filter.project);
  }
  if (filter.dstName !== undefined) {
    const suffix = `.${filter.dstName}`;
    where += ' AND (dst_name = ? OR substr(dst_name, -length(?)) = ?)';
    params.push(filter.dstName, suffix, suffix);
  }
  params.push(filter.limit ?? 2000);

  const rows = db
    .prepare(`SELECT * FROM symbol_edges WHERE ${where} ORDER BY file, line, id LIMIT ?`)
    .all(...(params as never[])) as Row[];
  return rows.map(toEdge);
}

export async function scannedFiles(
  db: DatabaseSync,
  project: string,
  limit?: number,
): Promise<ScannedFile[]> {
  const rows = (
    limit === undefined
      ? db.prepare('SELECT * FROM scanned_files WHERE project = ?').all(project)
      : db.prepare('SELECT * FROM scanned_files WHERE project = ? LIMIT ?').all(project, limit)
  ) as Row[];
  return rows.map((row) => ({
    project: row['project'] as string,
    path: row['path'] as string,
    hash: row['hash'] as string,
    scannedAt: row['scanned_at'] as number,
  }));
}

export async function removeGraph(
  db: DatabaseSync,
  project: string,
  files?: string[],
): Promise<number> {
  const scoped = files !== undefined && files.length > 0;
  return inTransaction(db, () => deleteGraphRows(db, project, scoped ? files : null));
}
