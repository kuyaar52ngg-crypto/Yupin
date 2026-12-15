import type {MetadataRoute} from "next";
import {pageInfo} from "@/lib/catalog";
import {store} from "@/lib/db";
import {publicHome} from "@/lib/home";
import {catalogPath,siteOrigin} from "@/lib/seo";
import {homeState} from "@/lib/storefront";

export const dynamic="force-dynamic";
export default async function sitemap():Promise<MetadataRoute.Sitemap> {
  const origin=siteOrigin();
  if(!origin)return [];
  const {db}=await store();
  const products=await db.all<{id:number;category:string}>("SELECT id,category FROM products WHERE published=1 ORDER BY id");
  const entries=[{url:origin+"/"}];
  if(!products.length)return entries;
  const counts=new Map<string,number>();
  for(const {id,category} of products){
    entries.push({url:origin+"/product/"+id});
    if(category)counts.set(category,(counts.get(category)??0)+1);
  }
  function addPages(total:number,category=""){
    const {pages}=pageInfo(null,total,8);
    for(let page=1;page<=pages;page++){
      // Next 16 places the URL verbatim inside <loc>. Escape query separators once.
      entries.push({url:origin+catalogPath(page,category).replaceAll("&","&amp;")});
    }
  }
  addPages(products.length);
  const home=publicHome((await homeState()).published);
  for(const {name} of home.tiles){
    const count=counts.get(name);
    if(count)addPages(count,name);
  }
  return entries;
}
