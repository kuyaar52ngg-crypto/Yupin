import type {Metadata} from "next";
import {coverHeading,isMapCover,type Home} from "./home";
import {notFound} from "next/navigation";
import {Problem} from "./validate";
import {cache} from "react";
import {browse} from "./catalog";

export type PageQuery=Record<string,string|string[]|undefined>;
type Result=Awaited<ReturnType<typeof browse>>;
export type PublicSnapshot={
  catalog?:Extract<Result,{items:unknown[]}>;
  product?:Extract<Result,{id:number}>;
};

export function publicFilters(query:PageQuery) {
  const filters=new URLSearchParams();
  for (const key of ["q","category","page"]) {
    const value=query[key];
    if (typeof value==="string") filters.set(key,value);
  }
  return filters.toString();
}

// Deduplicate the metadata and page reads within one request, never across visitors.
export const loadPublic=cache(async (id:string|undefined,searchQuery:string):Promise<PublicSnapshot>=>{
  const filters=new URLSearchParams(searchQuery);
  if(!id&&!filters.has("page")&&!filters.get("category")&&!filters.get("q"))return {};
  if(id && (!/^[1-9]\d*$/.test(id)||Number(id)>2147483647))notFound();
  const result=await browse(filters,false,id?Number(id):undefined).catch(error=>{
    if(id && error instanceof Problem && error.status===404)notFound();
    throw error;
  });
  return "items" in result?{catalog:result}:{product:result};
});

// A deployment URL, visitor Host header or preview build must not enable indexing.
export function siteOrigin(){
  const raw=process.env.YUPIN_SITE_URL?.trim();
  if(process.env.YUPIN_INDEXABLE!=="true" || !raw || process.env.VERCEL_ENV==="preview")return null;
  if(!/^https:\/\/[^\s@/?#:\\]+\/?$/i.test(raw) || !URL.canParse(raw))return null;
  const {hostname,origin}=new URL(raw);
  if(hostname.length>253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]+$/.test(hostname))return null;
  if(/\.(?:localhost|local|internal|invalid|test|example|onion)$/.test(hostname))return null;
  return origin;
}

const noIndex={index:false,follow:false};
const privateTitles=new Map([
  ["buyer","Кабинет сотрудника"],["account","Личный кабинет"],["login","Вход"],["register","Регистрация"],
  ["request","Заявка"],["track","Мой заказ"],["cart","Корзина"],
]);
export function privateMetadata(section:string):Metadata{
  return {title:(privateTitles.get(section)??"Страница")+" · Yupin",robots:noIndex};
}

export function catalogPath(page:number,category=""){
  const params=new URLSearchParams();
  if(!category || page>1)params.set("page",String(page));
  if(category)params.set("category",category);
  return "/?"+params;
}

export function storefrontMetadata(home:Home,query:PageQuery,initial:PublicSnapshot):Metadata {
  const {product,catalog}=initial;
  const category=typeof query.category==="string"?query.category:"";
  const tile=home.tiles.find(tile=>tile.name===category);
  const unexpected=Object.keys(query).some(key=>!!product || !["category","page"].includes(key) || typeof query[key]!=="string");
  const wrongPage=query.page!==undefined&&query.page!==String(catalog?.page);
  if(unexpected || (category && !tile) || wrongPage || (catalog && !catalog.total)){
    return {title:(query.q!==undefined?"Поиск":"Каталог")+" · "+home.brand,robots:noIndex};
  }

  const hero=home.sections.find(section=>section.kind==="hero");
  let title=hero?.title || coverHeading;
  let description="Выберите товары из Китая в каталоге "+home.brand+" или отправьте байеру ссылку для расчёта стоимости заказа.";
  let path="/";
  const cover=hero?home.slides[0]:undefined;
  // The SVG is just the outline; the city labels and logos are separate elements.
  let image=cover&&!isMapCover(cover)?cover.image:undefined;
  if(product){
    title=product.name+" · "+product.sku;
    description=product.name+", артикул "+product.sku+". Цена: "+product.price+" ₽. "+product.description;
    path="/product/"+product.id;
    image=product.photos[0]?.url;
  }else if(catalog){
    const label=category || "Каталог товаров из Китая";
    const suffix=catalog.page>1?" · Страница "+catalog.page:"";
    title=label+suffix;
    description=label+suffix+". Фотографии и цены в рублях. Выберите товар и оформите заказ в "+home.brand+".";
    path=catalogPath(catalog.page,category);
    image=tile?.image || catalog.items[0]?.thumbnail;
  }
  title+=" · "+home.brand;
  description=description.trim().replace(/\s+/g," ");
  if(description.length>170)description=Array.from(description).slice(0,166).join("")+"…";
  const origin=siteOrigin();
  if(!origin)return {title,description,robots:noIndex};
  const canonical=origin+path;
  return {
    title,description,robots:{index:true,follow:true},alternates:{canonical},
    openGraph:{type:"website",url:canonical,siteName:home.brand,locale:"ru_RU",title,description,
      ...(image?{images:[origin+image]}:{})},
  };
}

// Only canonical public pages get linked data. Never embed the catalog object,
// a raw query string or a private route token.
export function storefrontJson(home:Home,query:PageQuery,initial:PublicSnapshot) {
  const origin=siteOrigin();
  if(!origin)return null;
  const canonical=storefrontMetadata(home,query,initial).alternates?.canonical;
  if(typeof canonical!=="string")return null;
  const {product,catalog}=initial;
  const graph:object[]=[];
  if(!catalog&&!product){
    graph.push({"@type":"WebSite",name:home.brand,url:canonical});
  }else{
    const trail=[{name:home.brand,item:origin+"/"},{name:"Каталог",item:origin+catalogPath(1)}];
    const category=product?.category || (typeof query.category==="string"?query.category:"");
    if(category && home.tiles.some(tile=>tile.name===category)){
      trail.push({name:category,item:origin+catalogPath(1,category)});
    }
    if(catalog && catalog.page>1)trail.push({name:"Страница "+catalog.page,item:canonical});
    if(product){
      trail.push({name:product.name,item:canonical});
      graph.push({
        "@type":"Product",name:product.name,sku:product.sku,
        ...(product.description?{description:product.description}:{}),
        ...(product.photos.length?{image:product.photos.map(photo=>origin+photo.url)}:{}),
        offers:{"@type":"Offer",url:canonical,price:product.price,priceCurrency:"RUB"},
      });
    }
    graph.push({"@type":"BreadcrumbList",itemListElement:trail.map((entry,index)=>({
      "@type":"ListItem",position:index+1,...entry
    }))});
  }
  return JSON.stringify({"@context":"https://schema.org","@graph":graph}).replaceAll("<","\\u003c");
}
