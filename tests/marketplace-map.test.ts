import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {test} from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {initialHome, publicHome} from "../src/lib/home";

// Exercise the actual landing page, before hydration and without network access.
require.extensions[".css"] = () => {};
const {Landing} = require("../src/app/shop-public") as typeof import("../src/app/shop-public");

function landing(home = initialHome) {
  return renderToStaticMarkup(createElement(Landing, {home: publicHome(home)}));
}

test("карта без JavaScript: города, локальные логотипы и прямые ссылки на сайты", () => {
  const html = landing();
  const expected = [
    ["Пекин", "JD.com", "jd", "www.jd.com"],
    ["Шанхай", "Pinduoduo", "pinduoduo", "mobile.yangkeduo.com"],
    ["Шанхай", "Dewu", "dewu", "www.dewu.com"],
    ["Ханчжоу", "Taobao", "taobao", "www.taobao.com"],
    ["Ханчжоу", "1688", "1688", "www.1688.com"],
    ["Гуанчжоу", "Vipshop", "vipshop", "www.vip.com"],
  ];
  const cities = html.match(/<li\b[^>]*class="marketplace-label [^>]*>[\s\S]*?<\/li>/g) ?? [];
  assert.equal(cities.length, 4);
  assert.equal(html.match(/class="marketplace-link"/g)?.length, expected.length);
  for (const [city, brand, logo, host] of expected) {
    const group = cities.find(block => block.includes(">" + city + "</button>"));
    assert.ok(group, city);
    const link = group.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)?.find(item => item.includes('href="https://' + host + '/"'));
    assert.ok(link, brand);
    assert.ok(link.includes('target="_blank"') && link.includes('rel="noopener noreferrer"'));
    assert.ok(link.includes(">" + brand + "</span>"));
    const path = "/marketplaces/" + logo + ".webp";
    assert.ok(link.includes('src="' + path + '"') && existsSync("public" + path));
  }
});

test("фото из конструктора заменяет карту, не скрывая ссылку на каталог", () => {
  const image = "/hero/living-room.webp";
  const html = landing({...initialHome, slides: [{image, alt: "Гостиная", position: 35}]});
  assert.ok(html.includes('src="' + image + '"'));
  assert.ok(html.includes('href="#catalog"'));
  assert.doesNotMatch(html, /marketplace-map|marketplace-link/);
});
