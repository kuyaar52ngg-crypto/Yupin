import {randomUUID} from "node:crypto";
import {categoryNames} from "./categories";
import {one, now, store, type DB} from "./db";
import {integer, MAX_PHOTO, MAX_PRICE, Problem, skuValue, text, uuid, type Input} from "./validate";

export interface Product {id:number; sku:string; name:string; description:string; category:string; price:number; published:number; version:string}
export interface Photo {id:string; url:string; thumbnail:string}
export function photo(id:string):Photo {return {id,url:`/media/${id}/full`,thumbnail:`/media/${id}/thumb`};}
export async function normalize(buffer:Buffer) {
  if (buffer.length>MAX_PHOTO) throw new Problem("Выберите изображение до 3 МБ.");
  const {default:sharp} = await import("sharp");
  try {
    const input = sharp(buffer,{limitInputPixels:20_000_000});
    if (!["jpeg","png","webp"].includes((await input.metadata()).format ?? "")) throw new Error();
    const [full,thumb] = await Promise.all([1400,400].map(size => input.clone().rotate().resize(size,size,{fit:"inside",withoutEnlargement:true}).webp({quality:82}).toBuffer()));
    return {full,thumb};
  } catch {throw new Problem("Файл должен быть изображением JPG, PNG или WebP до 20 Мп.");}
}

export async function insertPhoto(db:DB, buffer:{full:Buffer;thumb:Buffer}, owner:string|null, product:number|null=null, position=0) {
  const id = randomUUID();
  await db.run("INSERT INTO photos(id,product_id,owner,position,\"full\",thumb,created_at) VALUES(?,?,?,?,?,?,?)",id,product,owner,position,buffer.full,buffer.thumb,now());
  return photo(id);
}
export async function upload(buffer:Buffer, owner:string) {
  const normalized = await normalize(buffer);
  const {transaction} = await store();
  return await transaction(async tx => {
    await tx.run("DELETE FROM photos WHERE product_id IS NULL AND created_at<?",new Date(Date.now()-172800000).toISOString());
    return insertPhoto(tx,normalized,owner);
  });
}
export async function getMedia(id:string, variant:string, staff:boolean) {
  if (!["thumb","full"].includes(variant) || !/^[\da-f-]{36}$/i.test(id)) throw new Problem("Изображение не найдено.",404);
  const {db}=await store();
  const row=await one<{image:Uint8Array}>(db,`SELECT photos."${variant}" AS image FROM photos LEFT JOIN products ON products.id=photos.product_id WHERE photos.id=?${staff?"":" AND products.published=1"}`,id);
  if (!row) throw new Problem("Изображение не найдено.",404);
  return row.image;
}
async function serialize(db:DB, item:Product, detail:boolean) {
  const photos = (await db.all<{id:string}>(`SELECT id FROM photos WHERE product_id=? ORDER BY position,id${detail?"":" LIMIT 1"}`,item.id)).map(row=>photo(row.id));
  const {version:_,...product}=item;
  return {...product,published:!!product.published,thumbnail:photos[0]?.thumbnail ?? "",photos:detail?photos:[]};
}
export function pageInfo(value:string|null,total:number,size:number) {
  const pages=Math.max(1,Math.ceil(total/size));
  const requested=Number(value);
  return {pages,page:Number.isSafeInteger(requested)?Math.max(1,Math.min(requested,pages)):1,total};
}
export async function browse(query:URLSearchParams,staff:boolean,id?:number) {
  const {db}=await store();
  if (id!==undefined) {
    const product=await one<Product>(db,`SELECT * FROM products WHERE id=?${staff?"":" AND published=1"}`,id);
    if (!product) throw new Problem("Товар не найден.",404);
    return serialize(db,product,true);
  }
  // SQLite's built-in LOWER only folds ASCII, so use the same Unicode matching on both stores.
  const phrase=(query.get("q")??"").trim().toLocaleLowerCase("ru");
  const category=query.get("category");
  const published=staff?"":" WHERE published=1";
  if (phrase || category) {
    const candidates=await db.all<Pick<Product,"id"|"name"|"sku"|"category">>("SELECT id,name,sku,category FROM products"+published+" ORDER BY id DESC");
    const matches=candidates.filter(item=>(!category||item.category===category) && (!phrase||[item.name,item.sku,item.category].some(part=>part.toLocaleLowerCase("ru").includes(phrase))));
    const info=pageInfo(query.get("page"),matches.length,8);
    const results=await Promise.all(matches.slice((info.page-1)*8,info.page*8).map(item=>one<Product>(db,"SELECT * FROM products WHERE id=?",item.id)));
    return {...info,items:await Promise.all(results.filter(Boolean).filter(item=>staff||item.published).map(item=>serialize(db,item,false)))};
  }
  const count=await one<{total:number}>(db,"SELECT COUNT(*) AS total FROM products"+published);
  const info=pageInfo(query.get("page"),Number(count?.total??0),8);
  const rows=await db.all<Product>("SELECT * FROM products"+published+" ORDER BY id DESC LIMIT 8 OFFSET ?",(info.page-1)*8);
  return {...info,items:await Promise.all(rows.map(item=>serialize(db,item,false)))};
}
export async function saveProduct(data:Input,owner:string,id?:number) {
  const sku=skuValue(data.sku), name=text(data.name,"Название",160);
  const description=text(data.description,"Описание",5000),price=integer(data.price,"Цена",MAX_PRICE);
  if (typeof data.published!=="boolean") throw new Problem("Укажите видимость товара.");
  const published=Number(data.published);
  if (!Array.isArray(data.photo_ids)||data.photo_ids.length>12) throw new Problem("Можно добавить до 12 фотографий.");
  const ids=data.photo_ids.map(uuid);
  if (new Set(ids).size!==ids.length || (published&&!ids.length)) throw new Problem("Для публикации нужна фотография. Проверьте также, что фото не повторяются.");
  const {transaction}=await store();
  return transaction(async tx => {
    const current = id ? await one<Pick<Product,"category">>(tx,"SELECT category FROM products WHERE id=?",id) : undefined;
    if (id && !current) throw new Problem("Товар не найден.",404);
    const category = data.category === undefined ? current?.category ?? "" : data.category;
    if (typeof category !== "string" || (category && category !== current?.category && !(await categoryNames(tx)).includes(category))) {
      throw new Problem("Выберите существующую рубрику.");
    }
    const existing=await one<{id:number}>(tx,"SELECT id FROM products WHERE sku=?",sku);
    if (existing && existing.id!==id) throw new Problem("Товар с таким артикулом уже существует.",409);
    for (const key of ids) {
      const row=await one<{product_id:number|null;owner:string|null}>(tx,"SELECT product_id,owner FROM photos WHERE id=?",key);
      if (!row || !((row.product_id===null&&row.owner===owner)||row.product_id===id)) throw new Problem("Фотографию нужно загрузить ещё раз.");
    }
    const version=now()+":"+randomUUID();
    if (id) await tx.run("UPDATE products SET sku=?,name=?,price=?,description=?,category=?,published=?,version=? WHERE id=?",sku,name,price,description,category,published,version,id);
    else id=(await one<{id:number}>(tx,"INSERT INTO products(sku,name,price,description,category,published,version) VALUES(?,?,?,?,?,?,?) RETURNING id",sku,name,price,description,category,published,version))!.id;
    const old=await tx.all<{id:string}>("SELECT id FROM photos WHERE product_id=?",id);
    for (const row of old) if (!ids.includes(row.id)) await tx.run("DELETE FROM photos WHERE id=?",row.id);
    for (const [position,key] of ids.entries()) await tx.run("UPDATE photos SET product_id=?,position=? WHERE id=?",id,position,key);
    return serialize(tx,(await one<Product>(tx,"SELECT * FROM products WHERE id=?",id))!,true);
  });
}
