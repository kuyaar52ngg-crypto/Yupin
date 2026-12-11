import {createHash,pbkdf2,randomBytes,scrypt,scryptSync,timingSafeEqual} from "node:crypto";
import {promisify} from "node:util";
import {one, now, store, type DB} from "./db";
import {Problem, type Input} from "./validate";

const buyerCookie = "yupin_buyer";
const customerCookie = "yupin_customer";
const cartCookie = "yupin_checkout";
const sessionAge = 43_200;
const scryptKey = promisify(scrypt);
const pbkdf2Key = promisify(pbkdf2);
export const digest = (value:string) => createHash("sha256").update(value).digest("hex");
export const secret = () => randomBytes(32).toString("base64url");
interface Customer {id:number;username:string;password:string}
export type Session = {role:"buyer"} | {role:"customer";id:number;username:string};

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
export async function session(request:Request):Promise<Session|null> {
  const buyerToken=cookie(request,buyerCookie), customerToken=cookie(request,customerCookie);
  if (!buyerToken&&!customerToken) return null;
  const {db}=await store(), timestamp=now();
  if (buyerToken&&await one(db,"SELECT digest FROM buyer_sessions WHERE digest=? AND expires>?",digest(buyerToken),timestamp)) {
    return {role:"buyer"};
  }
  if (!customerToken) return null;
  const customer=await one<{id:number;username:string}>(db,
    "SELECT customers.id,customers.username FROM customer_sessions JOIN customers ON customers.id=customer_sessions.customer_id WHERE customer_sessions.digest=? AND customer_sessions.expires>?",
    digest(customerToken),timestamp);
  return customer?{role:"customer",...customer}:null;
}
export async function buyer(request:Request, required=true) {
  const viewer=await session(request);
  if (viewer?.role==="buyer") return "buyer";
  if (required) throw new Problem(viewer?"Кабинет доступен только байеру.":"Войдите в аккаунт.",viewer?403:401);
  return null;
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
async function matches(password:string, stored:string) {
  const [scheme,saltOrIterations,value,hash] = stored.split("$");
  if (scheme==="scrypt" && value) {
    return equal(await scryptKey(password,saltOrIterations,64) as Buffer,Buffer.from(value,"hex"));
  }
  const iterations=Number(saltOrIterations);
  if (scheme==="pbkdf2_sha256" && hash && iterations>0 && iterations<=3_000_000) {
    return equal(await pbkdf2Key(password,value,iterations,32,"sha256"),Buffer.from(hash,"base64"));
  }
  return false;
}
const attempts = new Map<string,{count:number; until:number}>();
function limit(request:Request,bucket:string,max:number) {
  const ip=process.env.VERCEL?(request.headers.get("x-vercel-forwarded-for")??"unknown"):"local";
  const key=bucket+":"+ip;
  const timestamp=Date.now();
  for (const [entryKey, entry] of attempts) if (entry.until < timestamp) attempts.delete(entryKey);
  const entry=attempts.get(key)??{count:0,until:timestamp+60_000};
  if(entry.count>=max) throw new Problem("Слишком много попыток. Подождите минуту.",429);
  attempts.set(key,{...entry,count:entry.count+1});
  return ()=>attempts.delete(key);
}
const buyerUsername=()=> (process.env.BUYER_USERNAME||"buyer").toLowerCase();
const usernameFrom=(data:Input)=>typeof data.username==="string"?data.username.trim().toLowerCase():"";
async function revoke(tx:DB,request:Request) {
  for(const [name,table] of [[buyerCookie,"buyer_sessions"],[customerCookie,"customer_sessions"]]){
    const previous=cookie(request,name);
    if(previous) await tx.run(`DELETE FROM ${table} WHERE digest=?`,digest(previous));
  }
}
function clearCookies(request:Request) {
  return [buyerCookie,customerCookie].map(name=>cookieHeader(name,"",0,request));
}
async function issue(tx:DB,request:Request,viewer:Session) {
  const token=secret(), expires=new Date(Date.now()+sessionAge*1000).toISOString();
  const name=viewer.role==="buyer"?buyerCookie:customerCookie;
  const other=viewer.role==="buyer"?customerCookie:buyerCookie;
  await revoke(tx,request);
  await tx.run("DELETE FROM buyer_sessions WHERE expires<=?",now());
  await tx.run("DELETE FROM customer_sessions WHERE expires<=?",now());
  if(viewer.role==="buyer") await tx.run("INSERT INTO buyer_sessions(digest,expires) VALUES(?,?)",digest(token),expires);
  else await tx.run("INSERT INTO customer_sessions(digest,customer_id,expires) VALUES(?,?,?)",digest(token),viewer.id,expires);
  return {role:viewer.role,cookies:[cookieHeader(other,"",0,request),cookieHeader(name,token,sessionAge,request)]};
}
export async function login(request:Request,data:Input) {
  const name=usernameFrom(data);
  const password=typeof data.password==="string"&&data.password.length<=256?data.password:"";
  const invalid=new Problem("Неверный логин или пароль.",401);
  limit(request,"login",60);
  if(!name||!password||name.length>128) throw invalid;
  const clearLimit=limit(request,"login:"+name,8);
  const {db,transaction}=await store();
  if(name===buyerUsername()) {
    const stored=await one<{value:string}>(db,"SELECT value FROM settings WHERE key=?","buyer_password");
    const configured=process.env.BUYER_PASSWORD;
    const valid=configured?equal(Buffer.from(digest(password)),Buffer.from(digest(configured))):!!stored&&await matches(password,stored.value);
    if(!valid) throw invalid;
    clearLimit();
    return transaction(tx=>issue(tx,request,{role:"buyer"}));
  }
  const customer=await one<Customer>(db,"SELECT id,username,password FROM customers WHERE username=?",name);
  if(!customer || !await matches(password,customer.password)) throw invalid;
  clearLimit();
  return transaction(tx=>issue(tx,request,{role:"customer",id:customer.id,username:customer.username}));
}
export async function register(request:Request,data:Input) {
  limit(request,"register",8);
  const name=usernameFrom(data), password=data.password;
  if(typeof data.username!=="string" || !/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(name) || ["buyer",buyerUsername()].includes(name)) {
    throw new Problem("Введите логин из 3–32 латинских букв, цифр, точек, дефисов или подчёркиваний. Начните с буквы или цифры.");
  }
  if(typeof password!=="string"||password.length<8||password.length>128||!password.trim()) throw new Problem("Пароль должен содержать от 8 до 128 символов.");
  const {transaction}=await store();
  const salt=randomBytes(16).toString("hex");
  const key=await scryptKey(password,salt,64) as Buffer;
  return transaction(async tx=>{
    const record=await one<{id:number}>(tx,
      "INSERT INTO customers(username,password) VALUES(?,?) ON CONFLICT(username) DO NOTHING RETURNING id",
      name,`scrypt$${salt}$${key.toString("hex")}`);
    if(!record) throw new Problem("Этот логин уже занят.",409);
    return issue(tx,request,{role:"customer",id:record.id,username:name});
  });
}
export async function logout(request:Request) {
  const {transaction}=await store();
  await transaction(tx=>revoke(tx,request));
  return clearCookies(request);
}
