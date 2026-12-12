import {emailChallenge,emailEnabled,linkedCustomer} from "./email-auth";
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
interface Employee {username:string;role:"buyer"|"operator";password:string;enabled:number}
interface Customer {id:number;username:string;password:string}
export type StaffRole = "superadmin" | "buyer" | "operator";
export type Session = {role:StaffRole;username:string} | {role:"customer";id:number;username:string};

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
  if (buyerToken) {
    const record=await one<{username:string;role:"buyer"|"operator"|null;enabled:number|null}>(db,
      "SELECT s.username,e.role,e.enabled FROM staff_sessions s LEFT JOIN employees e ON e.username=s.username WHERE s.digest=? AND s.expires>?",
      digest(buyerToken),timestamp);
    if (record) {
      if (record.username===adminUsername() && !record.role && record.username!==buyerUsername()) return {role:"superadmin",username:record.username};
      if (record.enabled && record.role) return {role:record.role,username:record.username};
    }
  }
  if (buyerToken&&await one(db,"SELECT digest FROM buyer_sessions WHERE digest=? AND expires>?",digest(buyerToken),timestamp)) {
    return {role:"buyer",username:buyerUsername()};
  }
  if (!customerToken) return null;
  const customer=await one<{id:number;username:string}>(db,
    "SELECT customers.id,customers.username FROM customer_sessions JOIN customers ON customers.id=customer_sessions.customer_id WHERE customer_sessions.digest=? AND customer_sessions.expires>?",
    digest(customerToken),timestamp);
  return customer?{role:"customer",...customer}:null;
}
export async function buyer(request:Request, required=true) {
  const viewer=await session(request);
  if (viewer?.role==="buyer" || viewer?.role==="superadmin") return staffOwner(viewer.username);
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
export const buyerUsername=()=> (process.env.BUYER_USERNAME||"buyer").toLowerCase();
export const adminUsername=()=> (process.env.SUPERADMIN_USERNAME||"superadmin").toLowerCase();
export const staffOwner=(name:string)=>name===buyerUsername()?"buyer":"staff:"+name;
export async function requireStaff(request:Request, roles:StaffRole[]) {
  const viewer=await session(request);
  if (!viewer) throw new Problem("Войдите в аккаунт.",401);
  if (viewer.role==="customer" || !roles.includes(viewer.role)) throw new Problem("Недостаточно прав.",403);
  return viewer;
}
const usernameFrom=(data:Input)=>typeof data.username==="string"?data.username.trim().toLowerCase():"";
async function revoke(tx:DB,request:Request) {
  for(const [name,table] of [[buyerCookie,"buyer_sessions"],[buyerCookie,"staff_sessions"],[customerCookie,"customer_sessions"]]){
    const previous=cookie(request,name);
    if(previous) await tx.run(`DELETE FROM ${table} WHERE digest=?`,digest(previous));
  }
}
function clearCookies(request:Request) {
  return [buyerCookie,customerCookie].map(name=>cookieHeader(name,"",0,request));
}
async function issue(tx:DB,request:Request,viewer:Session) {
  const token=secret(), expires=new Date(Date.now()+sessionAge*1000).toISOString();
  const name=viewer.role!=="customer"?buyerCookie:customerCookie;
  const other=viewer.role!=="customer"?customerCookie:buyerCookie;
  await revoke(tx,request);
  await tx.run("DELETE FROM buyer_sessions WHERE expires<=?",now());
  await tx.run("DELETE FROM customer_sessions WHERE expires<=?",now());
  await tx.run("DELETE FROM staff_sessions WHERE expires<=?",now());
  if(viewer.role!=="customer" && viewer.username!==buyerUsername()){
    await tx.run("INSERT INTO staff_sessions(digest,username,expires) VALUES(?,?,?)",digest(token),viewer.username,expires);
  }
  else if(viewer.role==="buyer") await tx.run("INSERT INTO buyer_sessions(digest,expires) VALUES(?,?)",digest(token),expires);
  else if(viewer.role==="customer") await tx.run("INSERT INTO customer_sessions(digest,customer_id,expires) VALUES(?,?,?)",digest(token),viewer.id,expires);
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
  const employee=await one<Employee>(db,"SELECT * FROM employees WHERE username=?",name);
  const root=name===adminUsername() && name!==buyerUsername() && !employee &&
    !await one(db,"SELECT id FROM customers WHERE username=?",name);
  if (employee || name===buyerUsername() || root) {
    const setting=root?"superadmin_password":"buyer_password";
    const configured=root?process.env.SUPERADMIN_PASSWORD:name===buyerUsername()?process.env.BUYER_PASSWORD:undefined;
    const builtin=root || name===buyerUsername();
    const stored=employee?.password || (builtin ? (await one<{value:string}>(db,"SELECT value FROM settings WHERE key=?",setting))?.value : undefined);
    const valid=configured ? equal(Buffer.from(digest(password)),Buffer.from(digest(configured))) :
      !!stored && await matches(password,stored);
    if(!valid || employee?.enabled===0) throw invalid;
    return transaction(async tx=>{
      const current=await one<Employee>(tx,"SELECT * FROM employees WHERE username=?",name);
      if(current?.password!==employee?.password || current?.enabled===0 || current?.role!==employee?.role) throw invalid;
      clearLimit();
      return issue(tx,request,{role:root?"superadmin":employee?.role??"buyer",username:name});
    });
  }
  const customer=await one<Customer>(db,"SELECT id,username,password FROM customers WHERE username=?",name);
  if(!customer || !await matches(password,customer.password)) throw invalid;
  clearLimit();
  return transaction(tx=>issue(tx,request,{role:"customer",id:customer.id,username:customer.username}));
}
export async function register(request:Request,data:Input) {
  limit(request,"register",8);
  const name=usernameFrom(data), password=data.password;
  if(typeof data.username!=="string" || !/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(name) || ["buyer",buyerUsername(),adminUsername()].includes(name)) {
    throw new Problem("Введите логин из 3–32 латинских букв, цифр, точек, дефисов или подчёркиваний. Начните с буквы или цифры.");
  }
  if(typeof password!=="string"||password.length<8||password.length>128||!password.trim()) throw new Problem("Пароль должен содержать от 8 до 128 символов.");
  const {transaction}=await store();
  const salt=randomBytes(16).toString("hex");
  const key=await scryptKey(password,salt,64) as Buffer;
  return transaction(async tx=>{
    if(await one(tx,"SELECT username FROM employees WHERE username=?",name)) throw new Problem("Этот логин уже занят.",409);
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

export async function emailAccess(request:Request,data:Input){
  if(!emailEnabled()) throw new Problem("Вход по почте отключён.",404);
  const linking=data.mode==="link";
  if(!linking&&data.mode!=="login") throw new Problem("Укажите способ входа.");
  const viewer=await session(request);
  if(linking?viewer?.role!=="customer":!!viewer) throw new Problem("Сессия изменилась. Обновите страницу.",403);
  const current=viewer?.role==="customer"?viewer:null;
  const email=typeof data.email==="string"?data.email.trim().toLowerCase():"";
  const checking=data.code!==undefined;
  limit(request,checking?"otp-check":"otp-send",checking?12:5);
  if(current){
    if(await linkedCustomer(current.id)) throw new Problem("Почта уже подключена.",409);
    if(checking){
      const {db}=await store();
      const customer=await one<Customer>(db,"SELECT password FROM customers WHERE id=?",current.id);
      if(!customer||typeof data.password!=="string"||data.password.length>128||!await matches(data.password,customer.password))
        throw new Problem("Проверьте пароль аккаунта.",401);
    }
  }
  const subject=await emailChallenge(email,checking?String(data.code):undefined);
  if(!subject)return null;
  const {transaction}=await store();
  return transaction(async tx=>{
    let account=await one<Pick<Customer,"id"|"username">>(tx,"SELECT c.id,c.username FROM customers c JOIN customer_identities i ON i.customer_id=c.id WHERE i.subject=?",subject);
    const needsLink=!account;
    if(current){
      const active=await one(tx,"SELECT digest FROM customer_sessions WHERE digest=? AND customer_id=? AND expires>?",digest(cookie(request,customerCookie)),current.id,now());
      if(!active) throw new Problem("Войдите заново.",401);
      if(account||await one(tx,"SELECT customer_id FROM customer_identities WHERE customer_id=?",current.id))
        throw new Problem("Почта или аккаунт уже привязаны.",409);
      account=current;
    }
    if(!account){
      account=await one<Pick<Customer,"id"|"username">>(tx,"INSERT INTO customers(username,password) VALUES(?,?) RETURNING id,username","email:"+secret(),"!");
      if(!account) throw new Problem("Не удалось создать аккаунт.",500);
    }
    if(needsLink){
      await tx.run("INSERT INTO customer_identities(subject,customer_id) VALUES(?,?)",subject,account.id);
    }
    return issue(tx,request,{role:"customer",id:account.id,username:account.username});
  });
}
