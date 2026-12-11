import {createHash,pbkdf2Sync,randomBytes,scryptSync,timingSafeEqual} from "node:crypto";
import {one, now, store} from "./db";
import {Problem, type Input} from "./validate";

const buyerCookie = "yupin_buyer";
const cartCookie = "yupin_checkout";
export const digest = (value:string) => createHash("sha256").update(value).digest("hex");
export const secret = () => randomBytes(32).toString("base64url");
export function cookie(request:Request, name:string) {
  return request.headers.get("cookie")?.split(/;\s*/).find(value => value.startsWith(name+"="))?.slice(name.length+1) ?? "";
}
function cookieHeader(name:string,value:string,age:number,request:Request) {
  const secure = new URL(request.url).protocol === "https:" || process.env.VERCEL === "1";
  return `${name}=${value}; Max-Age=${age}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}
export function ensureOrigin(request:Request) {
  const origin = request.headers.get("origin");
  const target = new URL(request.url);
  const host = request.headers.get("host");
  const protocol = process.env.VERCEL === "1" ? "https:" : target.protocol;
  const hostOrigin = host && `${protocol}//${host}`;
  if (request.headers.get("sec-fetch-site") === "cross-site" || !origin ||
    (origin !== target.origin && origin !== hostOrigin)) {
    throw new Problem("Обновите страницу и повторите действие.",403);
  }
}
export async function buyer(request:Request, required=true) {
  const value = cookie(request,buyerCookie);
  const {db} = await store();
  const row = value && await one<{digest:string}>(db,"SELECT digest FROM buyer_sessions WHERE digest=? AND expires>?",digest(value),now());
  if (!row && required) throw new Problem("Войдите в кабинет байера.",401);
  return row ? "buyer" : null;
}
export function checkoutCookie(request:Request) {
  const value = cookie(request,cartCookie);
  if (/^[\w-]{43}$/.test(value)) return {fingerprint:digest(value), header:null};
  const key = secret();
  return {fingerprint:digest(key), header:cookieHeader(cartCookie,key,604800,request)};
}
export function passwordHash(password:string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(password,salt,64).toString("hex")}`;
}
function equal(a:Buffer,b:Buffer) {return a.length===b.length && timingSafeEqual(a,b);}
function matches(password:string, stored:string) {
  const [scheme,saltOrIterations,value,hash] = stored.split("$");
  if (scheme==="scrypt" && value) return equal(scryptSync(password,saltOrIterations,64),Buffer.from(value,"hex"));
  if (scheme==="pbkdf2_sha256" && hash && Number(saltOrIterations) <= 3_000_000) {
    return equal(pbkdf2Sync(password,value,Number(saltOrIterations),32,"sha256"),Buffer.from(hash,"base64"));
  }
  return false;
}
const attempts = new Map<string,{count:number; until:number}>();
export async function login(request:Request,data:Input) {
  const key = process.env.VERCEL ? (request.headers.get("x-vercel-forwarded-for") ?? "buyer") : "local";
  const timestamp = Date.now();
  for (const [key, entry] of attempts) if (entry.until < timestamp) attempts.delete(key);
  const entry = attempts.get(key) ?? {count:0,until:timestamp+60_000};
  if (entry.count >= 8) throw new Problem("Слишком много попыток. Подождите минуту.",429);
  attempts.set(key,{count:entry.count+1,until:entry.until});
  const {db,transaction} = await store();
  const username = process.env.BUYER_USERNAME || "buyer";
  const stored = await one<{value:string}>(db,"SELECT value FROM settings WHERE key=?","buyer_password");
  const password = typeof data.password==="string" && data.password.length<=256 ? data.password : "";
  const configured = process.env.BUYER_PASSWORD;
  const valid = configured ? equal(Buffer.from(digest(password)),Buffer.from(digest(configured))) : !!stored && matches(password,stored.value);
  if (!valid || data.username!==username) throw new Problem("Неверный логин или пароль.",401);
  attempts.delete(key);
  const token = secret();
  await transaction(async tx => {
    await tx.run("DELETE FROM buyer_sessions WHERE expires<=? OR digest=?",now(),digest(cookie(request,buyerCookie)));
    await tx.run("INSERT INTO buyer_sessions(digest,expires) VALUES(?,?)",digest(token),new Date(timestamp+43200000).toISOString());
  });
  return cookieHeader(buyerCookie,token,43200,request);
}
export async function logout(request:Request) {
  const {transaction} = await store();
  await transaction(tx => tx.run("DELETE FROM buyer_sessions WHERE digest=?",digest(cookie(request,buyerCookie))));
  return cookieHeader(buyerCookie,"",0,request);
}
