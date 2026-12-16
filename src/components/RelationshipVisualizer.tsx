import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Graph, Person } from "../graph/types";
import { Portrait } from "./Portrait";
import {
  collectLeaders,
  computeAngles,
  computeLeaderGraph,
  type LeaderEntry,
  type CirclePoint,
  type ThicknessTier,
} from "../utils/circleLayout";
import {
  initialsOf,
  lifespanLabel,
  resolvePhotoSrc,
  resolvePhotoThumbSrc,
} from "../utils/format";

interface RelationshipVisualizerProps {
  graph: Graph;
  onSelect: (personId: string) => void;
}

const VB = 1000;
const CENTER = VB / 2;
const RING_RADIUS = 434;
const PORTRAIT_W = 26;
const PORTRAIT_H = 34;
const MAX_SLIDER_HOPS = 30;

const TIERS_DESC: readonly ThicknessTier[] = [5, 4, 3, 2, 1];

const TIER_WIDTHS: Record<ThicknessTier, number> = {
  1: 2.4,
  2: 1.8,
  3: 1.3,
  4: 0.9,
  5: 0.5,
};

const TIER_BASE_ALPHA: Record<ThicknessTier, number> = {
  1: 0.30,
  2: 0.25,
  3: 0.20,
  4: 0.17,
  5: 0.13,
};

const BASE_RGB = "138, 106, 58";
const HIGHLIGHT_CORE = "#3586f0";
const HIGHLIGHT_HALO = "rgba(67, 151, 248, 0.24)";

type NodeState = "idle" | "hovered" | "connected" | "dimmed";

interface RingNodeProps {
  leader: LeaderEntry;
  person: Person;
  point: CirclePoint;
  state: NodeState;
  onActivate: (id: string | null) => void;
  onSelect: (id: string) => void;
}

const VizRingNode = memo(function VizRingNode({
  leader,
  person,
  point,
  state,
  onActivate,
  onSelect,
}: RingNodeProps) {
  const fullSrc = person.photo ? resolvePhotoSrc(person.photo.src) : null;
  const thumbSrc = person.photo ? resolvePhotoThumbSrc(person.photo.src) ?? fullSrc : null;
  const [failedThumb, setFailedThumb] = useState(false);

  const effectiveSrc = failedThumb ? fullSrc : thumbSrc;

  const leftPct = (point.x / VB) * 100;
  const topPct = (point.y / VB) * 100;
  const widthPct = (PORTRAIT_W / VB) * 100;
  const heightPct = (PORTRAIT_H / VB) * 100;

  return (
    <button
      type="button"
      className={`viz-ring-node viz-ring-node--${state}`}
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        width: `${widthPct}%`,
        height: `${heightPct}%`,
      }}
      aria-label={`${person.display_name} — ${leader.highestOffice}`}
      onMouseEnter={() => onActivate(leader.personId)}
      onMouseLeave={() => onActivate(null)}
      onFocus={() => onActivate(leader.personId)}
      onBlur={() => onActivate(null)}
      onClick={() => onSelect(leader.personId)}
    >
      {effectiveSrc ? (
        <img
          src={effectiveSrc}
          alt=""
          className="viz-ring-img"
          decoding="async"
          draggable={false}
          onError={() => {
            if (!failedThumb && fullSrc && effectiveSrc !== fullSrc) setFailedThumb(true);
          }}
        />
      ) : (
        <span className="viz-ring-initials" aria-hidden="true">
          {initialsOf(person.display_name)}
        </span>
      )}
    </button>
  );
});

interface EraMarker {
  year: string;
  angle: number;
}

const ERA_TARGET_YEARS = [1830, 1850, 1875, 1900, 1925, 1950, 1975, 2000, 2020];

function computeEraMarkers(
  leaders: LeaderEntry[],
  points: Map<string, CirclePoint>
): EraMarker[] {
  if (leaders.length === 0) return [];
  const markers: EraMarker[] = [];
  const minAngleGap = 0.28; // ~16 degrees minimum separation between labels

  for (const target of ERA_TARGET_YEARS) {
    const match = leaders.find((l) => Number(l.firstCallDate.slice(0, 4)) >= target);
    if (!match) continue;
    const pt = points.get(match.personId);
    if (!pt) continue;
    const year = match.firstCallDate.slice(0, 4);
    const prev = markers[markers.length - 1];
    if (prev && (prev.year === year || pt.angle - prev.angle < minAngleGap)) continue;
    // Also avoid colliding with the first marker at 12 o'clock when wrapping around.
    if (markers.length > 0 && markers[0].angle + Math.PI * 2 - pt.angle < minAngleGap) continue;
    markers.push({ year, angle: pt.angle });
  }
  return markers;
}

export function RelationshipVisualizer({ graph, onSelect }: RelationshipVisualizerProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [maxHops, setMaxHops] = useState(5);
  const [frameSize, setFrameSize] = useState(720);

  const frameRef = useRef<HTMLDivElement>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement>(null);
  const hoverCanvasRef = useRef<HTMLCanvasElement>(null);

  const leaders = useMemo(() => collectLeaders(graph), [graph]);
  const leaderIds = useMemo(() => leaders.map((l) => l.personId), [leaders]);
  const leaderById = useMemo(() => {
    const m = new Map<string, LeaderEntry>();
    for (const l of leaders) m.set(l.personId, l);
    return m;
  }, [leaders]);

  const points = useMemo(
    () => computeAngles(leaderIds, CENTER, CENTER, RING_RADIUS),
    [leaderIds]
  );

  const eraMarkers = useMemo(
    () => computeEraMarkers(leaders, points),
    [leaders, points]
  );

  // Cached per-graph lightweight BFS — computed once, reused across visits.
  const leaderGraph = useMemo(
    () => computeLeaderGraph(graph, leaderIds),
    [graph, leaderIds]
  );

  // Cumulative edge count per slider threshold for O(1) display in the slider card.
  const edgeCountsByMaxHop = useMemo(() => {
    const counts = new Int32Array(MAX_SLIDER_HOPS + 1);
    for (const e of leaderGraph.edges) {
      if (e.hops <= MAX_SLIDER_HOPS) counts[e.hops]++;
    }
    for (let h = 1; h <= MAX_SLIDER_HOPS; h++) {
      counts[h] += counts[h - 1];
    }
    return counts;
  }, [leaderGraph]);

  // Measure the square frame so both canvases stay crisp on HiDPI and window resizes.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const next = Math.round(rect.width);
      if (next > 0) setFrameSize(next);
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Active (hovered/focused) leader's visible edges and connected peer set.
  const activeEdges = useMemo(() => {
    if (!hoveredId) return null;
    const adj = leaderGraph.adjacency.get(hoveredId);
    if (!adj || adj.length === 0) return [];
    return adj.filter((e) => e.hops <= maxHops);
  }, [hoveredId, leaderGraph, maxHops]);

  const connectedIds = useMemo(() => {
    if (!hoveredId || !activeEdges) return null;
    const set = new Set<string>();
    for (const e of activeEdges) {
      set.add(e.a === hoveredId ? e.b : e.a);
    }
    return set;
  }, [hoveredId, activeEdges]);

  // Draw base chord web + subtle guide ring & chronological era labels.
  // Runs ONLY when maxHops, frameSize, or graph changes — NEVER on hover!
  useEffect(() => {
    const canvas = baseCanvasRef.current;
    if (!canvas || frameSize <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(frameSize * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const scale = px / VB;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, VB, VB);

    // Subtle hairline ring behind the portraits
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, RING_RADIUS, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(138, 106, 58, 0.14)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Chronological era ticks & year labels along the outer perimeter
    ctx.save();
    ctx.font = '500 10.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = "rgba(138, 135, 117, 0.82)";
    ctx.strokeStyle = "rgba(138, 106, 58, 0.32)";
    ctx.lineWidth = 0.9;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const m of eraMarkers) {
      const cos = Math.cos(m.angle);
      const sin = Math.sin(m.angle);
      const tickInner = RING_RADIUS + 23;
      const tickOuter = RING_RADIUS + 29;
      const labelR = RING_RADIUS + 44;

      ctx.beginPath();
      ctx.moveTo(CENTER + tickInner * cos, CENTER + tickInner * sin);
      ctx.lineTo(CENTER + tickOuter * cos, CENTER + tickOuter * sin);
      ctx.stroke();

      ctx.fillText(m.year, CENTER + labelR * cos, CENTER + labelR * sin);
    }
    ctx.restore();

    // Batched quadratic Bezier chords: 5 strokes total for up to 3,218 edges!
    ctx.lineCap = "round";
    for (const tier of TIERS_DESC) {
      const list = leaderGraph.byTier[tier];
      if (list.length === 0) continue;

      ctx.beginPath();
      let hasAny = false;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.hops > maxHops) continue;
        const pa = points.get(e.a);
        const pb = points.get(e.b);
        if (!pa || !pb) continue;
        ctx.moveTo(pa.x, pa.y);
        ctx.quadraticCurveTo(CENTER, CENTER, pb.x, pb.y);
        hasAny = true;
      }
      if (!hasAny) continue;

      ctx.strokeStyle = `rgba(${BASE_RGB}, ${TIER_BASE_ALPHA[tier]})`;
      ctx.lineWidth = TIER_WIDTHS[tier];
      ctx.stroke();
    }
  }, [frameSize, maxHops, leaderGraph, points, eraMarkers]);

  // Draw hover highlight chords on a separate lightweight canvas (<0.2ms, zero feGaussianBlur).
  useEffect(() => {
    const canvas = hoverCanvasRef.current;
    if (!canvas || frameSize <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(frameSize * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const scale = px / VB;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, VB, VB);

    if (!hoveredId || !activeEdges || activeEdges.length === 0) return;

    ctx.lineCap = "round";

    // Pass 1: soft luminous halo (replaces expensive per-path SVG feGaussianBlur)
    for (const tier of TIERS_DESC) {
      ctx.beginPath();
      let hasAny = false;
      for (let i = 0; i < activeEdges.length; i++) {
        const e = activeEdges[i];
        if (e.tier !== tier) continue;
        const pa = points.get(e.a);
        const pb = points.get(e.b);
        if (!pa || !pb) continue;
        ctx.moveTo(pa.x, pa.y);
        ctx.quadraticCurveTo(CENTER, CENTER, pb.x, pb.y);
        hasAny = true;
      }
      if (!hasAny) continue;
      ctx.strokeStyle = HIGHLIGHT_HALO;
      ctx.lineWidth = TIER_WIDTHS[tier] + 4.2;
      ctx.stroke();
    }

    // Pass 2: crisp cobalt core stroke
    for (const tier of TIERS_DESC) {
      ctx.beginPath();
      let hasAny = false;
      for (let i = 0; i < activeEdges.length; i++) {
        const e = activeEdges[i];
        if (e.tier !== tier) continue;
        const pa = points.get(e.a);
        const pb = points.get(e.b);
        if (!pa || !pb) continue;
        ctx.moveTo(pa.x, pa.y);
        ctx.quadraticCurveTo(CENTER, CENTER, pb.x, pb.y);
        hasAny = true;
      }
      if (!hasAny) continue;
      ctx.strokeStyle = HIGHLIGHT_CORE;
      ctx.lineWidth = TIER_WIDTHS[tier] + 0.7;
      ctx.stroke();
    }
  }, [frameSize, hoveredId, activeEdges, points]);

  const handleActivate = useCallback((id: string | null) => {
    setHoveredId(id);
  }, []);

  const hoveredLeader = hoveredId ? leaderById.get(hoveredId) ?? null : null;
  const hoveredPerson = hoveredId ? graph.people.get(hoveredId) ?? null : null;
  const hoveredLifespan = hoveredPerson
    ? lifespanLabel(hoveredPerson.birth_date, hoveredPerson.death_date)
    : null;
  const hoveredConnCount = activeEdges ? activeEdges.length : 0;
  const totalVisibleLinks = edgeCountsByMaxHop[maxHops] ?? 0;

  return (
    <>
      {/* Slider first in DOM so on mobile it sits above the circle */}
      <div className="viz-slider-card">
        <label className="viz-slider-label" htmlFor="viz-relatedness">
          Relatedness
          <span className="viz-slider-value">≤ {maxHops}</span>
        </label>
        <input
          id="viz-relatedness"
          type="range"
          min={1}
          max={MAX_SLIDER_HOPS}
          value={maxHops}
          onChange={(e) => setMaxHops(Number(e.target.value))}
          className="viz-slider"
        />
        <div className="viz-slider-meta">
          <span>{totalVisibleLinks.toLocaleString()} {totalVisibleLinks === 1 ? "link" : "links"}</span>
          <span className="viz-slider-legend" aria-hidden="true">
            <span className="viz-legend-bar viz-legend-bar--thick" />
            close
            <span className="viz-legend-bar viz-legend-bar--thin" />
            distant
          </span>
        </div>
      </div>

      <div className={"viz-detail-card" + (hoveredPerson ? "" : " is-empty")} aria-live="polite">
        {hoveredPerson && hoveredLeader ? (
          <>
            <Portrait name={hoveredPerson.display_name} photo={hoveredPerson.photo} eager />
            <div className="viz-detail-name">{hoveredPerson.display_name}</div>
            {hoveredPerson.disambiguator && (
              <div className="viz-detail-disambiguator">{hoveredPerson.disambiguator}</div>
            )}
            <div className="viz-detail-office">{hoveredLeader.highestOffice}</div>
            {hoveredLifespan && (
              <div className="viz-detail-years">{hoveredLifespan}</div>
            )}
            <div className="viz-detail-connections">
              {hoveredConnCount === 0
                ? `No links within ${maxHops} ${maxHops === 1 ? "step" : "steps"}`
                : `${hoveredConnCount} ${hoveredConnCount === 1 ? "connection" : "connections"} ≤ ${maxHops} ${maxHops === 1 ? "step" : "steps"}`}
            </div>
            <div className="viz-detail-cta">Click portrait to inspect</div>
          </>
        ) : (
          <>
            <div className="viz-detail-placeholder" aria-hidden="true" />
            <div className="viz-detail-hint">Hover a portrait to see details</div>
            <div className="viz-detail-subhint">Ordered clockwise by first calling</div>
          </>
        )}
      </div>

      <div className="visualizer-page">
        <div
          className="visualizer-frame"
          ref={frameRef}
          role="region"
          aria-label="Relationship visualizer"
        >
          <canvas
            ref={baseCanvasRef}
            className={"viz-canvas viz-canvas--base" + (hoveredId ? " is-dimmed" : "")}
            aria-hidden="true"
          />
          <canvas
            ref={hoverCanvasRef}
            className="viz-canvas viz-canvas--hover"
            aria-hidden="true"
          />
          <div className="viz-portraits-layer">
            {leaders.map((leader) => {
              const p = points.get(leader.personId);
              if (!p) return null;
              const person = graph.people.get(leader.personId);
              if (!person) return null;

              let state: NodeState = "idle";
              if (hoveredId) {
                if (hoveredId === leader.personId) state = "hovered";
                else if (connectedIds?.has(leader.personId)) state = "connected";
                else state = "dimmed";
              }

              return (
                <VizRingNode
                  key={leader.personId}
                  leader={leader}
                  person={person}
                  point={p}
                  state={state}
                  onActivate={handleActivate}
                  onSelect={onSelect}
                />
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
