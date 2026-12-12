import {randomBytes,randomUUID} from "node:crypto";
import {chmodSync, existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {insertPhoto,normalize} from "../src/lib/catalog";
import {collections} from "../src/lib/collections";
import {passwordHash} from "../src/lib/auth";
import {one,now,store} from "../src/lib/db";

interface Demo {
  sku:string; name:string; price:number; description:string; category:string;
  photos?:string[]; image?:string;
}
async function seed() {
  const catalog=JSON.parse(readFileSync("demo/catalog.json","utf8")) as Demo[];
  const {db,transaction}=await store();
  const demoKey = "assortment_demo_v1";
  const expanded: Demo[] = [
    {sku:"DEMO-CLOTHING", name:"Куртка на молнии", category:"Одежда", price:3290, description:"Куртка свободного кроя на каждый день."},
    {sku:"DEMO-SHOES", name:"Повседневные кеды", category:"Обувь", price:2790, description:"Кеды на шнуровке с плоской подошвой."},
    {sku:"DEMO-ELECTRONICS", name:"Накладные наушники", category:"Электроника", price:2590, description:"Наушники с мягкими полноразмерными амбушюрами."},
    {sku:"DEMO-ACCESSORIES", name:"Наручные часы", category:"Аксессуары", price:1690, description:"Часы с лаконичным круглым циферблатом."},
    {sku:"DEMO-HOME", name:"Декоративная подушка", category:"Для дома", price:1190, description:"Подушка для дивана или кресла. На фото показан пример в интерьере."},
    {sku:"DEMO-BEAUTY", name:"Сыворотка для лица", category:"Красота и уход", price:890, description:"Демонстрационный образец сыворотки во флаконе."},
    {sku:"DEMO-SPORT", name:"Тренировочная штанга", category:"Спорт", price:4790, description:"Штанга для силовых упражнений. На фото показан пример использования."},
    {sku:"DEMO-KIDS", name:"Набор детских игрушек", category:"Детские товары", price:1390, description:"Игрушки для сюжетных игр. На фото показан пример в детской."},
  ].map(item => ({...item, image:`public${collections[item.category]}`}));

  const empty = !(await one(db,"SELECT id FROM products LIMIT 1"));
  const addExpansion = (empty || !process.env.DATABASE_URL) &&
    !(await one(db,"SELECT key FROM settings WHERE key=?",demoKey));
  if(empty || addExpansion){
    const prepare = async (items:Demo[]) => Promise.all(items.map(async item => ({
      item,
      images: await Promise.all((item.photos ?? [item.image!]).map(source => normalize(readFileSync(source)))),
    })));
    const base = empty ? await prepare(catalog.slice().reverse()) : [];
    const assortment = addExpansion ? await prepare(expanded.slice().reverse()) : [];
    await transaction(async tx=>{
      async function insert({item,images}: (typeof base)[number]){
        const row = await one<{id:number}>(tx,"INSERT INTO products(sku,name,price,description,category,published,version) VALUES(?,?,?,?,?,?,?) ON CONFLICT(sku) DO NOTHING RETURNING id",item.sku,item.name,item.price,item.description,item.category,1,now()+":"+randomUUID());
        if(row) for(const [index,image] of images.entries()) await insertPhoto(tx,image,null,row.id,index);
      }
      const stillEmpty = empty && !(await one(tx,"SELECT id FROM products LIMIT 1"));
      if(stillEmpty) for(const item of base) await insert(item);
      if(addExpansion && (stillEmpty || !process.env.DATABASE_URL) &&
        !(await one(tx,"SELECT key FROM settings WHERE key=?",demoKey))){
        for(const item of assortment) await insert(item);
        await tx.run("INSERT INTO settings(key,value) VALUES(?,?)",demoKey,"1");
      }
    });
    console.log("Демонстрационный каталог подготовлен.");
  }
  if (!process.env.DATABASE_URL && !process.env.SUPERADMIN_PASSWORD) {
    const file = ".local/superadmin-password";
    mkdirSync(".local",{recursive:true,mode:0o700});
    if (!existsSync(file)) writeFileSync(file,randomBytes(18).toString("base64url")+"\n",{mode:0o600,flag:"wx"});
    chmodSync(file,0o600);
    const hash = passwordHash(readFileSync(file,"utf8").trim());
    await transaction(tx=>tx.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO NOTHING","superadmin_password",hash));
    console.log("Пароль суперадмина хранится в .local/superadmin-password.");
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
