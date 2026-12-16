import { useState, useEffect } from "react";
import type { Biography } from "../graph/types";

const cache = new Map<string, Biography | null>();
const inflight = new Map<string, Promise<Biography | null>>();

function fetchBio(personId: string): Promise<Biography | null> {
  if (inflight.has(personId)) return inflight.get(personId)!;
  const p = fetch(import.meta.env.BASE_URL + `data/bios/${personId}.json`)
    .then((r) => {
      if (!r.ok) return null;
      return r.json() as Promise<Biography>;
    })
    .catch(() => null)
    .then((bio) => {
      cache.set(personId, bio);
      inflight.delete(personId);
      return bio;
    });
  inflight.set(personId, p);
  return p;
}

export function useBiography(personId: string | null): Biography | null {
  const [loaded, setLoaded] = useState<{ id: string; bio: Biography | null } | null>(null);

  useEffect(() => {
    if (!personId || cache.has(personId)) return;
    let cancelled = false;
    fetchBio(personId).then((bio) => {
      if (!cancelled) setLoaded({ id: personId, bio });
    });
    return () => {
      cancelled = true;
    };
  }, [personId]);

  if (!personId) return null;
  if (cache.has(personId)) return cache.get(personId)!;
  if (loaded && loaded.id === personId) return loaded.bio;
  return null;
}
