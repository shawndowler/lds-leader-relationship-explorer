import { useEffect, useMemo, useState } from "react";
import type { EventNote } from "../data/eventNotes";
import { formatDate, shortDate } from "../utils/format";

interface TimelinePickerProps {
  dates: string[];
  currentDate: string;
  getNoteFor: (date: string) => EventNote;
  onSelect: (date: string) => void;
  keyboardEnabled?: boolean;
}

export function TimelinePicker({
  dates,
  currentDate,
  getNoteFor,
  onSelect,
  keyboardEnabled = true,
}: TimelinePickerProps) {
  const [open, setOpen] = useState(false);

  const index = dates.indexOf(currentDate);
  const note = getNoteFor(currentDate);
  const atStart = index <= 0;
  const atEnd = index >= dates.length - 1;

  // Step through history with Left/Right arrows, and close expanded timeline with Escape.
  useEffect(() => {
    if (!keyboardEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "Escape" && open) {
        setOpen(false);
      } else if (e.key === "ArrowLeft" && !atStart) {
        e.preventDefault();
        onSelect(dates[index - 1]);
      } else if (e.key === "ArrowRight" && !atEnd) {
        e.preventDefault();
        onSelect(dates[index + 1]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [keyboardEnabled, open, atStart, atEnd, dates, index, onSelect]);

  const timelineItems = useMemo(() => {
    if (!open || dates.length === 0) return [];
    const first = new Date(dates[0]).getTime();
    const last = new Date(dates[dates.length - 1]).getTime();
    const span = Math.max(1, last - first);
    return dates.map((date) => {
      const pct = ((new Date(date).getTime() - first) / span) * 100;
      const evNote = getNoteFor(date);
      const align = pct < 12 ? "left" : pct > 88 ? "right" : "center";
      return { date, pct, evNote, align };
    });
  }, [open, dates, getNoteFor]);

  return (
    <div>
      <div className="picker">
        <button
          className="nav"
          aria-label="Previous event"
          aria-hidden={atStart ? "true" : undefined}
          tabIndex={atStart ? -1 : undefined}
          onClick={() => !atStart && onSelect(dates[index - 1])}
          type="button"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        <button
          className={`date-button ${open ? "open" : ""}`}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          type="button"
        >
          <span>{formatDate(currentDate)}</span>
          {note.hypothetical && <span className="sub">scheduled</span>}
          <span className="caret">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </span>
        </button>

        <button
          className="nav"
          aria-label="Next event"
          aria-hidden={atEnd ? "true" : undefined}
          tabIndex={atEnd ? -1 : undefined}
          onClick={() => !atEnd && onSelect(dates[index + 1])}
          type="button"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
      </div>

      {open && (
        <div className="timeline" role="region" aria-label="Timeline of changes">
          <div className="tl-meta">
            <span className="lbl">Changes to the First Presidency &amp; Quorum of the Twelve</span>
            <span className="count">{dates.length} events · {dates[0].split("-")[0]}–{dates[dates.length - 1].split("-")[0]}</span>
          </div>

          <div className="tl-rule">
            {timelineItems.flatMap(({ date, pct, evNote, align }) => [
              <button
                key={`dot-${date}`}
                className={`tl-dot ${date === currentDate ? "current" : ""} ${evNote.hypothetical ? "hypothetical" : ""}`}
                style={{ left: `${pct}%` }}
                onClick={() => { onSelect(date); setOpen(false); }}
                aria-label={`${formatDate(date)}: ${evNote.title}`}
                type="button"
              />,
              <div
                key={`tip-${date}`}
                className={`tl-tooltip tl-tooltip--${align}`}
                style={{ left: `${pct}%` }}
              >
                <span className="d">{formatDate(date)}</span>
                {evNote.title}
              </div>,
            ])}
          </div>

          <div className="tl-axis">
            <span>{shortDate(dates[0])}</span>
            <span>{shortDate(dates[dates.length - 1])}</span>
          </div>
        </div>
      )}

      <div className={`event-note ${note.hypothetical ? "hypothetical" : ""}`}>
        <span className="ev-title">{note.title}</span>
        {note.note}
      </div>
    </div>
  );
}
