import assert from "node:assert/strict";
import {statSync} from "node:fs";
import {test} from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import sharp from "sharp";
import {CategoryCover} from "../src/app/category-cover";
import {collections} from "../src/lib/collections";

function render(image: string, columns = 3) {
  return renderToStaticMarkup(createElement(CategoryCover, {image, columns}));
}

test("локальные обложки: AVIF с реальной шириной, отложенной загрузкой и исходным WebP", async () => {
  const images = Object.values(collections).filter(path => path.startsWith("/collections/"));
  for (const image of images) {
    const html = render(image);
    assert.match(html, /<source type="image\/avif"/);
    assert.ok(html.includes('src="' + image + '"'));
    assert.ok(html.includes('loading="lazy"'));
    const variants = [...html.matchAll(/(\/collections\/preview\/[\w-]+\.avif) (\d+)w/g)];
    assert.equal(variants.length, 2);
    for (const [, path, width] of variants) {
      const metadata = await sharp("public" + path).metadata();
      assert.equal(metadata.format, "heif");
      assert.equal(metadata.width, Number(width));
      assert.ok(statSync("public" + path).size < statSync("public" + image).size);
    }
  }
});

test("конструктор: не больше двух колонок на телефоне, большие одиночные фото остаются в исходном разрешении", () => {
  const image = collections["Обувь"];
  for (const columns of [1, 2, 3, 4]) {
    const html = render(image, columns);
    assert.ok(html.includes("(max-width: 800px) " + (columns === 1 ? 91 : 45.5) + "vw"));
    assert.ok(html.includes(1560 / columns + "px"));
    assert.equal(html.includes("media="), columns === 1);
  }
});

test("конструктор: загрузки и другие изображения не подменяются", () => {
  for (const image of ["/uploads/shoes.webp", "/collections/custom.webp", "/catalog/chopping-board.webp", "https://example.org/collections/shoes.webp"]) {
    const html = render(image);
    assert.doesNotMatch(html, /<source|srcSet|preview\//);
    assert.ok(html.includes('src="' + image + '"'));
  }
});
