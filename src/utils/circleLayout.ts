import type { Graph, PositionCode } from "../graph/types";

const FP_Q12_CODES: ReadonlySet<PositionCode> = new Set<PositionCode>([
  "church-president",
  "fp-first-counselor",
  "fp-second-counselor",
  "fp-counselor",
  "q12-president",
  "q12-member",
]);

// Lower number = higher office.
const OFFICE_RANK: Record<PositionCode, number> = {
  "church-president": 1,
  "fp-first-counselor": 2,
  "fp-second-counselor": 2,
  "fp-counselor": 2,
  "q12-president": 3,
  "q12-member": 4,
  "presiding-bishop": 99,
  "presiding-patriarch": 99,
};

const OFFICE_LABEL: Record<PositionCode, string> = {
  "church-president": "President of the Church",
  "fp-first-counselor": "Counselor in the First Presidency",
  "fp-second-counselor": "Counselor in the First Presidency",
  "fp-counselor": "Counselor in the First Presidency",
  "q12-president": "President of the Quorum of the Twelve",
  "q12-member": "Apostle",
  "presiding-bishop": "Presiding Bishop",
  "presiding-patriarch": "Presiding Patriarch",
};

export interface LeaderEntry {
  personId: string;
  firstCallDate: string;
  highestOffice: string;
  seniorityTiebreak: number;
}

const leadersCache = new WeakMap<Graph, LeaderEntry[]>();

export function collectLeaders(graph: Graph): LeaderEntry[] {
  const cached = leadersCache.get(graph);
  if (cached) return cached;

  const byPerson = new Map<
    string,
    {
      firstCallDate: string;
      bestRank: number;
      bestCode: PositionCode;
      tiebreak: number;
    }
  >();

  for (const pos of graph.positions) {
    if (!FP_Q12_CODES.has(pos.position_code)) continue;
    const existing = byPerson.get(pos.person_id);
    if (!existing) {
      byPerson.set(pos.person_id, {
        firstCallDate: pos.ordination_date,
        bestRank: OFFICE_RANK[pos.position_code],
        bestCode: pos.position_code,
        tiebreak: pos.seniority_tiebreak,
      });
      continue;
    }
    if (pos.ordination_date < existing.firstCallDate) {
      existing.firstCallDate = pos.ordination_date;
      existing.tiebreak = pos.seniority_tiebreak;
    }
    const rank = OFFICE_RANK[pos.position_code];
    if (rank < existing.bestRank) {
      existing.bestRank = rank;
      existing.bestCode = pos.position_code;
    }
  }

  const entries: LeaderEntry[] = [];
  for (const [personId, v] of byPerson) {
    entries.push({
      personId,
      firstCallDate: v.firstCallDate,
      highestOffice: OFFICE_LABEL[v.bestCode],
      seniorityTiebreak: v.tiebreak,
    });
  }

  entries.sort(
    (a, b) =>
      a.firstCallDate.localeCompare(b.firstCallDate) ||
      a.seniorityTiebreak - b.seniorityTiebreak
  );

  leadersCache.set(graph, entries);
  return entries;
}

export interface CirclePoint {
  angle: number;
  x: number;
  y: number;
}

export function computeAngles(
  leaderIds: string[],
  cx: number,
  cy: number,
  radius: number
): Map<string, CirclePoint> {
  const out = new Map<string, CirclePoint>();
  const n = leaderIds.length;
  if (n === 0) return out;
  for (let i = 0; i < n; i++) {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
    out.set(leaderIds[i], {
      angle,
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  }
  return out;
}

export type ThicknessTier = 1 | 2 | 3 | 4 | 5;

export interface LeaderEdge {
  a: string;
  b: string;
  hops: number;
  tier: ThicknessTier;
}

export interface LeaderGraphData {
  /** All undirected leader-to-leader edges (≤30 hops), sorted thinnest-first. */
  edges: LeaderEdge[];
  /** Edges grouped by thickness tier (5 → 1) for batched Canvas drawing. */
  byTier: Record<ThicknessTier, LeaderEdge[]>;
  /** Adjacency list per leader ID for O(1) hover lookups. */
  adjacency: Map<string, LeaderEdge[]>;
}

const MAX_HOPS = 30;
const leaderGraphCache = new WeakMap<Graph, LeaderGraphData>();

function tierForHops(hops: number): ThicknessTier {
  if (hops <= 1) return 1;
  if (hops === 2) return 2;
  if (hops === 3) return 3;
  if (hops === 4) return 4;
  return 5;
}

/**
 * Lightweight all-pairs shortest-path hop counts between leaders.
 * Uses a depth-only BFS (no Hop object or label allocations) and caches
 * the result per Graph instance so reopening the visualizer is instant.
 */
export function computeLeaderGraph(
  graph: Graph,
  leaderIds: string[]
): LeaderGraphData {
  const cached = leaderGraphCache.get(graph);
  if (cached) return cached;

  const leaderIndex = new Map<string, number>();
  for (let i = 0; i < leaderIds.length; i++) {
    leaderIndex.set(leaderIds[i], i);
  }

  const edges: LeaderEdge[] = [];
  const adjacency = new Map<string, LeaderEdge[]>();
  for (const id of leaderIds) adjacency.set(id, []);

  for (let i = 0; i < leaderIds.length; i++) {
    const startId = leaderIds[i];
    if (!graph.nodes.has(startId)) continue;

    const queueIds: string[] = [startId];
    const queueDepths: number[] = [0];
    const visited = new Set<string>([startId]);
    let head = 0;

    while (head < queueIds.length) {
      const id = queueIds[head];
      const depth = queueDepths[head];
      head++;

      if (depth >= MAX_HOPS) continue;

      const node = graph.nodes.get(id);
      if (!node) continue;

      const nextDepth = depth + 1;
      for (const edge of node.edges) {
        const nextId = edge.to_id;
        if (visited.has(nextId)) continue;
        visited.add(nextId);

        const j = leaderIndex.get(nextId);
        // Only record each undirected pair once (i < j).
        if (j !== undefined && j > i) {
          const leaderEdge: LeaderEdge = {
            a: startId,
            b: nextId,
            hops: nextDepth,
            tier: tierForHops(nextDepth),
          };
          edges.push(leaderEdge);
          adjacency.get(startId)!.push(leaderEdge);
          adjacency.get(nextId)!.push(leaderEdge);
        }

        queueIds.push(nextId);
        queueDepths.push(nextDepth);
      }
    }
  }

  // Sort thinnest (tier 5) first so closer relationships draw on top.
  edges.sort((x, y) => y.tier - x.tier || y.hops - x.hops);

  const byTier: Record<ThicknessTier, LeaderEdge[]> = {
    1: [],
    2: [],
    3: [],
    4: [],
    5: [],
  };
  for (const e of edges) {
    byTier[e.tier].push(e);
  }
  for (const list of adjacency.values()) {
    list.sort((x, y) => y.tier - x.tier || y.hops - x.hops);
  }

  const data: LeaderGraphData = { edges, byTier, adjacency };
  leaderGraphCache.set(graph, data);
  return data;
}
