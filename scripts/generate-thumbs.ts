/**
 * Generate lightweight 80px-wide WebP thumbnails for every portrait in
 * public/photos/ and save them to public/photos/thumbs/<basename>.webp.
 *
 * Used by the Relationship Visualizer ring so 115 tiny (~26x34) portraits
 * don't download ~8 MB of full-resolution images or decode ~150 MB of textures.
 *
 * Usage:
 *   node --experimental-strip-types scripts/generate-thumbs.ts
 */

import { readdirSync, mkdirSync, statSync, unlinkSync } from "fs";
import { join, dirname, parse } from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const photosDir = join(__dirname, "..", "public", "photos");
const thumbsDir = join(photosDir, "thumbs");

mkdirSync(thumbsDir, { recursive: true });

const files = readdirSync(photosDir).filter((f) =>
  /\.(jpg|jpeg|png|gif|webp)$/i.test(f)
);

let totalIn = 0;
let totalOut = 0;
let count = 0;

for (const file of files) {
  const srcPath = join(photosDir, file);
  const { name, ext } = parse(file);
  const outPath = join(thumbsDir, `${name}.webp`);

  totalIn += statSync(srcPath).size;

  // cwebp doesn't read GIF directly; convert GIF via sips to a temporary PNG first.
  if (ext.toLowerCase() === ".gif") {
    const tmpPng = join(thumbsDir, `${name}.tmp.png`);
    execFileSync("sips", ["-s", "format", "png", srcPath, "--out", tmpPng], {
      stdio: "ignore",
    });
    execFileSync("cwebp", ["-quiet", "-q", "78", "-resize", "80", "0", tmpPng, "-o", outPath]);
    unlinkSync(tmpPng);
  } else {
    execFileSync("cwebp", ["-quiet", "-q", "78", "-resize", "80", "0", srcPath, "-o", outPath]);
  }

  totalOut += statSync(outPath).size;
  count++;
}

console.log(
  `Generated ${count} thumbnails: ${(totalIn / 1024 / 1024).toFixed(2)} MB → ${(totalOut / 1024).toFixed(1)} KB (${(totalIn / totalOut).toFixed(1)}× smaller)`
);
