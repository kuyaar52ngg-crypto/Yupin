import {DatabaseSync,type SQLInputValue} from "node:sqlite";
import {existsSync} from "node:fs";
import {one,store} from "../src/lib/db";

const definitions=[
  {from:"shop_product",to:"products",source:"id,sku,name,price,description,category,published,updated_at",target:"id,sku,name,price,description,category,published,version"},
  {from:"shop_photo",to:"photos",source:"id,product_id,owner_id,position,full,thumb,created_at",target:"id,product_id,owner,position,\"full\",thumb,created_at"},
  {from:"shop_order",to:"orders",source:"id,token,request_id,session_fingerprint,name,contact_type,contact,total,status,created_at,items",target:"id,token,request_id,fingerprint,name,contact_type,contact,total,status,created_at,items"},
] as const;
function oldUUID(value:string) {return /^[\da-f]{32}$/i.test(value)?value.replace(/^(........)(....)(....)(....)(............)$/,"$1-$2-$3-$4-$5"):value;}
function oldDate(value:string) {return new Date(value.replace(" ","T")+(value.endsWith("Z")?"":"Z")).toISOString();}
async function migrate() {
  const args=process.argv.slice(2);
  const auto=args.includes("--if-empty");
  const filename=args.find(value=>!value.startsWith("--"))??".local/shop.sqlite3";
  if(!existsSync(filename)) {
    if(auto)return;
    throw new Error("Исходная SQLite не найдена.");
  }
  const source=new DatabaseSync(filename,{readOnly:true,timeout:5000});
  const {transaction}=await store();
  try {
    if(!source.prepare("SELECT name FROM sqlite_master WHERE name='shop_product'").get()){
      if(auto)return;
      throw new Error("В файле нет таблиц Yupin для Django.");
    }
    source.exec("BEGIN");
    await transaction(async tx=>{
      if(await one(tx,"SELECT id FROM products LIMIT 1")||await one(tx,"SELECT id FROM orders LIMIT 1")||await one(tx,"SELECT key FROM settings WHERE key=?","legacy_migrated")){
        if(auto)return;
        throw new Error("Целевая база уже содержит заказы или каталог.");
      }
      for(const table of definitions){
        const rows=source.prepare(`SELECT ${table.source} FROM ${table.from} ORDER BY id`).all();
        for(const row of rows){
          if(table.to==="photos"){
            if(!row.product_id)continue;
            row.id=oldUUID(String(row.id));row.owner_id=null;row.created_at=oldDate(String(row.created_at));
          }
          if(table.to==="orders"){row.request_id=oldUUID(String(row.request_id));row.created_at=oldDate(String(row.created_at));}
          const values=table.source.split(",").map(key=>row[key] as SQLInputValue);
          await tx.run(`INSERT INTO ${table.to}(${table.target}) VALUES(${values.map(()=>"?").join(",")})`,...values);
        }
      }
      if(process.env.DATABASE_URL){
        for(const table of ["products","orders"]){
          await tx.all(`SELECT setval(pg_get_serial_sequence('${table}','id'),COALESCE(MAX(id),1),COUNT(*)>0) FROM ${table}`);
        }
      }
      const staff=source.prepare("SELECT password FROM auth_user WHERE username=? AND is_staff=1 AND is_active=1").get(process.env.BUYER_USERNAME??"buyer");
      if(staff&&typeof staff.password==="string") await tx.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value","buyer_password",staff.password);
      await tx.run("INSERT INTO settings(key,value) VALUES(?,?)","legacy_migrated","1");
      console.log("Каталог, фото и заказы перенесены из Django.");
    });
  } finally {source.close();}
}
migrate().then(()=>process.exit(0),error=>{console.error(error instanceof Error?error.message:"Не удалось перенести базу.");process.exit(1);});
