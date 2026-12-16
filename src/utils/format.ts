const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS_LONG[m - 1]} ${d}, ${y}`;
}

export function shortDate(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return `${MONTHS_SHORT[m - 1]} ${y}`;
}

export function formatFlexDate(s: string | null | undefined): string | null {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return formatDate(s);
  return s;
}

export function lifespanLabel(
  birthDate: string | null | undefined,
  deathDate: string | null | undefined
): string | null {
  const birthYear = birthDate?.slice(0, 4);
  const deathYear = deathDate?.slice(0, 4);
  if (!birthYear || !/^\d{4}$/.test(birthYear)) return null;
  if (deathYear && /^\d{4}$/.test(deathYear)) return `${birthYear}–${deathYear}`;
  return `b. ${birthYear}`;
}

function hueFor(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = ((h * 31 + name.charCodeAt(i)) >>> 0);
  }
  return h % 360;
}

export function paletteFor(name: string): Record<string, string> {
  const hue = hueFor(name);
  return {
    "--c1": `oklch(0.88 0.035 ${hue})`,
    "--c2": `oklch(0.70 0.05 ${(hue + 30) % 360})`,
  };
}

export function initialsOf(name: string): string {
  const parts = name.replace(/\(.*?\)/g, "").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[parts.length - 1]?.[0] || "")).toUpperCase();
}

export function resolvePhotoSrc(src: string): string {
  return src.startsWith("/") ? import.meta.env.BASE_URL + src.slice(1) : src;
}

/**
 * Resolve the lightweight 80px-wide WebP ring thumbnail for a photo under /photos/.
 * Returns null if the src is not a local /photos/ asset.
 */
export function resolvePhotoThumbSrc(src: string): string | null {
  const match = src.match(/^\/?photos\/([^/]+)\.[a-z0-9]+$/i);
  if (!match) return null;
  return `${import.meta.env.BASE_URL}photos/thumbs/${match[1]}.webp`;
}
