import assert from "node:assert/strict";
import {mkdtempSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {parseChat} from "../src/lib/chat";
import {browse,saveProduct,upload} from "../src/lib/catalog";
import {checkout,changeStatus,importOrder,orderDetail,postMessage} from "../src/lib/orders";
import {excelConfirm,excelPreview} from "../src/lib/excel";
import {ensureOrigin} from "../src/lib/auth";

process.env.YUPIN_SQLITE=join(mkdtempSync(join(tmpdir(),"yupin-tests-")),"test.sqlite3");
delete process.env.DATABASE_URL;
delete process.env.VERCEL;

const customer={name:"Анна",contact_type:"email",contact:"buyer@example.com"};
const message={id:"sample",author:"Анна",time:"2026-12-12",text:"Две кружки за 1580 ₽."};
test("Telegram single/all exports preserve formatted message text and skip events",()=>{
  const conversation={name:"Согласование",id:7,messages:[
    {id:4,type:"message",date:"2026-12-12T14:20:00",from:"Анна",text:["Две ",{type:"bold",text:"кружки"}]},
    {id:5,type:"service",text:"служебное сообщение"},
  ]};
  const single=parseChat(JSON.stringify(conversation),"telegram");
  const all=parseChat(JSON.stringify({chats:{list:[conversation]}}),"telegram");
  assert.deepEqual(single,all);
  assert.equal(single.chats[0].messages[0].text,"Две кружки");
  assert.equal(single.chats[0].messages.length,1);
  assert.throws(()=>parseChat('{"chats":{"list":4}}',"telegram"),/сообщения не найдены/i);
});
test("WhatsApp Android/iOS text and pasted paragraphs",()=>{
  const whatsapp=parseChat("12.12.2026, 15:30 - Анна: Две кружки\nЦвет зелёный\n[12/12/26, 3:31:02 PM] Байер: Подтвердил\n12.12.2026, 15:32 - Анна: <Media omitted>","whatsapp");
  assert.deepEqual(whatsapp.chats[0].messages.map(row=>row.text),["Две кружки\nЦвет зелёный","Подтвердил"]);
  assert.equal(parseChat("Заказ согласован\n\nЦена 1 580 ₽","text").chats[0].messages.length,2);
});
test("same-origin writes work on numeric localhost and reject another origin",()=>{
  ensureOrigin(new Request("http://localhost:8000/api/login",{headers:{host:"127.0.0.1:8000",origin:"http://127.0.0.1:8000"}}));
  assert.throws(()=>ensureOrigin(new Request("http://localhost:8000/api/login",{headers:{host:"localhost:8000",origin:"http://example.com"}})));
});
test("migration-grade order behavior: immutable price, status and private discussion",async()=>{
  const photo=await upload(readFileSync("demo/photos/mug-front.jpg"),"buyer");
  const productInput={sku:"N-1",name:"Термокружка",price:790,description:"Кружка",published:true,photo_ids:[photo.id]};
  const product=await saveProduct(productInput,"buyer");
  const payload={...customer,request_id:randomUUID(),items:[{id:product.id,quantity:2,price:790}]};
  const original=await checkout(payload,"fingerprint");
  assert.equal(original.total,1580);
  assert.deepEqual(await checkout(payload,"fingerprint"),original);
  await saveProduct({...productInput,price:890},"buyer",product.id);
  await assert.rejects(()=>checkout({...payload,request_id:randomUUID()},"fingerprint"),{details:{code:"price_changed",items:[{id:product.id,sku:"N-1",name:"Термокружка",quantity:2,price:890}],total:1780}});
  await changeStatus(original.id,"В работе");await changeStatus(original.id,"Выполнен");
  const key=original.tracking_url!.split("/")[2];
  const request_id=randomUUID();
  await postMessage(key,"customer",{text:"Доставьте после 18:00",request_id});
  await postMessage(key,"customer",{text:"Доставьте после 18:00",request_id});
  const publicOrder=await orderDetail(key,false);
  assert.equal(publicOrder.total,1580);
  assert.equal(publicOrder.status,"Выполнен");
  assert.equal(publicOrder.discussion.length,1);
  assert.equal("contact" in publicOrder,false);
  await assert.rejects(()=>orderDetail("unknown",false),{status:404});
  await saveProduct({...productInput,published:false},"buyer",product.id);
  await assert.rejects(()=>checkout({...payload,request_id:randomUUID()},"fingerprint"),{status:409});
});
test("manual confirmation creates one imported order and hides source from customer",async()=>{
  const data={...customer,source:"Telegram",items:[{name:"Кружка",price:790,quantity:2}],messages:[message]};
  const [first,repeat]=await Promise.all([importOrder(data),importOrder(data)]);
  assert.equal(first.order.id,repeat.order.id);
  assert.equal(first.duplicate,false);
  assert.equal(repeat.duplicate,true);
  const staff=await orderDetail(first.order.id,true);
  assert.equal("imported" in staff && staff.imported?.messages[0].text,message.text);
  const publicOrder=await orderDetail(first.order.tracking_url!.split("/")[2],false);
  assert.equal(publicOrder.total,1580);
  assert.equal("imported" in publicOrder,false);
  assert.equal("contact" in publicOrder,false);
});
test("Excel preview rejects malformed files and imports valid rows once",async()=>{
  await assert.rejects(()=>excelPreview(Buffer.from("fake"),"buyer"),{status:400});
  const overview=await excelPreview(readFileSync("demo/import-example.xlsx"),"buyer");
  assert.equal(overview.rows.filter(row=>row.action==="error").length,1);
  const result=await excelConfirm(overview.token,"buyer");
  assert.deepEqual(await excelConfirm(overview.token,"buyer"),result);
  const catalog=await browse(new URLSearchParams("q=YP-NEW-01"),false);
  assert.equal("items" in catalog&&catalog.items.length,0);
});
