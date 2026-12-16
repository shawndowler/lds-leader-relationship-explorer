import type { Graph, Hop, PathResult } from "./types.ts";
import { deriveLabel } from "./labeler.ts";

const DEFAULT_MAX_DEPTH = 30;

interface ParentEntry {
  prevId: string;
  hop: Hop;
}

function reconstructHops(
  fromId: string,
  toId: string,
  parents: Map<string, ParentEntry>
): { hops: Hop[]; path: string[] } {
  const hops: Hop[] = [];
  let cur = toId;
  while (cur !== fromId) {
    const entry = parents.get(cur);
    if (!entry) break;
    hops.push(entry.hop);
    cur = entry.prevId;
  }
  hops.reverse();
  const path = new Array<string>(hops.length + 1);
  path[0] = fromId;
  for (let i = 0; i < hops.length; i++) {
    path[i + 1] = hops[i].to_id;
  }
  return { hops, path };
}

export function findPath(
  graph: Graph,
  fromId: string,
  toId: string,
  options: { maxDepth?: number } = {}
): PathResult | null {
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;

  if (fromId === toId) {
    return {
      from_id: fromId,
      to_id: toId,
      path: [fromId],
      hops: [],
      path_length: 0,
      summary_label: "same person",
    };
  }

  if (!graph.nodes.has(fromId) || !graph.nodes.has(toId)) return null;

  const queueIds: string[] = [fromId];
  const queueDepths: number[] = [0];
  const visited = new Set<string>([fromId]);
  const parents = new Map<string, ParentEntry>();
  let head = 0;

  while (head < queueIds.length) {
    const id = queueIds[head];
    const depth = queueDepths[head];
    head++;

    if (depth >= maxDepth) continue;

    const node = graph.nodes.get(id);
    if (!node) continue;

    for (const edge of node.edges) {
      if (visited.has(edge.to_id)) continue;
      visited.add(edge.to_id);

      parents.set(edge.to_id, {
        prevId: id,
        hop: {
          from_id: id,
          to_id: edge.to_id,
          direction: edge.direction,
          relationship: edge.relationship,
        },
      });

      if (edge.to_id === toId) {
        const { hops, path } = reconstructHops(fromId, toId, parents);
        return {
          from_id: fromId,
          to_id: toId,
          path,
          hops,
          path_length: hops.length,
          summary_label: deriveLabel(hops, graph),
        };
      }

      queueIds.push(edge.to_id);
      queueDepths.push(depth + 1);
    }
  }

  return null;
}

export function getAllPaths(
  graph: Graph,
  fromId: string,
  options: { maxDepth?: number; leadersOnly?: boolean } = {}
): Map<string, PathResult> {
  const results = new Map<string, PathResult>();
  const { maxDepth = DEFAULT_MAX_DEPTH, leadersOnly = true } = options;

  if (!graph.nodes.has(fromId)) return results;

  const queueIds: string[] = [fromId];
  const queueDepths: number[] = [0];
  const visited = new Set<string>([fromId]);
  const parents = new Map<string, ParentEntry>();
  let head = 0;

  while (head < queueIds.length) {
    const id = queueIds[head];
    const depth = queueDepths[head];
    head++;

    if (depth >= maxDepth) continue;

    const node = graph.nodes.get(id);
    if (!node) continue;

    const nextDepth = depth + 1;
    for (const edge of node.edges) {
      if (visited.has(edge.to_id)) continue;
      visited.add(edge.to_id);

      parents.set(edge.to_id, {
        prevId: id,
        hop: {
          from_id: id,
          to_id: edge.to_id,
          direction: edge.direction,
          relationship: edge.relationship,
        },
      });

      const targetPerson = graph.people.get(edge.to_id);
      if (targetPerson && (!leadersOnly || targetPerson.is_leader) && edge.to_id !== fromId) {
        const { hops, path } = reconstructHops(fromId, edge.to_id, parents);
        results.set(edge.to_id, {
          from_id: fromId,
          to_id: edge.to_id,
          path,
          hops,
          path_length: hops.length,
          summary_label: deriveLabel(hops, graph),
        });
      }

      queueIds.push(edge.to_id);
      queueDepths.push(nextDepth);
    }
  }

  return results;
}
