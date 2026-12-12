import {lookup} from "node:dns/promises";
import {request} from "node:https";
import ipaddr from "ipaddr.js";

export type ReadMarket = (url: URL, options?: {headers?: Record<string, string>; body?: string}) => Promise<string>;

export const readMarket: ReadMarket = async (url, options) => {
  if (url.protocol !== "https:" || url.username || url.password || url.port) throw new Error();
  const signal = AbortSignal.timeout(options?.body ? 12_000 : 5_000);
  const addresses = await new Promise<Awaited<ReturnType<typeof lookup>>[]>(
    (resolve, reject) => {
      const abort = () => reject(new Error());
      signal.addEventListener("abort", abort, {once: true});
      lookup(url.hostname, {all: true}).then(resolve, reject)
        .finally(() => signal.removeEventListener("abort", abort));
    },
  );
  if (!addresses.length || addresses.some(({address}) => ipaddr.process(address).range() !== "unicast")) {
    throw new Error();
  }
  const chosen = addresses[0];
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: options?.body ? "POST" : "GET",
      headers: options?.headers,
      signal,
      agent: false,
      family: chosen.family,
      lookup: (_host, _options, callback) => callback(null, chosen.address, chosen.family),
    }, (response) => {
      response.on("error", reject);
      if (response.statusCode !== 200) {
        response.destroy();
        reject(new Error());
        return;
      }
      let size = 0;
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 1_500_000) {
          response.destroy();
          reject(new Error());
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    req.on("error", reject);
    req.end(options?.body);
  });
};
