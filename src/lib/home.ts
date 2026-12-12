import {collections,defaultCategories} from "./collections";

export const sectionNames={hero:"Слайдер",request:"Заказ по ссылке",catalog:"Каталог",banner:"Баннер"};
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
    section("request","Заказать по ссылке","Байер рассчитает цену с доставкой до подтверждения заказа."),
    section("catalog","Каталог")
  ],
  slides:[
    {image:"/hero/studio.webp",alt:"Светлые кеды на оранжевом фоне",position:64},
    {image:"/hero/living-room.webp",alt:"Гостиная с креслами и растениями",position:57},
    {image:"/hero/training.webp",alt:"Тренировка на коврике",position:58},
  ],
  seconds:6,autoplay:true,height:100,columns:2,accent:"#191916",background:"#ffffff",
  tiles:defaultCategories.map(name=>({name,image:collections[name]??"",visible:true})),
};
export function withCategories(home:Home,names:string[]):Home {
  const extra=names.filter(name=>!home.tiles.some(tile=>tile.name===name));
  return {...home,tiles:[...home.tiles,...extra.map(name=>({name,image:"",visible:true}))]};
}
