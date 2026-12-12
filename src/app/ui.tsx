"use client";

import {useEffect,useRef,useState} from "react";

export class ApiError extends Error {
  constructor(message:string,readonly status:number,readonly details:Record<string,unknown>){super(message);}
}
export async function api<T>(path:string,data?:unknown):Promise<T> {
  const post=data!==undefined;
  const response=await fetch(path,{method:post?"POST":"GET",cache:"no-store",
    headers:post&&!(data instanceof FormData)?{"Content-Type":"application/json"}:undefined,
    body:post?(data instanceof FormData?data:JSON.stringify(data)):undefined});
  const payload=await response.json().catch(()=>({error:"Сервер не смог обработать запрос."}));
  if(!response.ok){
    if(response.status===401&&/^\/(buyer|account)(?:\/|$)/.test(location.pathname)) location.assign("/login/");
    throw new ApiError(payload.error||"Не удалось выполнить действие.",response.status,payload);
  }
  return payload as T;
}
export const errorText=(error:unknown)=>error instanceof Error?error.message:"Не удалось выполнить действие.";
export const money=(value:number)=>new Intl.NumberFormat("ru-RU",{style:"currency",currency:"RUB",maximumFractionDigits:0}).format(value);
export const date=(value:string)=>new Intl.DateTimeFormat("ru-RU",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Yakutsk"}).format(new Date(value));
export function useLoad<T>(path:string,refreshMs=0) {
  const [data,setData]=useState<T|null>(null);
  const [error,setError]=useState("");
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    let active=true;
    let timer:number|undefined;
    let loading=false;
    async function load(){
      if(loading || (refreshMs && document.hidden))return;
      window.clearTimeout(timer);
      loading=true;
      try{
        const value=await api<T>(path);
        if(active){setData(value);setError("");}
      }catch(fault){
        if(active)setError(errorText(fault));
      }finally{
        loading=false;
        if(active && refreshMs && !document.hidden)timer=window.setTimeout(load,refreshMs);
      }
    }
    void load();
    if(refreshMs)document.addEventListener("visibilitychange",load);
    return ()=>{
      active=false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange",load);
    };
  },[path,version,refreshMs]);
  return {data,error,reload:()=>setVersion(value=>value+1)};
}
export function ErrorBox({error}:{error?:string}){
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(error)ref.current?.focus({preventScroll:true});},[error]);
  return error?<div className="error" role="alert" tabIndex={-1} ref={ref}>{error}</div>:null;
}
export function Pager({data,target,hash=""}:{data:{page:number;pages:number};target:string;hash?:string}){
  if(data.pages<=1)return null;
  const href=(page:number)=>{const url=new URL(target,"http://localhost");url.searchParams.set("page",String(page));return url.pathname+url.search+hash;};
  return <nav className="pager" aria-label="Страницы списка">
    {data.page>1&&<a className="page-link" href={href(data.page-1)}>Назад</a>}
    <span className="small">Страница {data.page} из {data.pages}</span>
    {data.page<data.pages&&<a className="page-link" href={href(data.page+1)}>Далее</a>}
  </nav>;
}
export const contacts={phone:"Телефон",telegram:"Telegram",email:"Email"};
export function ContactFields(){
  const [type,setType]=useState<keyof typeof contacts>("phone");
  return <>
    <label className="field">Имя<input name="name" maxLength={120} required autoComplete="given-name"/></label>
    <label className="field">Способ связи<select name="contact_type" value={type} onChange={event=>setType(event.target.value as keyof typeof contacts)}>{Object.entries(contacts).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <label className="field">{contacts[type]}<input name="contact" type={type==="email"?"email":type==="phone"?"tel":"text"} maxLength={254} required/></label>
  </>;
}
