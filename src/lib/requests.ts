import {randomUUID} from "node:crypto";
import {secret} from "./auth";
import {pageInfo} from "./catalog";
import {one,now,store,type DB} from "./db";
import {validateMarketUrl} from "./market-url";
import {findOrder,insertOrder,serialize,type Message} from "./orders";
import {contact,integer,MAX_PRICE,Problem,text,uuid,type Input} from "./validate";

type RequestRow = ReturnType<typeof contact> & {
  id:number; token:string; customer_id:number|null; url:string; title:string; description:string;
  color:string; size:string; quantity:number; notes:string; total:number|null;
  offer_version:number; order_id:number|null; created_at:string;
};

function summary(row:RequestRow,staff:boolean){
  return {id:row.id,title:row.title,created_at:row.created_at,total:row.total,
    ordered:row.order_id!==null,href:staff?`/buyer/requests/${row.id}/`:`/request/${row.token}/`};
}

async function findRequest(db:DB,key:number|string){
  const row=await one<RequestRow>(db,typeof key==="number"?
    "SELECT * FROM product_requests WHERE id=?":"SELECT * FROM product_requests WHERE token=?",key);
  if(!row)throw new Problem("Заявка не найдена.",404);
  return row;
}

function optional(value:unknown,label:string,limit:number){
  if(value===undefined||typeof value==="string"&&!value.trim())return "";
  return text(value,label,limit);
}

export async function createRequest(data:Input,customerId?:number){
  const customer=contact(data);
  const supplied=text(data.url,"Ссылка на товар",2048);
  let url:string;
  try{url=validateMarketUrl(supplied);}
  catch{throw new Problem("Укажите ссылку на товар с Taobao, Tmall, 1688, JD или Pinduoduo.");}
  const title=text(data.title,"Название",160);
  const description=optional(data.description,"Описание товара",2000);
  const color=optional(data.color,"Цвет",120),size=optional(data.size,"Размер",120);
  const quantity=integer(data.quantity,"Количество",999),notes=optional(data.notes,"Пожелания",2000);
  const {transaction}=await store();
  return transaction(async tx=>{
    const row=(await one<RequestRow>(tx,`INSERT INTO product_requests
      (token,customer_id,url,title,description,color,size,quantity,notes,name,contact_type,contact,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
      secret(),customerId??null,url,title,description,color,size,quantity,notes,
      customer.name,customer.contact_type,customer.contact,now()))!;
    return {request_url:summary(row,false).href};
  });
}

export async function requestList(query:URLSearchParams,customerId?:number){
  const {db}=await store();
  const staff=customerId===undefined;
  const where=staff?"":" WHERE customer_id=?";
  const owner=customerId===undefined?[]:[customerId];
  const count=await one<{total:number}>(db,"SELECT COUNT(*) AS total FROM product_requests"+where,...owner);
  const info=pageInfo(query.get("page"),Number(count?.total??0),12);
  const rows=await db.all<RequestRow>("SELECT * FROM product_requests"+where+" ORDER BY id DESC LIMIT 12 OFFSET ?",...owner,(info.page-1)*12);
  return {...info,items:rows.map(row=>summary(row,staff))};
}

export async function requestDetail(key:number|string){
  const {db}=await store();
  const row=await findRequest(db,key);
  const staff=typeof key==="number";
  const messages=await db.all<Message>(`SELECT id,role,text,created_at FROM request_messages
    WHERE product_request_id=? ORDER BY id DESC LIMIT 200`,row.id);
  const order=row.order_id===null?null:serialize(await findOrder(db,row.order_id),staff,true);
  return {...summary(row,staff),url:row.url,description:row.description,color:row.color,size:row.size,quantity:row.quantity,notes:row.notes,
    offer_version:row.offer_version,order:order?{id:order.id,number:order.number,tracking_url:order.tracking_url}:null,
    discussion:messages.reverse(),...(staff?{name:row.name,contact_type:row.contact_type,contact:row.contact}:{})};
}

export async function requestMessage(key:number|string,data:Input){
  const role=typeof key==="number"?"buyer":"customer";
  const message=text(data.text,"Сообщение",2000),requestId=uuid(data.request_id);
  const {transaction}=await store();
  return transaction(async tx=>{
    const row=await findRequest(tx,key);
    const previous=await one<Message>(tx,`SELECT id,role,text,created_at FROM request_messages
      WHERE product_request_id=? AND role=? AND request_id=?`,row.id,role,requestId);
    if(previous)return previous;
    const recent=await one<{total:number}>(tx,`SELECT COUNT(*) AS total FROM request_messages
      WHERE product_request_id=? AND role=? AND created_at>?`,row.id,role,new Date(Date.now()-60000).toISOString());
    if(Number(recent?.total)>=12)throw new Problem("Слишком много сообщений. Подождите минуту.",429);
    return (await one<Message>(tx,`INSERT INTO request_messages(product_request_id,role,text,created_at,request_id)
      VALUES(?,?,?,?,?) RETURNING id,role,text,created_at`,row.id,role,message,now(),requestId))!;
  });
}

export async function offerRequest(id:number,data:Input){
  const total=integer(data.total,"Итог с доставкой",MAX_PRICE);
  const {transaction}=await store();
  return transaction(async tx=>{
    const row=await findRequest(tx,id);
    if(row.order_id!==null)throw new Problem("Заявка уже оформлена в заказ.",409);
    const version=row.total===total?row.offer_version:row.offer_version+1;
    await tx.run("UPDATE product_requests SET total=?,offer_version=? WHERE id=?",total,version,id);
    return {total,offer_version:version};
  });
}

export async function confirmRequest(token:string,data:Input){
  const version=integer(data.offer_version,"Версия предложения");
  const {transaction}=await store();
  return transaction(async tx=>{
    const row=await findRequest(tx,token);
    if(row.total===null||version!==row.offer_version)throw new Problem("Итог изменился. Проверьте актуальное предложение.",409,{code:"offer_changed"});
    if(row.order_id!==null)return serialize(await findOrder(tx,row.order_id),false,true);
    const details=[row.color,row.size,`${row.quantity} шт.`].filter(Boolean).join(", ");
    const line={id:-row.id,sku:"",name:`${row.title} (${details})`,quantity:1,price:row.total};
    const order=await insertOrder(tx,[line],row,randomUUID(),"product-request");
    if(row.customer_id!==null)await tx.run("INSERT INTO customer_orders(order_id,customer_id) VALUES(?,?)",order.id,row.customer_id);
    await tx.run("UPDATE product_requests SET order_id=? WHERE id=?",order.id,row.id);
    return serialize(order,false,true);
  });
}
