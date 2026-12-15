// Run manually after replacing the storefront photos: pnpm exec tsx scripts/category-covers.ts
import {mkdir} from "node:fs/promises";
import {basename} from "node:path";
import sharp from "sharp";
import {collections} from "../src/lib/collections";

async function generate() {
  const directory = "public/collections/preview";
  await mkdir(directory, {recursive: true});
  for (const image of Object.values(collections)) {
    if (!image.startsWith("/collections/")) continue;
    const name = basename(image, ".webp");
    const input = sharp("public" + image);
    const {width, height} = await input.metadata();

    // Keep the union of both object-fit:cover crops in category-cards.css.
    // The shoes use a higher focal point; the other cards are centered.
    const w = Math.min(width, Math.round(height * 1.12));
    const h = Math.min(height, Math.round(width / 0.91));
    const left = Math.round((width - w) / 2);
    const top = Math.round((height - h) * (name === "shoes" ? 0.38 : 0.5));
    for (const size of [448, Math.min(768, w)]) {
      await input.clone().extract({left, top, width: w, height: h})
        .resize({width: size, withoutEnlargement: true})
        .avif({quality: 51, effort: 6})
        .toFile(directory + "/" + name + "-" + size + ".avif");
    }
  }
}

generate().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
