import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after,test} from "node:test";
import {createRequest} from "../src/lib/requests";

const directory=mkdtempSync(join(tmpdir(),"yupin-requests-"));
process.env.YUPIN_SQLITE=join(directory,"test.sqlite3");
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
delete process.env.BUYER_PASSWORD;
process.env.BUYER_USERNAME="buyer";
after(()=>rmSync(directory,{recursive:true,force:true}));

test("a guest request provides a private link and hides the contact",async()=>{
  const created=await createRequest({url:"https://item.taobao.com/item.htm?id=12345",title:"Чайник",quantity:3,name:"Анна",contact_type:"email",contact:"anna@example.test"});
  assert.match(created.request_url,/^\/request\/[\w-]{43}\/$/);
  assert.equal("contact" in created,false);
});

const base="http://localhost:8000";
const buyerPassword="buyer-test-pass";
const customerPassword="request-test-pass";

async function call(path:string,body?:object,cookie="",origin=base){
  const url=new URL("/api/"+path,base);
  const request=new Request(url,{method:body?"POST":"GET",headers:{Cookie:cookie,Origin:origin,"Content-Type":"application/json"},
    body:body?JSON.stringify(body):undefined});
  if(path==="requests"||path.startsWith("requests/")){
    const {GET,POST}=await import("../src/app/api/requests/[[...parts]]/route");
    return (body?POST:GET)(request,{params:Promise.resolve({parts:path.split("/").slice(1)})});
  }
  const {GET,POST}=await import("../src/app/api/[...path]/route");
  return (body?POST:GET)(request,{params:Promise.resolve({path:path.split("/")})});
}

function cookies(response:Response){
  return response.headers.getSetCookie().map(value=>value.split(";")[0]).join("; ");
}

test("only the buyer can quote, the owner can find the request, and only the current offer produces one tracked order",async()=>{
  const {store}=await import("../src/lib/db");
  const {passwordHash}=await import("../src/lib/auth");
  const {transaction}=await store();
  await transaction(tx=>tx.run("INSERT INTO settings(key,value) VALUES(?,?)","buyer_password",passwordHash(buyerPassword)));
  const buyer=cookies(await call("login",{username:"buyer",password:buyerPassword}));
  const owner=cookies(await call("register",{username:"request.owner",password:customerPassword}));
  const outsider=cookies(await call("register",{username:"request.other",password:customerPassword}));
  const submission={url:"https://item.taobao.com/item.htm?id=12345",title:"Рюкзак",quantity:3,color:"Синий",notes:"Без логотипа",
    name:"Анна",contact_type:"email",contact:"anna@example.test"};
  assert.equal((await call("requests",submission,owner,"https://elsewhere.example")).status,403);
  assert.equal((await call("requests",{...submission,url:"https://taobao.com.evil.test/item"},owner)).status,400);

  const created=await call("requests",submission,owner);
  assert.equal(created.status,201);
  const {request_url:link}=await created.json();
  const token=String(link).split("/")[2];
  const list=await (await call("requests/account",undefined,owner)).json();
  assert.equal(list.items.length,1);
  assert.equal(list.items[0].href,link);
  const otherList=await (await call("requests/account",undefined,outsider)).json();
  assert.deepEqual(otherList.items,[]);
  const staffPath="requests/buyer/"+list.items[0].id;
  assert.equal((await call(staffPath,undefined,outsider)).status,403);
  const publicPath="requests/"+token;
  const visible=await (await call(publicPath)).json();
  assert.equal("contact" in visible,false);
  assert.equal((await (await call(staffPath,undefined,buyer)).json()).contact,"anna@example.test");
  assert.equal((await call(staffPath+"/offer",{total:3000},owner)).status,403);
  assert.equal((await call("requests/"+ "z".repeat(43))).status,404);

  await call(staffPath+"/discussion",{text:"Доставка включена.",request_id:crypto.randomUUID()},buyer);
  const message={text:"Подходит.",request_id:crypto.randomUUID()};
  await call(publicPath+"/discussion",message);
  await call(publicPath+"/discussion",message);
  const quoted=await (await call(staffPath+"/offer",{total:3000},buyer)).json();
  const updated=await (await call(staffPath+"/offer",{total:3301},buyer)).json();
  assert.equal((await call(publicPath+"/confirm",{offer_version:quoted.offer_version})).status,409);
  assert.deepEqual((await (await call("account/orders",undefined,owner)).json()).items,[]);

  const confirmations=await Promise.all([0,1,2].map(()=>call(publicPath+"/confirm",{offer_version:updated.offer_version})));
  assert.ok(confirmations.every(response=>response.status===200));
  const orders=await Promise.all(confirmations.map(response=>response.json()));
  assert.equal(new Set(orders.map(order=>order.id)).size,1);
  assert.equal(orders[0].total,3301);
  const tracked=await (await call("track/"+orders[0].tracking_url.split("/")[2])).json();
  assert.equal(tracked.total,3301);
  assert.equal(tracked.status,"Новый");
  assert.equal("contact" in tracked,false);
  assert.equal((await (await call("account/orders",undefined,owner)).json()).items.length,1);
  assert.equal((await call(staffPath+"/offer",{total:4000},buyer)).status,409);
  const final=await (await call(publicPath)).json();
  assert.equal(final.order.tracking_url,orders[0].tracking_url);
  assert.deepEqual(final.discussion.map((item:{role:string;text:string})=>[item.role,item.text]),[["buyer","Доставка включена."],["customer","Подходит."]]);
});
