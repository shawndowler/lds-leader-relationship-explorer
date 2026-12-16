import type { Person, Relationship, LeadershipPosition, Temple } from "./types.ts";

function assertArray<T>(value: unknown, name: string): T[] {
  if (!Array.isArray(value)) {
    throw new Error(`Expected ${name} to be an array`);
  }
  return value as T[];
}

export async function loadRawData(): Promise<{
  people: Person[];
  relationships: Relationship[];
  positions: LeadershipPosition[];
  temples: Temple[];
}> {
  const base = import.meta.env.BASE_URL;
  const [peopleRes, relsRes, positionsRes, templesRes] = await Promise.all([
    fetch(base + "data/people.json"),
    fetch(base + "data/relationships.json"),
    fetch(base + "data/leadership_positions.json"),
    fetch(base + "data/temples.json"),
  ]);

  if (!peopleRes.ok) throw new Error(`Failed to load people.json (${peopleRes.status})`);
  if (!relsRes.ok) throw new Error(`Failed to load relationships.json (${relsRes.status})`);
  if (!positionsRes.ok) throw new Error(`Failed to load leadership_positions.json (${positionsRes.status})`);

  const [rawPeople, rawRels, rawPositions, rawTemples] = await Promise.all([
    peopleRes.json(),
    relsRes.json(),
    positionsRes.json(),
    // temples.json may not yet exist in older deployments — degrade to empty array.
    templesRes.ok ? templesRes.json() : Promise.resolve([]),
  ]);

  return {
    people: assertArray<Person>(rawPeople, "people.json"),
    relationships: assertArray<Relationship>(rawRels, "relationships.json"),
    positions: assertArray<LeadershipPosition>(rawPositions, "leadership_positions.json"),
    temples: assertArray<Temple>(rawTemples, "temples.json"),
  };
}
