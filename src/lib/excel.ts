import {randomUUID} from "node:crypto";
import {lookup} from "node:dns/promises";
import {request} from "node:https";
import ipaddr from "ipaddr.js";
import ExcelJS from "exceljs";
import readExcel from "read-excel-file/node";
import yauzl from "yauzl";
import {normalize,insertPhoto,type Product} from "./catalog";
import {now,one,store} from "./db";
import {integer,MAX_PHOTO,MAX_PRICE,Problem,skuValue,text,uuid} from "./validate";

const headers=["Артикул","Название","Цена","Описание","Ссылки на фото"];
const mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function excelTemplate() {
  const book=new ExcelJS.Workbook();
  const sheet=book.addWorksheet("Товары",{views:[{state:"frozen",ySplit:1}]});
  sheet.addRow(headers).font={bold:true};
  [22,36,14,55,60].forEach((width,index)=>{sheet.getColumn(index+1).width=width;});
  const buffer=await book.xlsx.writeBuffer();
  return new Response(new Uint8Array(buffer),{headers:{"Content-Type":mime,"Content-Disposition":'attachment; filename="yupin-template.xlsx"',"Cache-Control":"no-store"}});
}

function safeZip(buffer:Buffer) {
  return new Promise<void>((resolve,reject)=>{
    yauzl.fromBuffer(buffer,{lazyEntries:true},(error,zip)=>{
      if (error||!zip) {reject(error);return;}
      if (zip.entryCount>160) {zip.close();reject(new Error("Too many entries"));return;}
      let size=0;
      zip.on("error",reject);
      zip.on("end",resolve);
      zip.on("entry",entry=>{
        size+=entry.uncompressedSize;
        if(size>12*1024*1024) {zip.close();reject(new Error("Archive too large"));return;}
        zip.readEntry();
      });
      zip.readEntry();
    });
  });
}

function publicAddress(address:string) {
  try {return ipaddr.process(address).range()==="unicast";} catch {return false;}
}

async function fetchPhoto(value:string,deadline:number) {
  try {
    const url=new URL(value);
    if (url.protocol!=="https:"||url.username||url.password||(url.port&&url.port!=="443")) throw new Error();
    const hostname=url.hostname.replace(/^\[|\]$/g,"");
    const timeout=Math.min(5000,deadline-Date.now());
    if(timeout<=0) throw new Error();
    let dnsTimer:ReturnType<typeof setTimeout>|undefined;
    const addresses=await Promise.race([
      lookup(hostname,{all:true}),
      new Promise<never>((_,reject)=>{dnsTimer=setTimeout(()=>reject(new Error("DNS timeout")),timeout);}),
    ]).finally(()=>clearTimeout(dnsTimer));
    if (!addresses.length||addresses.some(candidate=>!publicAddress(candidate.address))) throw new Error();
    const chosen=addresses[0];
    return await new Promise<Buffer>((resolve,reject)=>{
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),Math.min(timeout,Math.max(1,deadline-Date.now())));
      const fail=(error:Error)=>{clearTimeout(timer);reject(error);};
      const req=request(url,{signal:controller.signal,family:chosen.family,lookup:(_host,_options,callback)=>callback(null,chosen.address,chosen.family)},response=>{
        if (response.statusCode!==200||Number(response.headers["content-length"])>MAX_PHOTO) {response.destroy();fail(new Error("Image unavailable"));return;}
        let size=0;
        const chunks:Buffer[]=[];
        response.on("data",(chunk:Buffer)=>{
          size+=chunk.length;
          if(size>MAX_PHOTO) {response.destroy();fail(new Error("Image too large"));return;}
          chunks.push(chunk);
        });
        response.on("error",fail);
        response.on("end",()=>{clearTimeout(timer);resolve(Buffer.concat(chunks));});
      });
      req.on("error",fail);
      req.end();
    });
  } catch {throw new Problem("Не удалось загрузить фото по прямой публичной HTTPS-ссылке.");}
}

interface PreviewRow {
  row:number; sku:string; name:string; price:number|string; action:"create"|"update"|"error"; error:string;
  description:string; version:string|null; photo_ids:string[];
}
const display=(row:PreviewRow)=>({row:row.row,sku:row.sku,name:row.name,price:row.price,action:row.action,error:row.error});
const cell=(value:unknown)=>typeof value==="string"||typeof value==="number"?String(value).trim():"";

export async function excelPreview(buffer:Buffer,owner:string) {
  let workbook:Awaited<ReturnType<typeof readExcel>>;
  try {await safeZip(buffer);workbook=await readExcel(buffer);}
  catch {throw new Problem("Не удалось прочитать книгу Excel. Используйте шаблон XLSX.");}
  const sheet=workbook.find(item=>headers.every((heading,index)=>cell(item.data[0]?.[index])===heading))?.data;
  if (!sheet) throw new Problem("В книге Excel нет таблицы с нужными заголовками. Используйте шаблон XLSX.");
  if (sheet.length>201) throw new Problem("В файле может быть до 200 строк с товарами.");
  const {db,transaction}=await store();
  const rows:PreviewRow[]=[], seen=new Set<string>(), deadline=Date.now()+17000;
  let downloaded=0;
  for (let number=2;number<=sheet.length;number++) {
    const record=sheet[number-1];
    const [sku,name,price,description,links]=headers.map((_,index)=>cell(record?.[index]));
    if (![sku,name,price,description,links].some(Boolean)) continue;
    const row:PreviewRow={row:number,sku,name,price,description,action:"create",error:"",version:null,photo_ids:[]};
    try {
      row.sku=skuValue(sku);row.name=text(name,"Название",160);row.description=text(description,"Описание",5000);
      row.price=integer(/^\d{1,8}$/.test(price)?Number(price):null,"Цена",MAX_PRICE);
      if(seen.has(row.sku)) throw new Problem("Артикул повторяется в файле.");
      seen.add(row.sku);
      const product=await one<Product>(db,"SELECT * FROM products WHERE sku=?",row.sku);
      row.action=product?"update":"create";row.version=product?.version??null;
      const urls=links.split(/[,;\n]+/).map(url=>url.trim()).filter(Boolean);
      if (urls.length>12||downloaded+urls.length>24) throw new Problem("До 12 фото на товар и 24 на книгу.");
      downloaded+=urls.length;
      const photos:Awaited<ReturnType<typeof normalize>>[]=[];
      for(const url of urls) photos.push(await normalize(await fetchPhoto(url,deadline)));
      row.photo_ids=await transaction(async tx=>{
        const ids:string[]=[];
        for(const image of photos) ids.push((await insertPhoto(tx,image,owner)).id);
        return ids;
      });
    } catch(error) {if (!(error instanceof Problem)) throw error; row.action="error";row.error=error.message;}
    rows.push(row);
  }
  if(!rows.length) throw new Problem("В файле нет товаров.");
  const token=randomUUID();
  await transaction(async tx=>{
    await tx.run("DELETE FROM excel_batches WHERE created_at<?",new Date(Date.now()-172800000).toISOString());
    await tx.run("INSERT INTO excel_batches(id,owner,created_at,rows) VALUES(?,?,?,?)",token,owner,now(),JSON.stringify(rows));
  });
  return {token,rows:rows.map(display)};
}

export async function excelConfirm(value:unknown,owner:string) {
  const token=uuid(value);
  const {transaction}=await store();
  return transaction(async tx=>{
    const data=await one<{created_at:string;rows:string;result:string|null}>(tx,"SELECT created_at,rows,result FROM excel_batches WHERE id=? AND owner=?",token,owner);
    if(!data||Date.now()-Date.parse(data.created_at)>3600000) throw new Problem("Предпросмотр устарел.",409);
    if(data.result) return JSON.parse(data.result) as {created:number;updated:number;errors:number};
    const result={created:0,updated:0,errors:0};
    for(const row of JSON.parse(data.rows) as PreviewRow[]) {
      if(row.action==="error"){result.errors++;continue;}
      const product=await one<Product>(tx,"SELECT * FROM products WHERE sku=?",row.sku);
      if((product?.version??null)!==row.version) throw new Problem("Каталог изменился. Обновите предпросмотр.",409);
      const version=now()+":"+randomUUID();
      let id=product?.id;
      if(id) {
        await tx.run("UPDATE products SET name=?,price=?,description=?,version=? WHERE id=?",row.name,row.price,row.description,version,id);
        result.updated++;
      } else {
        id=(await one<{id:number}>(tx,"INSERT INTO products(sku,name,price,description,version) VALUES(?,?,?,?,?) RETURNING id",row.sku,row.name,row.price,row.description,version))!.id;
        result.created++;
      }
      if(row.photo_ids.length) {
        await tx.run("DELETE FROM photos WHERE product_id=?",id);
        for(const [position,idPhoto] of row.photo_ids.entries()) {
          if(await tx.run("UPDATE photos SET product_id=?,position=? WHERE id=? AND owner=? AND product_id IS NULL",id,position,idPhoto,owner)!==1) throw new Problem("Фото изменились. Обновите предпросмотр.",409);
        }
      }
    }
    await tx.run("UPDATE excel_batches SET result=? WHERE id=?",JSON.stringify(result),token);
    return result;
  });
}
