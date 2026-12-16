import type { GraphRows } from '../adapter.js';
import type { Statement } from './driver.js';
import type { Table } from './graph-write.js';
import { EDGES, FILES, LISTED, SYMBOLS, upsertSql } from './graph-write.js';
const ROWS_PER_STEP = 2000;

export interface StoredGraph {
  symbols: Map<string, string>;
  edges: Map<string, string>;
  files: Set<string>;
}

export function asText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean') {
    return `${value}`;
  }
  return JSON.stringify(value);
}

export function storedFingerprint(values: unknown[]): string {
  return JSON.stringify(values.map(asText));
}

const fingerprintOf = <T>(table: Table<T>, row: T): string =>
  storedFingerprint(table.values(row).slice(1));

export const STORED_SYMBOL_COLUMNS = SYMBOLS.columns.slice(1).join(', ');
export const STORED_EDGE_COLUMNS = EDGES.columns.slice(1).join(', ');

function chunks<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

function deleteByKey<T>(table: Table<T>, project: string, ids: string[]): Statement[] {
  return chunks(ids, ROWS_PER_STEP).map((part) => ({
    sql: `DELETE FROM ${table.name} WHERE +project = ? AND ${table.idColumn} ${LISTED}`,
    args: [project, JSON.stringify(part)],
  }));
}

function upsertSteps<T>(table: Table<T>, project: string, rows: T[]): Statement[] {
  const sql = upsertSql(table);
  return chunks(rows, ROWS_PER_STEP).map((part) => ({
    sql,
    args: [project, JSON.stringify(part.map(table.values))],
  }));
}

function lineSteps<T>(table: Table<T>, project: string, rows: T[]): Statement[] {
  const at = table.columns.indexOf('line');
  return chunks(rows, ROWS_PER_STEP).map((part) => ({
    sql: `UPDATE ${table.name} SET line = moved.value->>1
          FROM json_each(?) AS moved
          WHERE ${table.name}.${table.idColumn} = moved.value->>0 AND +${table.name}.project = ?`,
    args: [JSON.stringify(part.map((row) => [table.id(row), table.values(row)[at]])), project],
  }));
}

function onlyLineMoved<T>(table: Table<T>, stored: string, row: T): boolean {
  const before = JSON.parse(stored) as (string | null)[];
  const after = JSON.parse(fingerprintOf(table, row)) as (string | null)[];
  const line = table.columns.indexOf('line') - 1;
  return before.every((value, i) => i === line || value === after[i]);
}

function split<T>(
  table: Table<T>,
  stored: Map<string, string>,
  rows: T[],
): { moved: T[]; fresh: T[] } {
  const moved: T[] = [];
  const fresh: T[] = [];
  for (const row of rows) {
    const before = stored.get(table.id(row));
    if (before === fingerprintOf(table, row)) continue;
    if (before !== undefined && onlyLineMoved(table, before, row)) moved.push(row);
    else fresh.push(row);
  }
  return { moved, fresh };
}

export function incrementalSteps(
  project: string,
  stored: StoredGraph,
  scan: GraphRows,
): { steps: Statement[]; changed: number; deleted: number } {
  const mine = <T>(table: Table<T>, rows: T[]): T[] =>
    rows.filter((row) => table.project(row) === project);
  const symbols = mine(SYMBOLS, scan.symbols);
  const edges = mine(EDGES, scan.edges);
  const files = mine(FILES, scan.files);

  const symbolRows = split(SYMBOLS, stored.symbols, symbols);
  const edgeRows = split(EDGES, stored.edges, edges);
  const keepSymbols = new Set(symbols.map((row) => row.id));
  const keepEdges = new Set(edges.map((row) => row.id));
  const keepFiles = new Set(files.map((row) => row.path));
  const staleSymbols = [...stored.symbols.keys()].filter((id) => !keepSymbols.has(id));
  const staleEdges = [...stored.edges.keys()].filter((id) => !keepEdges.has(id));
  const staleFiles = [...stored.files].filter((path) => !keepFiles.has(path));

  return {
    steps: [
      ...deleteByKey(EDGES, project, staleEdges),
      ...deleteByKey(SYMBOLS, project, staleSymbols),
      ...deleteByKey(FILES, project, staleFiles),
      ...lineSteps(SYMBOLS, project, symbolRows.moved),
      ...lineSteps(EDGES, project, edgeRows.moved),
      ...upsertSteps(SYMBOLS, project, symbolRows.fresh),
      ...upsertSteps(EDGES, project, edgeRows.fresh),
      ...upsertSteps(FILES, project, files),
    ],
    changed:
      symbolRows.moved.length +
      symbolRows.fresh.length +
      edgeRows.moved.length +
      edgeRows.fresh.length,
    deleted: staleSymbols.length + staleEdges.length,
  };
}
