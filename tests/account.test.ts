import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after,test} from "node:test";
import {GET,POST} from "../src/app/api/[...path]/route";
import {passwordHash} from "../src/lib/auth";
import {saveProduct,upload} from "../src/lib/catalog";
import {store} from "../src/lib/db";

const databaseDir=mkdtempSync(join(tmpdir(),"yupin-account-tests-"));
process.env.YUPIN_SQLITE=join(databaseDir,"test.sqlite3");
process.env.BUYER_USERNAME="buyer";
delete process.env.BUYER_PASSWORD;
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
after(()=>rmSync(databaseDir,{recursive:true,force:true}));

const base="http://localhost:8000";
const customerPassword="customer-pass-123";
const buyerPassword="buyer-test-pass";

class BrowserSession {
  private cookies=new Map<string,string>();

  cookieHeader() {
    return [...this.cookies].map(([name,value])=>name+"="+value).join("; ");
  }

  async request(path:string,data?:Record<string,unknown>,options:{cookie?:string}={}) {
    const url=new URL("/api/"+path,base);
    const headers=new Headers({Cookie:options.cookie??this.cookieHeader()});
    if(data!==undefined) {
      headers.set("Origin",base);
      headers.set("Content-Type","application/json");
    }
    const request=new Request(url,{headers,method:data===undefined?"GET":"POST",body:data===undefined?undefined:JSON.stringify(data)});
    const context={params:Promise.resolve({path:url.pathname.slice(5).split("/")})};
    const response=await (data===undefined?GET:POST)(request,context);
    for (const item of response.headers.getSetCookie()) {
      const [entry]=item.split(";");
      const [name,value]=entry.split("=");
      if (value) this.cookies.set(name,value);
      else this.cookies.delete(name);
    }
    return response;
  }
}

test("shared password entry preserves the existing buyer account and rejects customer staff access",async()=>{
  const {transaction}=await store();
  await transaction(tx=>tx.run("INSERT INTO settings(key,value) VALUES(?,?)","buyer_password",passwordHash(buyerPassword)));
  const browser=new BrowserSession();
  const guest=await browser.request("account/orders");
  assert.equal(guest.status,401);

  const created=await browser.request("register",{username:"Customer.1",password:customerPassword,role:"buyer"});
  assert.equal(created.status,201);
  assert.deepEqual(await created.json(),{authenticated:true,role:"customer"});
  assert.ok(created.headers.getSetCookie().some(value=>value.startsWith("yupin_customer=")&&value.includes("HttpOnly")));
  assert.equal((await browser.request("buyer/orders")).status,403);
  assert.equal((await browser.request("account/orders")).status,200);

  const duplicate=await new BrowserSession().request("register",{username:"customer.1",password:"different-pass"});
  assert.equal(duplicate.status,409);
  assert.equal((await new BrowserSession().request("register",{username:"BUYER",password:customerPassword})).status,400);
  assert.equal((await new BrowserSession().request("login",{username:"customer.1",password:"wrong-password"})).status,401);

  const oldSession=browser.cookieHeader();
  const reentered=await browser.request("login",{username:"customer.1",password:customerPassword});
  assert.equal(reentered.status,200);
  assert.deepEqual(await reentered.json(),{authenticated:true,role:"customer"});
  assert.notEqual(browser.cookieHeader(),oldSession);
  assert.equal((await new BrowserSession().request("account/orders",undefined,{cookie:oldSession})).status,401);

  const activeSession=browser.cookieHeader();
  const roleChange=await browser.request("login",{username:"buyer",password:buyerPassword});
  assert.deepEqual(await roleChange.json(),{authenticated:true,role:"buyer"});
  assert.equal((await browser.request("buyer/orders")).status,200);
  assert.equal((await browser.request("account/orders")).status,403);
  assert.equal((await new BrowserSession().request("account/orders",undefined,{cookie:activeSession})).status,401);

  const staffSession=browser.cookieHeader();
  assert.equal((await browser.request("logout",{})).status,200);
  assert.deepEqual(await (await browser.request("session")).json(),{authenticated:false,role:null});
  assert.equal((await new BrowserSession().request("buyer/orders",undefined,{cookie:staffSession})).status,401);
});

test("order ownership comes from the signed-in session and never from an entered contact",async()=>{
  const owner=new BrowserSession();
  const another=new BrowserSession();
  const guest=new BrowserSession();
  const login={username:"owner",password:customerPassword};
  assert.equal((await owner.request("register",login)).status,201);
  assert.equal((await another.request("register",{username:"another",password:customerPassword})).status,201);

  const photo=await upload(readFileSync("demo/photos/mug-front.jpg"),"buyer");
  const product=await saveProduct({sku:"OWN-TEST",name:"Термокружка",description:"Тест",price:790,published:true,photo_ids:[photo.id]},"buyer");
  const checkout={
    name:"Анна",contact_type:"email",contact:"same@example.test",
    items:[{id:product.id,quantity:2,price:790}],
  };
  const signedIn=await owner.request("orders",{...checkout,request_id:randomUUID(),customer_id:999});
  assert.equal(signedIn.status,200);
  const signedOrder=await signedIn.json();
  assert.equal(signedOrder.total,1580);
  const legacyPayload={...checkout,request_id:randomUUID(),customer_id:999};
  const older=await guest.request("orders",legacyPayload);
  assert.equal(older.status,200);
  const guestOrder=await older.json();

  const listed=await (await owner.request("account/orders")).json();
  assert.deepEqual(listed.items.map((order:{id:number;contact?:string})=>[order.id,order.contact]),[[signedOrder.id,undefined]]);
  assert.equal(listed.items[0].tracking_url,signedOrder.tracking_url);
  assert.equal((await (await another.request("account/orders?customer_id=999")).json()).total,0);
  assert.equal((await guest.request("account/orders")).status,401);
  assert.equal((await owner.request("buyer/orders/"+signedOrder.id)).status,403);
  assert.notEqual(signedOrder.id,guestOrder.id);
  const legacyTracking=await new BrowserSession().request(guestOrder.tracking_url.slice(1,-1));
  assert.equal(legacyTracking.status,200);
  assert.equal((await legacyTracking.json()).id,guestOrder.id);

  assert.equal((await guest.request("register",{username:"former.guest",password:customerPassword})).status,201);
  assert.deepEqual(await (await guest.request("orders",legacyPayload)).json(),guestOrder);
  assert.equal((await (await guest.request("account/orders")).json()).total,0);

  const ownerSession=owner.cookieHeader();
  assert.equal((await owner.request("logout",{})).status,200);
  assert.equal((await owner.request("account/orders",undefined,{cookie:ownerSession})).status,401);
  assert.equal((await owner.request("login",login)).status,200);
  assert.equal((await (await owner.request("account/orders")).json()).items[0].id,signedOrder.id);
});

test("staff roles enforce server boundaries, publish drafts and revoke access",async()=>{
  const admin=new BrowserSession(), buyer=new BrowserSession(), operator=new BrowserSession();
  const password=randomUUID();
  process.env.SUPERADMIN_PASSWORD=password;
  process.env.SUPERADMIN_USERNAME="superadmin";
  assert.equal((await admin.request("login",{username:"superadmin",password})).status,200);
  assert.equal((await buyer.request("login",{username:"buyer",password:buyerPassword})).status,200);
  const team="buyer/employees", home="buyer/home";
  const create={action:"create",role:"operator",username:"staff.test",password};
  assert.equal((await buyer.request(team,{...create,role:"buyer"})).status,403);
  assert.equal((await buyer.request(team,create)).status,200);
  assert.equal((await operator.request("login",create)).status,200);
  assert.equal((await operator.request("buyer/orders")).status,200);
  for(const path of [team,home,"buyer/products","buyer/import/template"]){
    assert.equal((await operator.request(path)).status,403);
  }
  assert.equal((await buyer.request(home)).status,403);
  const state=await (await admin.request(home)).json();
  const draft={...state.draft,brand:"Другая витрина"};
  const change={action:"save",revision:state.revision,home:draft};
  const saved=await (await admin.request(home,change)).json();
  assert.equal(saved.published.brand,state.published.brand);
  assert.equal(saved.draft.brand,draft.brand);
  assert.equal((await admin.request(home,change)).status,409);
  const published=await (await admin.request(home,{...change,revision:saved.revision,action:"publish"})).json();
  assert.equal(published.published.brand,draft.brand);
  const restored=await (await admin.request(home,{revision:published.revision,action:"restore"})).json();
  assert.equal(restored.published.brand,state.published.brand);
  assert.equal((await buyer.request(team,{action:"access",username:create.username,enabled:false})).status,200);
  assert.equal((await operator.request("buyer/orders")).status,401);
  assert.equal((await operator.request("login",create)).status,401);
  delete process.env.SUPERADMIN_PASSWORD;
});

test("successful customer login cannot reset the buyer login throttle",async()=>{
  const browser=new BrowserSession();
  for(let attempt=0;attempt<8;attempt++){
    const username=attempt%2===0?"Buyer":"buyer";
    assert.equal((await browser.request("login",{username,password:"invalid-password"})).status,401);
  }
  assert.equal((await browser.request("login",{username:"customer.1",password:customerPassword})).status,200);
  assert.equal((await browser.request("login",{username:" buyer ",password:buyerPassword})).status,429);
});

test("Supabase OTP is opt-in, binds one verified identity and cannot elevate roles",async t=>{
  const browser=new BrowserSession();
  const email="owner@example.org";
  const login={email,mode:"login",role:"superadmin"};
  const link={email,mode:"link",password:customerPassword,code:"123456"};
  const subject=randomUUID(), second=randomUUID();
  const before={...process.env};
  t.after(()=>{process.env=before;});
  process.env.YUPIN_EMAIL_LOGIN="0";
  assert.equal((await browser.request("email",login)).status,404);
  process.env.YUPIN_EMAIL_LOGIN="1";
  process.env.SUPABASE_URL="https://example.invalid";
  process.env.SUPABASE_PUBLISHABLE_KEY="test";
  t.mock.method(globalThis,"fetch",async (url:string,init:RequestInit)=>{
    const body=JSON.parse(String(init.body));
    if(url.endsWith("/otp"))return Response.json({});
    assert.equal(body.type,"email");
    if(body.token!=="123456")return Response.json({},{status:403});
    return Response.json({access_token:"mock",user:{id:body.email===email?subject:second,email:body.email,
      email_confirmed_at:new Date().toISOString(),user_metadata:{role:"superadmin"}}});
  });
  assert.equal((await browser.request("email",link)).status,403);
  assert.equal((await browser.request("register",{username:"otp.owner",password:customerPassword})).status,201);
  assert.equal((await browser.request("email",{...link,password:"wrong"})).status,401);
  assert.equal((await browser.request("email",link)).status,200);
  const other=new BrowserSession();
  assert.equal((await other.request("register",{username:"otp.other",password:customerPassword})).status,201);
  assert.equal((await other.request("email",link)).status,409);
  await browser.request("logout",{});
  assert.equal((await browser.request("email",login)).status,200);
  assert.equal((await browser.request("email",{...login,code:"000000"})).status,401);
  const signed=await browser.request("email",{...login,code:"123456"});
  assert.deepEqual(await signed.json(),{authenticated:true,role:"customer"});
  const {session}=await import("../src/lib/auth");
  const viewer=await session(new Request(base,{headers:{cookie:browser.cookieHeader()}}));
  assert.equal(viewer?.username,"otp.owner");
  assert.equal((await browser.request("buyer/orders")).status,403);
  const fresh=new BrowserSession();
  const first={...login,email:"new@example.org",code:"123456"};
  assert.equal((await fresh.request("email",first)).status,200);
  const identity=()=>session(new Request(base,{headers:{cookie:fresh.cookieHeader()}}));
  const created=await identity();
  assert.equal(created?.role,"customer");
  await fresh.request("logout",{});
  await fresh.request("email",first);
  assert.deepEqual(await identity(),created);
});
