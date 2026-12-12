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
