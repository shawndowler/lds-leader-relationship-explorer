import { useState, useEffect, useMemo, useCallback } from "react";
import { useGraph } from "./hooks/useGraph";
import { getChangeDates, getSnapshot } from "./graph/timeline";
import { describeEvent } from "./utils/describeEvent";
import type { EventNote } from "./data/eventNotes";
import { TimelinePicker } from "./components/TimelinePicker";
import { MainView } from "./components/MainView";
import { Detail } from "./components/Detail";
import { RelationshipVisualizer } from "./components/RelationshipVisualizer";
import { Credits } from "./components/Credits";

type ParsedHash =
  | { view: "leaders"; date?: string; personId?: string }
  | { view: "visualizer"; personId?: string }
  | { view: "credits"; anchor?: string };

function parseHash(hash: string): ParsedHash {
  const path = hash.replace(/^#/, "");
  const credits = path.match(/^\/credits(?:#(.+))?$/);
  if (credits) return { view: "credits", anchor: credits[1] };
  const viz = path.match(/^\/visualizer(?:\/person\/([^/]+))?$/);
  if (viz) return { view: "visualizer", personId: viz[1] };
  const leaders = path.match(/^\/fp\/([^/]+)(?:\/person\/([^/]+))?$/);
  if (leaders) return { view: "leaders", date: leaders[1], personId: leaders[2] };
  return { view: "leaders" };
}

function useHashParams() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return useMemo(() => parseHash(hash), [hash]);
}

function navigate(path: string) {
  window.location.hash = path;
}

export default function App() {
  const parsed = useHashParams();
  const { graph, loading, error } = useGraph();

  const dates = useMemo(() => (graph ? getChangeDates(graph) : []), [graph]);

  useEffect(() => {
    if (parsed.view !== "leaders") return;
    if (dates.length > 0 && !parsed.date) {
      navigate("/fp/" + dates[dates.length - 1]);
    }
  }, [dates, parsed]);

  const latestDate = dates.length ? dates[dates.length - 1] : null;
  const resolvedDate =
    parsed.view === "leaders" ? parsed.date ?? latestDate : latestDate;

  const snapshot = useMemo(
    () => (graph && resolvedDate ? getSnapshot(graph, resolvedDate) : null),
    [graph, resolvedDate]
  );

  const getNoteFor = useCallback(
    (d: string): EventNote =>
      graph && dates.length ? describeEvent(graph, d, dates) : { title: "", note: "" },
    [graph, dates]
  );

  const handleVisualizerSelect = useCallback(
    (id: string) => navigate("/visualizer/person/" + id),
    []
  );
  const handleTimelineSelect = useCallback(
    (d: string) => navigate("/fp/" + d),
    []
  );

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", fontFamily: "var(--mono)", fontSize: 13, letterSpacing: "0.18em", textTransform: "uppercase", color: "var(--muted)" }}>
        Loading…
      </div>
    );
  }

  if (error || !graph || !snapshot || !resolvedDate) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", fontFamily: "var(--mono)", fontSize: 13, color: "var(--accent)" }}>
        {error ?? "Failed to load data."}
      </div>
    );
  }

  const isVisualizer = parsed.view === "visualizer";
  const isCredits = parsed.view === "credits";
  const activePersonId =
    parsed.view === "leaders" || parsed.view === "visualizer" ? parsed.personId : undefined;

  return (
    <>
      <div className="topbar">
        <div className="brand">
          <div className="eyebrow">The Church of Jesus Christ of Latter-day Saints</div>
          <h1>
            {isVisualizer ? (
              <>Relationship <em>Visualizer</em></>
            ) : isCredits ? (
              <>Photo <em>Credits</em></>
            ) : (
              <>First Presidency <em>&amp;</em> Quorum of the Twelve Apostles</>
            )}
          </h1>
        </div>
        {isVisualizer || isCredits ? (
          <div className="viz-topbar-slot">
            <button
              type="button"
              className="viz-close"
              aria-label={isVisualizer ? "Close visualizer" : "Close credits"}
              onClick={() => navigate("/fp/" + resolvedDate)}
            >
              ×
            </button>
          </div>
        ) : (
          <div className="leaders-topbar-slot">
            <TimelinePicker
              dates={dates}
              currentDate={resolvedDate}
              getNoteFor={getNoteFor}
              onSelect={handleTimelineSelect}
              keyboardEnabled={!activePersonId}
            />
          </div>
        )}
      </div>

      {isVisualizer ? (
        <RelationshipVisualizer
          graph={graph}
          onSelect={handleVisualizerSelect}
        />
      ) : isCredits ? (
        <Credits graph={graph} anchor={parsed.view === "credits" ? parsed.anchor : undefined} />
      ) : (
        <MainView
          snapshot={snapshot}
          graph={graph}
          onSelect={(id) => navigate("/fp/" + resolvedDate + "/person/" + id)}
        />
      )}

      {!isCredits && activePersonId && (
        <Detail
          personId={activePersonId}
          graph={graph}
          snapshot={snapshot}
          onClose={() =>
            navigate(isVisualizer ? "/visualizer" : "/fp/" + resolvedDate)
          }
          onSwitch={(id) =>
            navigate(
              isVisualizer
                ? "/visualizer/person/" + id
                : "/fp/" + resolvedDate + "/person/" + id
            )
          }
          onNavigateToDate={handleTimelineSelect}
        />
      )}

      {/* Pill outside .topbar (backdrop-filter traps position:fixed descendants).
          On desktop it floats fixed top-right; on mobile it sits in document
          flow at the very bottom of the page so it doesn't cover content. */}
      {!isVisualizer && !isCredits && (
        <button
          type="button"
          className="viz-pill"
          onClick={() => navigate("/visualizer")}
        >
          <span className="viz-pill__icon" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="12" height="12">
              <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <circle cx="8" cy="2.5" r="1.3" fill="currentColor" />
              <circle cx="13" cy="8" r="1.3" fill="currentColor" />
              <circle cx="8" cy="13.5" r="1.3" fill="currentColor" />
              <circle cx="3" cy="8" r="1.3" fill="currentColor" />
            </svg>
          </span>
          Relationship Visualizer
        </button>
      )}

      {!isCredits && (
        <a className="credits-link" href="#/credits">Photo credits</a>
      )}
    </>
  );
}
