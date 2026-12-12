const marketHosts = {
  taobao: ["taobao.com"],
  tmall: ["tmall.com"],
  "1688": ["1688.com"],
  pinduoduo: ["yangkeduo.com", "pinduoduo.com"],
  jd: ["jd.com", "jd.hk", "3.cn"],
} as const;

export type Marketplace = keyof typeof marketHosts;

export function marketplace(hostname: string): Marketplace | undefined {
  return (Object.keys(marketHosts) as Marketplace[]).find((market) =>
    marketHosts[market].some((domain) => hostname === domain || hostname.endsWith(`.${domain}`)),
  );
}

export function validateMarketUrl(value: string): string {
  const message = "Вставьте HTTPS-ссылку на товар с Taobao, Tmall, 1688, Pinduoduo или JD.";
  if (value.length > 2048) throw new Error(message);
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(message);
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || !marketplace(url.hostname)) {
    throw new Error(message);
  }
  url.hash = "";
  return url.href;
}

const publicListings: Record<string, {market: Marketplace; path: RegExp; query?: string}> = {
  "item.taobao.com": {market: "taobao", path: /^\/item\.htm$/, query: "id"},
  "detail.tmall.com": {market: "tmall", path: /^\/item\.htm$/, query: "id"},
  "detail.1688.com": {market: "1688", path: /^\/offer\/(\d{1,20})\.html$/},
  "item.jd.com": {market: "jd", path: /^\/(\d{1,20})\.html$/},
  "item.jd.hk": {market: "jd", path: /^\/(\d{1,20})\.html$/},
  "mobile.yangkeduo.com": {market: "pinduoduo", path: /^\/goods\.html$/, query: "goods_id"},
};

export function publicListing(value: string): {url: URL; market: Marketplace; id: string} | undefined {
  const url = new URL(validateMarketUrl(value));
  const listing = publicListings[url.hostname];
  if (!listing) return;
  const match = listing.path.exec(url.pathname);
  if (!match) return;
  const ids = listing.query ? url.searchParams.getAll(listing.query) : [match[1]];
  const [id] = ids;
  if (ids.length !== 1 || !id || !/^\d{1,20}$/.test(id)) return;

  url.search = "";
  if (listing.query) url.searchParams.set(listing.query, id);
  return {url, market: listing.market, id};
}

export function extractMarketUrl(text: string): string | undefined {
  let result: string | undefined;
  for (const [candidate] of text.matchAll(/https:\/\/[^\s<>"«»“”【】（），。！？、；]+/gi)) {
    try {
      const url = validateMarketUrl(candidate.replace(/[.,!;:')\]}]+$/, ""));
      if (result && result !== url) return;
      result = url;
    } catch {
      // Shared text can include unrelated links.
      continue;
    }
  }
  return result;
}
