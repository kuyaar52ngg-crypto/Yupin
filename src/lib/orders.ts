import {randomUUID} from "node:crypto";
import {digest, secret} from "./auth";
import {pageInfo,type Product} from "./catalog";
import {one,now,store,type DB} from "./db";
import {contact,integer,MAX_PRICE,object,Problem,text,uuid,type Input} from "./validate";

export type OrderStatus = "Новый" | "В работе" | "Выполнен";
export interface Line {id:number; sku:string; name:string; price:number; quantity:number}
interface Order {
  id:number; token:string; request_id:string; fingerprint:string; name:string;
  contact_type:string; contact:string; status:OrderStatus; created_at:string; total:number|string; items:string;
}
export interface Message {id:number; role:"buyer"|"customer"; text:string; created_at:string}
export interface SourceMessage {id:string; author:string; time:string; text:string}
export function serialize(order:Order,staff=false,confirmation=false) {
  return {id:order.id,number:String(order.id).padStart(5,"0"),status:order.status,total:Number(order.total),created_at:order.created_at,items:JSON.parse(order.items) as Line[],
    ...(staff?{name:order.name,contact:order.contact,contact_type:order.contact_type}:{}),
    ...(confirmation||staff?{tracking_url:`/track/${order.token}/`}:{})};
}
export async function findOrder(db:DB,value:number|string) {
  const order=await one<Order>(db,typeof value==="number"?"SELECT * FROM orders WHERE id=?":"SELECT * FROM orders WHERE token=?",value);
  if (!order) throw new Problem("Заказ не найден.",404);
  return order;
}
export async function orderList(query:URLSearchParams) {
  const {db}=await store();
  const counts=await one<{total:number;fresh:number}>(db,"SELECT COUNT(*) AS total, SUM(CASE WHEN status='Новый' THEN 1 ELSE 0 END) AS fresh FROM orders");
  const info=pageInfo(query.get("page"),Number(counts?.total??0),12);
  const rows=await db.all<Order>("SELECT * FROM orders ORDER BY id DESC LIMIT 12 OFFSET ?",(info.page-1)*12);
  return {...info,items:rows.map(row=>serialize(row,true)),new_count:Number(counts?.fresh??0)};
}
export async function customerOrders(customerId:number,query:URLSearchParams) {
  const {db}=await store();
  const count=await one<{total:number}>(db,"SELECT COUNT(*) AS total FROM customer_orders WHERE customer_id=?",customerId);
  const info=pageInfo(query.get("page"),Number(count?.total??0),12);
  const rows=await db.all<Order>("SELECT orders.* FROM customer_orders JOIN orders ON orders.id=customer_orders.order_id WHERE customer_id=? ORDER BY orders.id DESC LIMIT 12 OFFSET ?",customerId,(info.page-1)*12);
  return {...info,items:rows.map(order=>serialize(order,false,true))};
}
export async function insertOrder(tx:DB,lines:Line[],customer:ReturnType<typeof contact>, requestId:string,fingerprint:string) {
  const total=lines.reduce((sum,line)=>sum+line.price*line.quantity,0);
  return (await one<Order>(tx,"INSERT INTO orders(token,request_id,fingerprint,name,contact_type,contact,total,status,created_at,items) VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING *",
    secret(),requestId,fingerprint,customer.name,customer.contact_type,customer.contact,total,"Новый",now(),JSON.stringify(lines)))!;
}
export async function checkout(data:Input,fingerprint:string,customerId?:number) {
  const customer=contact(data), requestId=uuid(data.request_id);
  if (!Array.isArray(data.items)||!data.items.length||data.items.length>100) throw new Problem("В заказе может быть от 1 до 100 разных товаров.");
  const supplied=data.items.map(value=>{
    const item=object(value);
    return {id:integer(item.id,"Товар"),quantity:integer(item.quantity,"Количество",999),price:integer(item.price,"Цена",MAX_PRICE)};
  });
  if (new Set(supplied.map(item=>item.id)).size!==supplied.length) throw new Problem("Позиции корзины повторяются.");
  const {transaction}=await store();
  return transaction(async tx=>{
    const existing=await one<Order>(tx,"SELECT * FROM orders WHERE request_id=?",requestId);
    if (existing) {
      if (existing.fingerprint!==fingerprint) throw new Problem("Обновите страницу и повторите оформление.",409);
      return serialize(existing,false,true);
    }
    const lines:Line[]=[], unsupported:number[]=[];
    for (const item of supplied) {
      const product=await one<Product>(tx,"SELECT * FROM products WHERE id=? AND published=1",item.id);
      if (!product) unsupported.push(item.id);
      else lines.push({id:item.id,sku:product.sku,name:product.name,quantity:item.quantity,price:product.price});
    }
    if (unsupported.length) throw new Problem("Некоторые товары сняты с витрины.",409,{code:"unavailable",ids:unsupported});
    if (lines.some((line,index)=>line.price!==supplied[index].price)) {
      throw new Problem("Цена изменилась. Подтвердите новый итог.",409,{code:"price_changed",items:lines,total:lines.reduce((sum,line)=>sum+line.price*line.quantity,0)});
    }
    const order=await insertOrder(tx,lines,customer,requestId,fingerprint);
    if(customerId!==undefined) await tx.run("INSERT INTO customer_orders(order_id,customer_id) VALUES(?,?)",order.id,customerId);
    return serialize(order,false,true);
  });
}
export async function orderDetail(value:number|string,staff:boolean,includeSource=staff) {
  const {db}=await store();
  const order=await findOrder(db,value);
  const discussion=await db.all<Message>("SELECT id,role,text,created_at FROM discussions WHERE order_id=? ORDER BY id DESC LIMIT 200",order.id);
  const info={...serialize(order,staff),discussion:discussion.reverse()};
  if (!staff || !includeSource) return info;
  const imported=await one<{source:string;messages:string}>(db,"SELECT source,messages FROM chat_imports WHERE order_id=?",order.id);
  return {...info,imported:imported?{source:imported.source,messages:JSON.parse(imported.messages) as SourceMessage[]}:null};
}
export async function changeStatus(id:number,value:unknown) {
  const {transaction}=await store();
  return transaction(async tx=>{
    const order=await findOrder(tx,id);
    const next=({"Новый":"В работе","В работе":"Выполнен"} as Partial<Record<OrderStatus,OrderStatus>>)[order.status];
    if (value!==order.status&&(value!==next||!next)) throw new Problem("Статус можно менять только по порядку.",409);
    await tx.run("UPDATE orders SET status=? WHERE id=?",String(value),id);
    return serialize({...order,status:value as OrderStatus},true);
  });
}
export async function postMessage(value:number|string,role:Message["role"],data:Input) {
  const message=text(data.text,"Сообщение",2000),requestId=uuid(data.request_id);
  const {transaction}=await store();
  return transaction(async tx=>{
    const order=await findOrder(tx,value);
    const timestamp=now();
    const recent=await one<{total:number}>(tx,"SELECT COUNT(*) AS total FROM discussions WHERE order_id=? AND role=? AND created_at>?",order.id,role,new Date(Date.now()-60000).toISOString());
    const saved=await one<Message>(tx,"SELECT id,role,text,created_at FROM discussions WHERE order_id=? AND role=? AND request_id=?",order.id,role,requestId);
    if (saved) return saved;
    if (Number(recent?.total)>=12) throw new Problem("Слишком много сообщений. Подождите минуту.",429);
    return (await one<Message>(tx,"INSERT INTO discussions(order_id,role,text,created_at,request_id) VALUES(?,?,?,?,?) RETURNING id,role,text,created_at",order.id,role,message,timestamp,requestId))!;
  });
}
export async function importOrder(data:Input) {
  const customer=contact(data);
  if (!Array.isArray(data.messages)||!data.messages.length||data.messages.length>40) throw new Problem("Выберите от 1 до 40 сообщений.");
  const messages=data.messages.map(row=>{
    const item=object(row);
    return {id:text(item.id,"Номер сообщения",128),author:typeof item.author==="string"?item.author.trim().slice(0,150):"",time:typeof item.time==="string"?item.time.trim().slice(0,60):"",text:text(item.text,"Текст сообщения",4000)};
  });
  if (new Set(messages.map(m=>m.id)).size!==messages.length) throw new Problem("Сообщения повторяются.");
  if (!["Telegram","WhatsApp","Вставленный текст"].includes(String(data.source))) throw new Problem("Укажите источник.");
  if (!Array.isArray(data.items)||!data.items.length||data.items.length>50) throw new Problem("Добавьте от 1 до 50 позиций.");
  const lines=data.items.map((row,index)=>{
    const item=object(row);
    return {id:-(index+1),sku:"",name:text(item.name,"Товар",160),quantity:integer(item.quantity,"Количество",999),price:integer(item.price,"Согласованная цена",MAX_PRICE)};
  });
  const key=digest(JSON.stringify([data.source,messages.map(({id,text,author,time})=>[id,text,author,time]).sort()]));
  const {transaction}=await store();
  return transaction(async tx=>{
    const previous=await one<{order_id:number}>(tx,"SELECT order_id FROM chat_imports WHERE digest=?",key);
    if (previous) return {order:serialize(await findOrder(tx,previous.order_id),true),duplicate:true};
    const order=await insertOrder(tx,lines,customer,randomUUID(),"import");
    await tx.run("INSERT INTO chat_imports(digest,order_id,source,messages) VALUES(?,?,?,?)",key,order.id,String(data.source),JSON.stringify(messages));
    return {order:serialize(order,true),duplicate:false};
  });
}
