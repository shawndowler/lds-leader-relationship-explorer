import type { PhotoCredit } from "../graph/types.ts";
import { initialsOf, paletteFor, resolvePhotoSrc } from "../utils/format";

interface PortraitProps {
  name?: string;
  photo?: PhotoCredit | null;
  vacancy?: boolean;
  eager?: boolean;
}

export function Portrait({ name, photo, vacancy, eager = false }: PortraitProps) {
  if (vacancy) {
    return (
      <div className="portrait" aria-hidden="true">
        <span className="vlabel">Vacant</span>
      </div>
    );
  }
  if (photo) {
    const src = resolvePhotoSrc(photo.src);
    return (
      <div className="portrait portrait--photo" aria-hidden="true">
        <img
          src={src}
          alt={name ?? ""}
          className="portrait-img"
          loading={eager ? "eager" : "lazy"}
          decoding="async"
        />
      </div>
    );
  }
  return (
    <div
      className="portrait"
      style={paletteFor(name!)}
      aria-hidden="true"
    >
      <span className="glyph">{initialsOf(name!)}</span>
    </div>
  );
}
