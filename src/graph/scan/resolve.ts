import type { CodeEdge, CodeSymbol } from '../../types.js';
import { observationId } from '../../capture/identity.js';
import { lastSegment } from '../modules/names.js';
import { createModuleContext } from '../modules/registry.js';
import type { ModuleContext } from '../modules/system.js';
import type { Reference } from '../types.js';
import { createBinder } from './binder.js';

export interface Linker {
  edgesFor(references: Reference[]): CodeEdge[];
  outcome(reference: Reference): string;
}

function edgeKey(reference: Reference, fromName: string): string {
  return [reference.file, fromName, reference.name, reference.relation].join('\0');
}

function edgeId(project: string, key: string, ordinal: number): string {
  return observationId('graph', 1, `${project}\0${key}\0${ordinal}`);
}

const positionOf = (reference: Reference): string => reference.origin ?? `${reference.line}`;

function startOf(position: string): [number, number] {
  const [line = 0, column = 0] = position.split('-', 1)[0]!.split(':').map(Number);
  return [line, column];
}

function ordinals(references: Reference[]): Map<string, number> {
  const positions = new Map<string, Set<string>>();
  for (const reference of references) {
    const key = edgeKey(reference, reference.from?.name ?? reference.file);
    const seen = positions.get(key);
    if (seen) seen.add(positionOf(reference));
    else positions.set(key, new Set([positionOf(reference)]));
  }
  const ordinal = new Map<string, number>();
  for (const [key, seen] of positions) {
    [...seen]
      .map((position) => ({ position, start: startOf(position) }))
      .sort((a, b) => a.start[0] - b.start[0] || a.start[1] - b.start[1])
      .forEach(({ position }, index) => ordinal.set(`${key}\0${position}`, index));
  }
  return ordinal;
}

export function createLinker(
  project: string,
  symbols: CodeSymbol[],
  references: Reference[],
  modules?: ModuleContext,
): Linker {
  const context = modules ?? createModuleContext('', new Set(symbols.map((symbol) => symbol.file)));
  const binder = createBinder(symbols, references, context);

  const outcome = (reference: Reference): string => {
    const resolution = binder.resolve(reference);
    if (!resolution) return '';
    const external = resolution.external ? 1 : 0;
    return `${resolution.target?.id ?? ''}|${resolution.confidence}|${resolution.score}|${external}`;
  };

  const edgesFor = (batch: Reference[]): CodeEdge[] => {
    const edges: CodeEdge[] = [];
    const origins = new Map<string, string>();
    const sealed = new Set<string>();
    const ordinal = ordinals(batch);
    for (const reference of batch) {
      const resolution = binder.resolve(reference);
      if (!resolution) continue;

      const fromName = reference.from?.name ?? reference.file;
      const key = edgeKey(reference, fromName);
      const edge: CodeEdge = {
        id: edgeId(project, key, ordinal.get(`${key}\0${positionOf(reference)}`) ?? 0),
        project,
        srcId: reference.from?.id ?? '',
        srcName: fromName,
        dstId: resolution.target?.id ?? '',
        dstName: reference.name,
        relation: reference.relation,
        confidence: resolution.confidence,
        score: resolution.score,
        file: reference.file,
        line: reference.line,
      };
      edges.push(edge);
      if (reference.origin !== undefined) origins.set(edge.id, reference.origin);
      if (resolution.external) sealed.add(edge.id);
    }
    return mergeMemberCalls(edges, origins, sealed);
  };

  return { edgesFor, outcome };
}

export function resolveEdges(
  project: string,
  symbols: CodeSymbol[],
  references: Reference[],
  modules?: ModuleContext,
): CodeEdge[] {
  return createLinker(project, symbols, references, modules).edgesFor(references);
}

function mergeMemberCalls(
  edges: CodeEdge[],
  origins: Map<string, string>,
  sealed: Set<string>,
): CodeEdge[] {
  const byLine = new Map<string, CodeEdge[]>();
  for (const edge of edges) {
    const key = `${edge.file}\0${edge.line}`;
    const bucket = byLine.get(key);
    if (bucket) bucket.push(edge);
    else byLine.set(key, [edge]);
  }

  const merged = new Set<string>();
  for (const bucket of byLine.values()) {
    for (const qualified of bucket) {
      const tail = lastSegment(qualified.dstName);
      if (tail === qualified.dstName) continue;
      for (const bare of bucket) {
        if (bare === qualified) continue;
        if (bare.dstName !== tail || bare.relation !== qualified.relation) continue;
        const from = origins.get(qualified.id);
        const to = origins.get(bare.id);
        if (from === undefined || to === undefined || from !== to) continue;
        if (!qualified.dstId && bare.dstId && !sealed.has(qualified.id)) {
          qualified.dstId = bare.dstId;
          qualified.confidence = bare.confidence;
          qualified.score = bare.score;
        }
        merged.add(bare.id);
      }
    }
  }
  return edges.filter((edge) => !merged.has(edge.id));
}
