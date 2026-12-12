import {randomUUID} from "node:crypto";
import {one,store,type DB} from "./db";
import {type Home,type HomeState,initialHome,sectionNames,withCategories} from "./home";
import {categoryNames} from "./categories";
import {collections} from "./collections";
import {normalize} from "./catalog";
import {Problem,integer,object,type Input} from "./validate";

const builtins=new Set([...Object.values(collections),...initialHome.slides.map(s=>s.image),""]);
const key="home_v1";

async function read(db:DB):Promise<HomeState>{
  const row=await one<{value:string}>(db,"SELECT value FROM settings WHERE key=?",key);
  if(!row)return {revision:0,draft:initialHome,published:initialHome,previous:null};
  const state:HomeState=JSON.parse(row.value);
  return {...state,draft:{...initialHome,...state.draft},published:{...initialHome,...state.published},
    previous:state.previous?{...initialHome,...state.previous}:null};
}
export async function homeState(){
  const {db}=await store();
  const state=await read(db);
  const names=await categoryNames(db);
  return {...state,draft:withCategories(state.draft,names),published:withCategories(state.published,names)};
}
function string(value:unknown,max:number,required=false){
  if(typeof value!=="string" || value.length>max || (required&&!value.trim()) || value.includes("\0"))
    throw new Problem("Проверьте текст и заполните обязательные поля.");
  return value.trim();
}
function color(value:unknown){
  if(typeof value!=="string" || !/^#[a-f0-9]{6}$/i.test(value)) throw new Problem("Некорректный цвет.");
  return value;
}
function list(value:unknown,max:number){
  if(!Array.isArray(value)||!value.length||value.length>max) throw new Problem("Проверьте количество элементов.");
  return value.map(object);
}
function validate(value:unknown,names:string[]):Home{
  const data=object(value);
  const sections=list(data.sections,20).map(item=>{
    const kind=string(item.kind,12) as keyof typeof sectionNames;
    if(!Object.hasOwn(sectionNames,kind)) throw new Problem("Неизвестный раздел.");
    const link=string(item.link,1024);
    if(link && (/[\u0000-\u001f]/.test(link) || !/^\/(?!\/)[^\\\s]*$/.test(link))) throw new Problem("Укажите внутреннюю ссылку, начиная с /.");
    return {id:string(item.id,64,true),kind,visible:item.visible===true,title:string(item.title,100,kind!=="hero"),
      body:string(item.body,600),image:string(item.image,120),link,label:string(item.label,50)};
  });
  if(new Set(sections.map(s=>s.id)).size!==sections.length ||
    ["hero","catalog","request"].some(kind=>sections.filter(s=>s.kind===kind).length!==1) ||
    !sections.some(s=>s.visible)) throw new Problem("Оставьте хотя бы один видимый раздел.");
  const tiles=list(data.tiles,Math.max(500,names.length)).map(tile=>({
    name:string(tile.name,128,true),image:string(tile.image,120),visible:tile.visible===true
  }));
  const unique=new Set(tiles.map(t=>t.name));
  if(unique.size!==tiles.length || tiles.some(t=>!names.includes(t.name)) || !tiles.some(t=>t.visible))
    throw new Problem("Проверьте рубрики и оставьте хотя бы одну видимой.");
  const slides=list(data.slides,15).map(slide=>({
    image:string(slide.image,120,true),alt:string(slide.alt,160,true),position:integer(slide.position, "Положение",100)
  }));
  const height=integer(data.height,"Высота",100);
  if(height<30) throw new Problem("Минимальная высота слайдера 30%.");
  return withCategories({sections,slides,tiles,height,
    brand:string(data.brand,24,true),logo:string(data.logo,120),footer:string(data.footer,250),
    catalogLabel:string(data.catalogLabel,30,true),requestLabel:string(data.requestLabel,36,true),
    columns:integer(data.columns,"Колонки",4),
    autoplay:data.autoplay===true,seconds:integer(data.seconds,"Интервал",60),
    accent:color(data.accent),background:color(data.background)},names);
}
function images(home:Home,publicOnly=false){
  const sections=home.sections.filter(s=>!publicOnly||s.visible);
  const tiles=sections.some(s=>s.kind==="catalog")?home.tiles.filter(t=>!publicOnly||t.visible):[];
  const slides=sections.some(s=>s.kind==="hero")?home.slides:[];
  return new Set([{image:home.logo},...sections,...tiles,...slides].map(item=>item.image).filter(src=>!builtins.has(src)));
}
export async function saveHome(input:Input){
  const {transaction}=await store();
  return transaction(async tx=>{
    const state=await read(tx);
    if(state.revision!==input.revision) throw new Problem("Страница уже изменена. Обновите редактор.",409);
    if(input.action==="restore" && state.previous){
      const old=state.published;
      state.published=state.previous;
      state.previous=old;
      state.draft=state.published;
    }else if(input.action==="save" || input.action==="publish"){
      state.draft=validate(input.home,await categoryNames(tx));
      for(const src of images(state.draft)){
        if(!/^\/api\/storefront\/images\/[0-9a-f-]{36}$/.test(src) ||
          !await one(tx,"SELECT id FROM storefront_images WHERE id=?",src.split("/").pop()!))
          throw new Problem("Загрузите изображение повторно.");
      }
      if(input.action==="publish"){
        state.previous=state.published;
        state.published=state.draft;
      }
    }else throw new Problem("Действие недоступно.");
    state.revision++;
    await tx.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",key,JSON.stringify(state));
    return state;
  });
}
export async function addHomeImage(file:File){
  const {full}=await normalize(Buffer.from(await file.arrayBuffer()));
  const id=randomUUID();
  const {transaction}=await store();
  await transaction(tx=>tx.run("INSERT INTO storefront_images(id,image) VALUES(?,?)",id,full));
  return {image:"/api/storefront/images/"+id};
}
export async function homeImage(id:string,admin:boolean){
  const {db}=await store();
  if(!admin && !images((await read(db)).published,true).has("/api/storefront/images/"+id)) throw new Problem("Фото недоступно.",404);
  const row=await one<{image:Uint8Array}>(db,"SELECT image FROM storefront_images WHERE id=?",id);
  if(!row) throw new Problem("Фото не найдено.",404);
  return new Response(new Uint8Array(row.image),{headers:{"Content-Type":"image/webp","Cache-Control":"private, no-store"}});
}
