"use client";

import {useEffect,useRef,useState} from "react";
import {ArrowDown,ArrowUp,Eye,EyeOff,Monitor,Smartphone,Plus,Trash2,Upload,Undo2} from "lucide-react";
import {initialHome,section,sectionNames,type Home,type HomeState} from "@/lib/home";
import {Shell} from "./shop-shell";
import {Landing} from "./shop-public";
import {api,errorText,ErrorBox} from "./ui";
import "./management.css";

export function Preview(){
  const [page,setPage]=useState<Home|null>(null);
  useEffect(()=>{
    function receive(event:MessageEvent){
      if(event.source===parent && parent!==window && event.origin===location.origin && event.data?.kind==="home-preview")
        setPage(event.data.home);
    }
    window.addEventListener("message",receive);
    if(parent!==window)parent.postMessage({kind:"preview-ready"},location.origin);
    return ()=>window.removeEventListener("message",receive);
  },[]);
  return page?<div inert><Shell home={page}><Landing home={page}/></Shell></div>:<p>Предпросмотр доступен в конструкторе.</p>;
}

function move<T>(rows:T[],from:number,to:number){
  const copy=[...rows];
  copy.splice(to,0,...copy.splice(from,1));
  return copy;
}

function Sort({index,length,onMove}:{index:number;length:number;onMove:(to:number)=>void}){
  return <>
    <button type="button" title="Выше" disabled={!index} onClick={()=>onMove(index-1)}><ArrowUp size={16}/></button>
    <button type="button" title="Ниже" disabled={index===length-1} onClick={()=>onMove(index+1)}><ArrowDown size={16}/></button>
  </>;
}

export function Builder({initial}:{initial:HomeState}){
  const [state,setState]=useState(initial);
  const [home,setHome]=useState(initial.draft);
  const [mobile,setMobile]=useState(false);
  const [busy,setBusy]=useState(false);
  const [fault,setFault]=useState("");
  const [notice,setNotice]=useState("");
  const [active,select]=useState("hero");
  const frame=useRef<HTMLIFrameElement>(null);
  const dirty=JSON.stringify(home)!==JSON.stringify(state.draft);
  const unpublished=JSON.stringify(home)!==JSON.stringify(state.published);
  useEffect(()=>{
    const send=()=>frame.current?.contentWindow?.postMessage({kind:"home-preview",home},location.origin);
    function ready(e:MessageEvent){
      if(e.source===frame.current?.contentWindow && e.origin===location.origin && e.data?.kind==="preview-ready")send();
    }
    send();
    window.addEventListener("message",ready);
    return ()=>window.removeEventListener("message",ready);
  },[home]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>e.preventDefault();
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  function change(patch:Partial<Home>){
    setHome({...home,...patch});setNotice("");setFault("");
  }
  async function save(action:"save"|"publish"|"restore"){
    if(busy || (action==="restore"&&!confirm("Вернуть предыдущую публикацию и заменить текущий черновик?")))return;
    setBusy(true);setFault("");setNotice("");
    try{
      const saved=await api<HomeState>("/api/buyer/home",{action,revision:state.revision,home});
      setState(saved);setHome(saved.draft);
      setNotice({save:"Черновик сохранён",publish:"Опубликовано",restore:"Предыдущая версия возвращена"}[action]);
    }catch(e){setFault(errorText(e));}
    finally{setBusy(false);}
  }
  function photo(src:string,replace:(value:string)=>void){
    return <label className="photo-select">
      {src&&<img src={src} alt=""/>}<Upload size={15}/>{src?"Заменить":"Загрузить фото"}
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
        const file=e.target.files?.[0];
        if(!file)return;
        e.target.value="";
        const fields=new FormData();fields.set("file",file);
        setBusy(true);setFault("");
        try{replace((await api<{image:string}>("/api/buyer/home/images",fields)).image);}
        catch(reason){setFault(errorText(reason));}
        finally{setBusy(false);}
      }}/>
    </label>;
  }
  function addBanner(){
    const block={...section("banner","Новая подборка"),id:crypto.randomUUID()};
    change({sections:[...home.sections,block]});select(block.id);
  }
  return <section className="management builder">
    <header className="builder-top">
      <div><h1 className="page-title">Главная страница</h1>
        <span className="small" role="status">{busy?"Обработка…":notice||(dirty?"Есть несохранённые изменения":unpublished?"Черновик":"Версия на сайте")}</span>
      </div>
      <button className="btn secondary" disabled={busy||!dirty} onClick={()=>save("save")}>Сохранить черновик</button>
      <button className="btn" disabled={busy||!unpublished} onClick={()=>save("publish")}>Опубликовать</button>
    </header>
    <ErrorBox error={fault}/>
    <div className="studio">
      <fieldset disabled={busy} className="controls">
        <div className="spread"><h2>Разделы</h2><button className="add-block" onClick={addBanner} disabled={home.sections.length>=20}><Plus size={16}/>Баннер</button></div>
        {home.sections.map((block,index)=>{
          const update=(patch:Partial<typeof block>)=>change({sections:home.sections.map(s=>s===block?{...s,...patch}:s)});
          const open=block.id===active;
          return <div key={block.id} className="editor-row">
            <div className="sort-line">
              <button aria-expanded={open} className="block-name" onClick={()=>select(open?"":block.id)}>{block.kind==="banner"?block.title||"Баннер":sectionNames[block.kind]}</button>
              <Sort index={index} length={home.sections.length} onMove={to=>change({sections:move(home.sections,index,to)})}/>
              <button title={block.visible?"Скрыть":"Показать"} onClick={()=>update({visible:!block.visible})}>{block.visible?<Eye size={16}/>:<EyeOff size={16}/>}</button>
              {block.kind==="banner"&&<button title="Удалить баннер" onClick={()=>change({sections:home.sections.filter(s=>s!==block)})}><Trash2 size={16}/></button>}
            </div>
            {open&&<div className="editor-fields">
              {block.kind!=="hero"&&<label>Заголовок<input value={block.title} maxLength={100} onChange={e=>update({title:e.target.value})}/></label>}
              {(block.kind==="request"||block.kind==="banner")&&<label>Текст<textarea value={block.body} maxLength={600} onChange={e=>update({body:e.target.value})}/></label>}
              {block.kind==="banner"&&<>
                {photo(block.image,image=>update({image}))}
                {block.image&&<button onClick={()=>update({image:""})}>Убрать фото</button>}
                <label>Кнопка<input value={block.label} onChange={e=>update({label:e.target.value})}/></label>
                <label>Ссылка внутри сайта<input value={block.link} onChange={e=>update({link:e.target.value})}/></label>
              </>}
              {block.kind==="hero"&&<>
                <label><input type="checkbox" checked={home.autoplay} onChange={e=>change({autoplay:e.target.checked})}/> Автопрокрутка</label>
                <label>Интервал · {home.seconds} сек.<input type="range" min={1} max={60} value={home.seconds} onChange={e=>change({seconds:+e.target.value})}/></label>
                <label>Высота · {home.height}% экрана<input type="range" min={30} max={100} value={home.height} onChange={e=>change({height:+e.target.value})}/></label>
                {home.slides.map((slide,i)=>{
                  const edit=(patch:Partial<typeof slide>)=>change({slides:home.slides.map(s=>s===slide?{...s,...patch}:s)});
                  return <div className="slide-edit" key={i}>
                    <div className="sort-line">{photo(slide.image,image=>edit({image}))}
                      <Sort index={i} length={home.slides.length} onMove={to=>change({slides:move(home.slides,i,to)})}/>
                      <button title="Удалить слайд" disabled={home.slides.length===1} onClick={()=>change({slides:home.slides.filter(s=>s!==slide)})}><Trash2 size={16}/></button>
                    </div>
                    <label>Описание фото<input value={slide.alt} maxLength={160} onChange={e=>edit({alt:e.target.value})}/></label>
                    <label>Кадрирование<input type="range" min={1} max={100} value={slide.position} onChange={e=>edit({position:+e.target.value})}/></label>
                  </div>;
                })}
                {home.slides.length<15&&photo("",image=>change({slides:[...home.slides,{image,alt:"Новый слайд",position:50}]}))}
                <span className="small">JPG, PNG или WebP до 3 МБ. До 15 слайдов.</span>
              </>}
              {block.kind==="catalog"&&<>
                <label>Колонки · {home.columns}<input type="range" min={1} max={4} value={home.columns} onChange={e=>change({columns:+e.target.value})}/></label>
                {home.tiles.map((tile,i)=>{
                  const edit=(patch:Partial<typeof tile>)=>change({tiles:home.tiles.map(t=>t===tile?{...t,...patch}:t)});
                  return <div key={tile.name} className="slide-edit">
                    <div className="sort-line"><strong>{tile.name}</strong>
                      <Sort index={i} length={home.tiles.length} onMove={to=>change({tiles:move(home.tiles,i,to)})}/>
                      <button title={tile.visible?"Скрыть":"Показать"} onClick={()=>edit({visible:!tile.visible})}>{tile.visible?<Eye size={16}/>:<EyeOff size={16}/>}</button>
                    </div>
                    {photo(tile.image,image=>edit({image}))}
                  </div>;
                })}
              </>}
            </div>}
          </div>;
        })}
        <details className="editor-row">
          <summary>Шапка и подвал</summary>
          <div className="editor-fields">
            <label>Название магазина<input maxLength={24} value={home.brand} onChange={e=>change({brand:e.target.value})}/></label>
            <span>Логотип</span>
            {photo(home.logo,logo=>change({logo}))}
            {home.logo&&<button onClick={()=>change({logo:""})}>Вернуть знак Yupin</button>}
            <label>Ссылка на каталог<input maxLength={30} value={home.catalogLabel} onChange={e=>change({catalogLabel:e.target.value})}/></label>
            <label>Ссылка на заявку<input maxLength={36} value={home.requestLabel} onChange={e=>change({requestLabel:e.target.value})}/></label>
            <label>Текст в подвале<textarea maxLength={250} value={home.footer} onChange={e=>change({footer:e.target.value})}/></label>
          </div>
        </details>
        <h2>Оформление</h2>
        <div className="spread">{(["accent","background"] as const).map(field=><label key={field}>{field==="accent"?"Кнопки":"Фон"} <input type="color" value={home[field]} onChange={e=>change({[field]:e.target.value})}/></label>)}</div>
        <button className="add-block" onClick={()=>change({...initialHome,tiles:state.published.tiles.map(t=>initialHome.tiles.find(v=>v.name===t.name)??t)})}><Undo2 size={16}/>Стандартный макет</button>
        {dirty&&<button className="add-block" onClick={()=>setHome(state.draft)}>Отменить правки</button>}
        {state.previous&&<button className="add-block" onClick={()=>save("restore")}>Вернуть прошлую публикацию</button>}
      </fieldset>
      <div className="canvas">
        <div className="sort-line"><strong>Предпросмотр</strong>
          <button title="Компьютер" aria-pressed={!mobile} onClick={()=>setMobile(false)}><Monitor size={18}/></button>
          <button title="Телефон" aria-pressed={mobile} onClick={()=>setMobile(true)}><Smartphone size={18}/></button>
          <a href="/" target="_blank" rel="noreferrer">Открыть сайт ↗</a>
        </div>
        <iframe title="Предпросмотр главной" ref={frame} src="/buyer/preview" style={{maxWidth:mobile?390:"100%"}}/>
      </div>
    </div>
  </section>;
}
