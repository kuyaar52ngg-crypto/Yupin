import {randomBytes,randomUUID} from "node:crypto";
import {chmodSync, existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {insertPhoto,normalize} from "../src/lib/catalog";
import {passwordHash} from "../src/lib/auth";
import {one,now,store} from "../src/lib/db";

interface Demo {
  sku:string; name:string; price:number; description:string; category:string;
  photos?:string[]; image?:string;
}
async function seed() {
  const catalog=JSON.parse(readFileSync("demo/catalog.json","utf8")) as Demo[];
  const {db,transaction}=await store();
  const count=await one(db,"SELECT id FROM products LIMIT 1");
  if(!count){
    const prepared:{item:Demo;images:Awaited<ReturnType<typeof normalize>>[]}[]=[];
    for(const item of catalog.slice().reverse()){
      const images=[];
      for(const source of item.photos??[item.image!]) images.push(await normalize(readFileSync(source)));
      prepared.push({item,images});
    }
    await transaction(async tx=>{
      if(await one(tx,"SELECT id FROM products LIMIT 1")) return;
      for(const {item,images} of prepared){
        const row=(await one<{id:number}>(tx,"INSERT INTO products(sku,name,price,description,category,published,version) VALUES(?,?,?,?,?,?,?) RETURNING id",item.sku,item.name,item.price,item.description,item.category,1,now()+":"+randomUUID()))!;
        for(const [index,image] of images.entries()) await insertPhoto(tx,image,null,row.id,index);
      }
    });
    console.log("Демонстрационный каталог подготовлен.");
  }
  if (!process.env.DATABASE_URL&&!process.env.BUYER_PASSWORD) {
    const path=".local/buyer-password";
    mkdirSync(".local",{recursive:true,mode:0o700});
    if(!existsSync(path)) writeFileSync(path,randomBytes(18).toString("base64url")+"\n",{mode:0o600,flag:"wx"});
    chmodSync(path,0o600);
    const hash=passwordHash(readFileSync(path,"utf8").trim());
    await transaction(tx=>tx.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO NOTHING","buyer_password",hash));
    console.log("Локальный вход: buyer. Пароль хранится в .local/buyer-password.");
  }
}
seed().then(()=>process.exit(0),error=>{console.error(error instanceof Error?error.message:"Не удалось подготовить магазин.");process.exit(1);});
