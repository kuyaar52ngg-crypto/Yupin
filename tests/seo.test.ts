import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after,before,test} from "node:test";
import {renderToStaticMarkup} from "react-dom/server";
import {store} from "../src/lib/db";
import {initialHome,publicHome} from "../src/lib/home";
import {storefrontMetadata} from "../src/lib/seo";

// Only the server HTML matters here; the Node test runner does not bundle styles.
require.extensions[".css"]=()=>{};
const route=require("../src/app/[[...segments]]/page") as typeof import("../src/app/[[...segments]]/page");
const dir=mkdtempSync(join(tmpdir(),"yupin-seo-tests-"));
delete process.env.DATABASE_URL;
delete process.env.VERCEL;
delete process.env.VERCEL_ENV;
delete process.env.YUPIN_SITE_URL;
delete process.env.YUPIN_INDEXABLE;
process.env.YUPIN_SQLITE=join(dir,"test.sqlite3");
after(()=>rmSync(dir,{recursive:true,force:true}));
before(async()=>{
  const {transaction}=await store();
  await transaction(async db=>{
    for(let id=1;id<=10;id++){
      await db.run("INSERT INTO products(id,sku,name,price,description,category,published,version) VALUES(?,?,?,?,?,?,?,?)",
        id,"S-"+id,"Кеды №"+id,790,"Описание "+id,"Обувь",id===10?0:1,"1");
    }
  });
});
function props(page:string[]=[],query:Record<string,string>={}){
  return {params:Promise.resolve({segments:page}),searchParams:Promise.resolve(query)};
}
async function html(page:string[]=[],query:Record<string,string>={}){
  return renderToStaticMarkup(await route.default(props(page,query)));
}

test("без JavaScript: каталог, рубрика, пагинация и товар отдают H1 и содержимое",async()=>{
  const home=await html(),catalog=await html([],{page:"1"}),category=await html([],{category:"Обувь"});
  const second=await html([],{page:"2"}),product=await html(["product","1"]);
  for(const body of [home,catalog,category,second,product]){
    assert.equal(body.match(/<h1\b/g)?.length,1);
    assert.ok(!body.includes("Загружаем магазин")&&!body.includes("Кеды №10"));
  }
  assert.equal(catalog.match(/class="product-card"/g)?.length,8);
  assert.ok(catalog.includes("Кеды №9")&&catalog.includes('href="/?page=2#catalog"'));
  assert.match(category,/<h1[^>]*>Обувь<\/h1>/);
  assert.ok(second.includes("Кеды №1")&&second.includes('href="/product/1"'));
  assert.ok(product.includes("Кеды №1")&&product.includes("790")&&product.includes("Описание 1"));
});

test("скрытый, отсутствующий или некорректный товар: настоящий notFound, не пустая карточка",async()=>{
  for(const id of ["10","99","xxx","0","1e0","9007199254740993"]){
    await assert.rejects(()=>html(["product",id]),{digest:"NEXT_HTTP_ERROR_FALLBACK;404"});
  }
});

const origin="https://shop.yupin.ru";
async function meta(path:string[]=[],query:Record<string,string>={}){
  return route.generateMetadata(props(path,query));
}

test("индексация только при явном разрешении и HTTPS-домене; приватные страницы и поиск всегда закрыты",async()=>{
  assert.deepEqual((await meta()).robots,{index:false,follow:false});
  process.env.YUPIN_SITE_URL=origin;
  assert.deepEqual((await meta()).robots,{index:false,follow:false});
  process.env.YUPIN_INDEXABLE="true";
  for(const url of ["","http://shop.yupin.ru","https://localhost","https://127.0.0.1","https://a.local",
    "https://shop.yupin.ru/path","https://user@shop.yupin.ru","https://shop.yupin.ru?key=1"]){
    process.env.YUPIN_SITE_URL=url;
    assert.deepEqual((await meta()).robots,{index:false,follow:false});
  }
  process.env.YUPIN_SITE_URL=origin;
  assert.deepEqual((await meta()).robots,{index:true,follow:true});
  const marker="DO_NOT_INCLUDE_42";
  const restricted=[
    await meta([],{q:marker}),await meta([],{category:marker}),await meta([],{page:"55"}),
    await meta(["product","1"],{q:marker}),await meta(["cart"]),await meta(["login"]),
    await meta(["account"]),await meta(["buyer","preview"]),await meta(["track",marker]),await meta(["request",marker]),
  ];
  for(const data of restricted){
    assert.deepEqual(data.robots,{index:false,follow:false});
    assert.ok(!JSON.stringify(data).includes(marker));
    assert.ok(!data.alternates&&!data.openGraph);
  }
});

test("публичные страницы: уникальные метаданные и канонические адреса без фрагментов",async()=>{
  process.env.YUPIN_SITE_URL=origin;
  process.env.YUPIN_INDEXABLE="true";
  const category=new URLSearchParams({category:"Обувь"}).toString();
  const pages=[
    [await meta(),"/"],[await meta([],{page:"1"}),"/?page=1"],[await meta([],{page:"2"}),"/?page=2"],
    [await meta([],{category:"Обувь"}),"/?"+category],
    [await meta([],{category:"Обувь",page:"2"}),"/?page=2&"+category],
    [await meta(["product","1"]),"/product/1"],
  ] as const;
  for(const [data,path] of pages){
    assert.equal(data.alternates?.canonical,origin+path);
    assert.equal(data.openGraph?.url,origin+path);
    assert.ok(data.title && data.description);
    assert.deepEqual(data.robots,{index:true,follow:true});
  }
  assert.equal(new Set(pages.map(([data])=>data.title)).size,pages.length);
  assert.equal(new Set(pages.map(([data])=>data.description)).size,pages.length);
});

test("Open Graph: карта без отдельного изображения, фото только с видимой обложки",async()=>{
  process.env.YUPIN_SITE_URL=origin;
  process.env.YUPIN_INDEXABLE="true";
  const home=await meta();
  assert.ok(home.openGraph);
  assert.equal(home.openGraph.images,undefined);
  const image="/api/storefront/images/00000000-0000-0000-0000-000000000001";
  const custom={...initialHome,slides:[{image,alt:"Снимок",position:50}]};
  assert.deepEqual(storefrontMetadata(publicHome(custom),{},{}).openGraph?.images,[origin+image]);
  const hidden={...custom,sections:custom.sections.map(s=>s.kind==="hero"?{...s,visible:false}:s)};
  assert.equal(storefrontMetadata(publicHome(hidden),{},{}).openGraph?.images,undefined);
});

test("JSON-LD: публичные данные Product/Offer и BreadcrumbList без исполнимой разметки",async()=>{
  process.env.YUPIN_SITE_URL=origin;
  process.env.YUPIN_INDEXABLE="true";
  const dangerous="</script><script>INJECTED</script>";
  const {transaction}=await store();
  await transaction(tx=>tx.run("UPDATE products SET description=? WHERE id=2",dangerous));
  const body=await html(["product","2"]);
  const ld=body.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
  assert.ok(ld);
  assert.ok(!body.includes(dangerous));
  const graph=JSON.parse(ld[1])["@graph"];
  const product=graph.find((entry:Record<string,string>)=>entry["@type"]==="Product");
  assert.equal(product.description,dangerous);
  assert.equal(product.sku,"S-2");
  assert.equal(product.name,"Кеды №2");
  assert.deepEqual(product.offers,{"@type":"Offer",price:790,priceCurrency:"RUB",url:origin+"/product/2"});
  const trail=graph.find((entry:Record<string,string>)=>entry["@type"]==="BreadcrumbList");
  assert.equal(trail.itemListElement.at(-1).name,product.name);
  assert.ok(!(await html([],{q:"Кеды"})).includes("application/ld+json"));
});

test("robots разрешает чтение noindex; sitemap содержит лишь открытые URL и все страницы рубрик",async()=>{
  delete process.env.YUPIN_INDEXABLE;
  const {default:robots}=await import("../src/app/robots");
  const {default:sitemap}=await import("../src/app/sitemap");
  assert.deepEqual(robots().rules,{userAgent:"*",allow:"/"});
  assert.equal(robots().sitemap,undefined);
  assert.deepEqual(await sitemap(),[]);
  process.env.YUPIN_SITE_URL=origin;
  process.env.YUPIN_INDEXABLE="true";
  assert.equal(robots().sitemap,origin+"/sitemap.xml");
  const category=new URLSearchParams({category:"Обувь"}).toString();
  const entries=(await sitemap()).map(entry=>entry.url);
  assert.deepEqual(entries.sort(),[
    "/","/?page=1","/?page=2","/?"+category,"/?page=2&amp;"+category,
    ...Array.from({length:9},(_,i)=>"/product/"+(i+1)),
  ].map(path=>origin+path).sort());
  process.env.VERCEL_ENV="preview";
  assert.deepEqual(await sitemap(),[]);
  delete process.env.VERCEL_ENV;
});

test("из заказа покупателя ссылка ведёт к товарам, а не к рубрикам на главной",async t=>{
  // Unlike Next, renderToStaticMarkup does not wait for a next/dynamic import.
  const order=await t.waitFor(async()=>{
    const body=await html(["track","test-order"]);
    assert.match(body,/<h1[^>]*>Отслеживание заказа<\/h1>/);
    return body;
  });
  assert.equal(order.match(/<a [^>]*href="([^"]+)"[^>]*>(?:<[^>]+>)*В каталог<\/a>/)?.[1],"/?page=1#catalog");
});

test("заявка по ссылке отрисовывается на сервере после загрузки своего модуля",async t=>{
  await t.waitFor(async()=>{
    const body=await html(["request"]);
    assert.match(body,/<h1[^>]*>Заказать по ссылке<\/h1>/);
    assert.match(body,/<form\b/);
  });
});

test("сбой каталога: закрытые метаданные и ошибка страницы вместо пустого каталога или 404",async()=>{
  process.env.YUPIN_SITE_URL=origin;
  process.env.YUPIN_INDEXABLE="true";
  await assert.rejects(()=>meta(["product","99"]),{digest:"NEXT_HTTP_ERROR_FALLBACK;404"});
  const {transaction}=await store();
  await transaction(tx=>tx.run("ALTER TABLE photos RENAME TO photos_offline"));
  try {
    for(const path of [[],["product","1"]]){
      const query={page:"1"};
      const data=await meta(path,query);
      assert.deepEqual(data.robots,{index:false,follow:false});
      assert.ok(!data.alternates&&!data.openGraph);
      assert.doesNotMatch(JSON.stringify(data),/sqlite|photos|no such table/i);
      await assert.rejects(()=>html(path,query),/no such table/i);
    }
  } finally {
    await transaction(tx=>tx.run("ALTER TABLE photos_offline RENAME TO photos"));
  }
});
