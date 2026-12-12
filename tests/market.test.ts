import assert from "node:assert/strict";
import {test} from "node:test";
import {inspectMarket} from "../src/lib/market";
import {extractMarketUrl, validateMarketUrl} from "../src/lib/market-url";

const listings = [
  ["https://item.taobao.com/item.htm?id=123", "taobao"],
  ["https://detail.tmall.com/item.htm?id=123", "taobao"],
  ["https://detail.1688.com/offer/123.html", "1688"],
  ["https://mobile.yangkeduo.com/goods.html?goods_id=123", "pinduoduo"],
  ["https://item.jd.com/123.html", "jd"],
];

test("uses the dedicated OneBound interface on all five marketplaces", async () => {
  for (const [link, endpoint] of listings) {
    const result = await inspectMarket(link, undefined, {
      env: {ONEBOUND_API_KEY: "fixture-key", ONEBOUND_API_SECRET: "fixture-secret"},
      reserveOneBound: async () => true,
      async read(url: URL) {
        assert.equal(url.host, "api-gw.onebound.cn");
        assert.equal(url.pathname, `/${endpoint}/item_get/`);
        assert.equal(url.searchParams.get("num_iid"), "123");
        return JSON.stringify({error_code: "0000", item: {num_iid: "123", title: "台灯", price: "42.50"}});
      },
    });
    assert.equal(result.title, "台灯", endpoint);
    assert.equal(result.price, "42.50 CNY", endpoint);
  }
});

test("never calls OneBound when the shared budget refuses the reservation", async () => {
  const hosts: string[] = [];
  await inspectMarket(listings[0][0], undefined, {
    env: {ONEBOUND_API_KEY: "fixture-key", ONEBOUND_API_SECRET: "fixture-secret"},
    reserveOneBound: async () => false,
    async read(url: URL) {
      hosts.push(url.hostname);
      return "";
    },
  });
  assert.deepEqual(hosts, ["item.taobao.com"]);
});

test("sends product text and the screenshot to the configured free vision model", async () => {
  const screenshot = "data:image/webp;base64,AA==";
  const result = await inspectMarket(listings[0][0], screenshot, {
    env: {OPENROUTER_API_KEY: "fixture-key"},
    async read(url: URL, options?: {body?: string}) {
      if (url.host === "item.taobao.com") return '<meta property="og:title" content="台灯"><meta property="og:type" content="product">';
      assert.equal(url.href, "https://openrouter.ai/api/v1/chat/completions");
      const request = JSON.parse(options?.body ?? "");
      assert.equal(request.model, "meta/muse-ember-1.1:free");
      assert.match(request.messages[1].content[0].text, /台灯/);
      assert.equal(request.messages[1].content[1].image_url.url, screenshot);
      return JSON.stringify({choices: [{message: {content: JSON.stringify({title: "Настольная лампа", price: "99.50 CNY", attributes: ["Белая"]})}}]});
    },
  });
  assert.equal(result.title, "Настольная лампа");
  assert.equal(result.price, undefined);
  assert.deepEqual(result.attributes, ["Белая"]);
});

test("falls back to manual entry if the page is unavailable and no keys are configured", async () => {
  const result = await inspectMarket(listings[0][0], undefined, {
    env: {},
    read: async () => {throw new Error("Access denied");},
  });
  assert.match(String(result.warning), /вручную/);
  assert.equal(result.title, undefined);
});

test("rejects unsupported or credential-bearing URLs", () => {
  for (const url of ["https://taobao.com.example.org", "https://user@taobao.com", "http://taobao.com", "https://taobao.com:81"]) {
    assert.throws(() => validateMarketUrl(url));
  }
});

test("keeps public structured data when the API and translation are unavailable", async () => {
  const result = await inspectMarket(listings[2][0] + "?account_token=private", undefined, {
    env: {},
    async read(url) {
      assert.equal(url.search, "");
      return `<script type="application/ld+json">
        {"@type":"Product","name":"台灯","offers":{"price":"32","priceCurrency":"CNY"},
        "image":"https://img.alicdn.com/lamp.jpg"}
      </script>`;
    },
  });
  assert.equal(result.title, "台灯");
  assert.equal(result.price, "32 CNY");
  assert.equal(result.image, "https://img.alicdn.com/lamp.jpg");
  assert.match(String(result.warning), /перевод недоступен/i);
});

test("the multipart route rejects an invalid screenshot before accessing the marketplace", async () => {
  const {POST} = await import("../src/app/api/market/route");
  const body = new FormData();
  body.set("url", listings[0][0]);
  body.set("screenshot", new File(["fake"], "screenshot.png", {type: "image/png"}));
  const request = new Request("http://localhost/api/market", {
    method: "POST",
    headers: {Origin: "http://localhost"},
    body,
  });
  const response = await POST(request);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Не удалось прочитать скриншот/);
});

test("keeps unrecognized marketplace links valid for manual requests without fetching them", async () => {
  const unexpectedLinks = [
    "https://item.taobao.com/",
    "https://item.taobao.com/login.htm?id=123",
    "https://login.taobao.com/item.htm?id=123",
    "https://detail.tmall.com/item.htm?id=not-a-listing",
    "https://detail.1688.com/123.html",
    "https://item.jd.com/product/123.html",
    "https://mobile.yangkeduo.com/order.html?goods_id=123",
    "https://detail.tmall.com/item.htm?id=123&id=456",
    "https://3.cn/short-link",
  ];
  const calls: string[] = [];
  let reservations = 0;
  for (const url of unexpectedLinks) {
    assert.equal(validateMarketUrl(url), url);
    const result = await inspectMarket(url, undefined, {
      env: {ONEBOUND_API_KEY: "fixture-key", ONEBOUND_API_SECRET: "fixture-secret"},
      reserveOneBound: async () => {reservations++; return true;},
      read: async (destination) => {calls.push(destination.origin + destination.pathname); return "";},
    });
    assert.match(result.warning ?? "", /вручную/);
  }
  assert.deepEqual(calls, []);
  assert.equal(reservations, 0);
});

test("reads product properties inside nested JSON-LD graphs without a provider", async () => {
  const product = {"@type": "Product", additionalProperty: [
    {name: "Материал", value: "Сталь"}, {name: "Вес", value: 250, unitText: "г"}, {value: "без имени"},
  ]};
  const graph = [{"@graph": [{"@type":"Store"}, {"@graph":[product]}]}];
  const result = await inspectMarket(listings[0][0], undefined, {
    env: {}, read: async () => `<script type="application/ld+json">${JSON.stringify(graph)}</script>`,
  });
  assert.deepEqual(result.attributes, ["Материал: Сталь", "Вес: 250 г"]);
});

test("extracts a single supported link from shared text", () => {
  for (const [link] of listings) {
    assert.equal(extractMarketUrl(`【分享】https://example.org/ «${link}»。复制打开`), link);
  }
  assert.equal(extractMarketUrl("https://jd.com.fake.org/"), undefined);
  assert.equal(extractMarketUrl(listings[0][0]+" "+listings[1][0]), undefined);
});
