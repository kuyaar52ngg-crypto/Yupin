import {collections,defaultCategories} from "./collections";

export const sectionNames={hero:"Обложка",request:"Заказ по ссылке",catalog:"Каталог",banner:"Баннер"};
export type SectionKind=keyof typeof sectionNames;
export interface Section {
  id:string;
  kind:SectionKind;
  visible:boolean;
  title:string;
  body:string;
  image:string;
  link:string;
  label:string;
}
export interface Slide {image:string;alt:string;position:number}
export interface Tile {name:string;image:string;visible:boolean}
export interface Home {
  brand:string;
  logo:string;
  footer:string;
  catalogLabel:string;
  requestLabel:string;
  sections:Section[];
  slides:Slide[];
  seconds:number;
  autoplay:boolean;
  height:number;
  columns:number;
  tiles:Tile[];
  accent:string;
  background:string;
}
export interface HomeState {
  revision:number;
  draft:Home;
  published:Home;
  previous:Home|null;
}
export function section(kind:SectionKind,title:string,body=""):Section {
  return {id:kind,kind,visible:true,title,body,image:"",link:"/?page=1#catalog",label:"В каталог"};
}
export const initialHome:Home={
  brand:"Yupin",logo:"",footer:"",catalogLabel:"Каталог",requestLabel:"Заказать по ссылке",
  sections:[
    section("hero",""),
    section("catalog","Каталог"),
    section("request","Заказать по ссылке","Байер рассчитает цену с доставкой до подтверждения заказа.")
  ],
  slides:[
    {image:"/hero/china.svg",alt:"Карта Китая с городами основания маркетплейсов",position:50},
  ],
  seconds:6,autoplay:false,height:100,columns:3,accent:"#161616",background:"#ffffff",
  tiles:defaultCategories.map(name=>({name,image:collections[name]??"",visible:true})),
};
export const coverHeading="Товары из Китая";
export const legacyCoverImage="/hero/studio.webp";

// A saved home_v1 may still point to the former built-in cover. Keep uploads intact.
export function isMapCover(photo:Slide):boolean {
  return photo.image===initialHome.slides[0].image || photo.image===legacyCoverImage;
}

// home_v1 keeps its full history. Only this projection goes to visitors and the preview.
export function coverPhoto(home:Home):Slide {
  const fallback=initialHome.slides[0];
  const photo=home.slides.find(item=>item.image.trim());
  if(!photo||isMapCover(photo))return fallback;
  const alt="Обложка магазина "+home.brand;
  return {...photo,alt:photo.alt.trim()||alt.slice(0,160)};
}

export function publicHome(home:Home):Home {
  const sections=home.sections.filter(block=>block.visible);
  return {...home,sections,autoplay:false,
    slides:sections.some(block=>block.kind==="hero")?[coverPhoto(home)]:[],
    tiles:sections.some(block=>block.kind==="catalog")?home.tiles.filter(tile=>tile.visible):[]};
}

export function withCategories(home:Home,names:string[]):Home {
  const extra=names.filter(name=>!home.tiles.some(tile=>tile.name===name));
  return {...home,tiles:[...home.tiles,...extra.map(name=>({name,image:"",visible:true}))]};
}
