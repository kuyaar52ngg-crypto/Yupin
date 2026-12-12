"use client";

import {ArrowLeft,ExternalLink} from "lucide-react";
import {useRef,useState,type FormEvent} from "react";
import type {requestDetail,requestList} from "@/lib/requests";
import {api,ApiError,ContactFields,contacts,date,ErrorBox,errorText,money,Pager,useLoad} from "./ui";
import "./requests.css";

type RequestList = Awaited<ReturnType<typeof requestList>>;
type RequestDetail = Awaited<ReturnType<typeof requestDetail>>;
type Preview = {title?:unknown;description?:unknown;price?:unknown;attributes?:unknown;image?:unknown;warning?:unknown};
const previewText=(value:unknown,max:number)=>typeof value==="string"?value.trim().slice(0,max):"";

function previewImage(value:unknown){
  if(typeof value!=="string")return undefined;
  try{
    const url=new URL(value);
    if(url.protocol==="https:"&&!url.username&&!url.password&&!url.port)return url.href;
  }catch{return undefined;}
}

export function RequestForm(){
  const [url,setUrl]=useState("");
  const [title,setTitle]=useState("");
  const [description,setDescription]=useState("");
  const [preview,setPreview]=useState<Preview|null>(null);
  const [parsing,setParsing]=useState(false);
  const [sending,setSending]=useState(false);
  const [fault,setFault]=useState("");
  const [parseFault,setParseFault]=useState("");
  const screenshot=useRef<HTMLInputElement>(null);
  const titleInput=useRef<HTMLInputElement>(null);
  const latest=useRef({url:"",title:"",description:""});

  async function readProduct(){
    if(parsing||!url)return;
    setParsing(true);setParseFault("");setPreview(null);
    const before={...latest.current};
    const fields=new FormData();
    fields.set("url",url);
    const file=screenshot.current?.files?.[0];
    if(file&&file.size>2*1024*1024){
      setParseFault("Выберите скриншот размером до 2 МБ.");setParsing(false);return;
    }
    if(file)fields.set("screenshot",file);
    try{
      const result=await api<Preview>("/api/market",fields);
      if(latest.current.url!==before.url)return;
      setPreview(result);
      if(!before.title&&!latest.current.title){
        const next=previewText(result.title,160);
        latest.current.title=next;
        setTitle(next);
      }
      if(!before.description&&!latest.current.description){
        const next=previewText(result.description,2000);
        latest.current.description=next;
        setDescription(next);
      }
      titleInput.current?.focus();
    }catch(error){if(latest.current.url===before.url)setParseFault(errorText(error));}
    finally{setParsing(false);}
  }

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(sending)return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    setSending(true);setFault("");
    try{
      const result=await api<{request_url:string}>("/api/requests",{...fields,quantity:Number(fields.quantity)});
      location.assign(result.request_url);
    }catch(error){setFault(errorText(error));setSending(false);}
  }

  const image=previewImage(preview?.image);
  const attributes=Array.isArray(preview?.attributes)?preview.attributes.slice(0,20).map(value=>previewText(value,200)).filter(Boolean):[];
  return <section className="request-page">
    <a className="back" href="/"><ArrowLeft size={16} aria-hidden="true"/> В магазин</a>
    <h1 className="page-title">Заказать по ссылке</h1>
    <p className="subtle">Пришлите ссылку на товар. Байер уточнит детали и предложит итог с доставкой.</p>
    <form className="request-form stack" onSubmit={submit}>
      <fieldset className="panel stack">
        <legend>Товар</legend>
        <label className="field">Ссылка на товар
          <input name="url" type="url" placeholder="https://" required maxLength={2048} value={url} onChange={event=>{
            latest.current.url=event.target.value;setUrl(event.target.value);setPreview(null);setParseFault("");
          }}/>
        </label>
        <p className="small">Taobao, Tmall, 1688, JD и Pinduoduo</p>
        <details className="request-import">
          <summary>Заполнить по ссылке или скриншоту</summary>
          <div className="stack">
            <label className="field">Скриншот товара (по желанию)
              <input ref={screenshot} type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="request-screenshot-help"/>
            </label>
            <p className="small" id="request-screenshot-help">При нажатии «Разобрать товар» выбранный скриншот передаётся в OpenRouter. Загружайте только публичное изображение товара без личных данных (JPG, PNG или WebP, до 2 МБ).</p>
            <button type="button" className="btn secondary" disabled={!url||parsing||sending} onClick={readProduct}>{parsing?"Разбираем…":"Разобрать товар"}</button>
            <ErrorBox error={parseFault}/>
            {parseFault&&<p className="small">Заполните данные ниже вручную.</p>}
            {preview&&<div className="request-preview" aria-live="polite">
              {image&&<img src={image} alt="Фото товара с площадки" referrerPolicy="no-referrer"/>}
              <div className="stack">
                {previewText(preview.price,120)&&<p>Цена из карточки · {previewText(preview.price,120)}</p>}
                {!!attributes.length&&<ul>{attributes.map((value,index)=><li key={index}>{value}</li>)}</ul>}
                {previewText(preview.warning,500)&&<p className="small">{previewText(preview.warning,500)}</p>}
              </div>
            </div>}
          </div>
        </details>
        <label className="field">Название<input ref={titleInput} name="title" maxLength={160} required value={title} onChange={event=>{
          latest.current.title=event.target.value;setTitle(event.target.value);
        }}/></label>
        <label className="field">Описание товара (по желанию)
          <textarea name="description" maxLength={2000} rows={2} value={description} onChange={event=>{
            latest.current.description=event.target.value;setDescription(event.target.value);
          }}/>
        </label>
        <div className="request-options">
          <label className="field">Цвет<input name="color" maxLength={120}/></label>
          <label className="field">Размер<input name="size" maxLength={120}/></label>
          <label className="field">Количество<input name="quantity" type="number" min={1} max={999} defaultValue={1} required/></label>
        </div>
        <label className="field">Пожелания<textarea name="notes" maxLength={2000} rows={3}/></label>
      </fieldset>
      <fieldset className="panel stack">
        <legend>Контакт для байера</legend>
        <ContactFields/>
      </fieldset>
      <ErrorBox error={fault}/>
      <button className="btn" disabled={sending}>{sending?"Отправляем…":"Отправить заявку"}</button>
    </form>
  </section>;
}

function requestStatus(item:RequestList["items"][number]){
  return item.ordered?"Заказ оформлен":item.total!==null?"Есть предложение":"Ждёт расчёта";
}

export function RequestsList({staff,page="1"}:{staff:boolean;page?:string}){
  const listing=useLoad<RequestList>(`/api/requests/${staff?"buyer":"account"}?page=${encodeURIComponent(page)}`);
  return <section className="request-list">
    <h2 className={staff?"page-title":undefined}>{staff?"Заявки по ссылке":"Мои заявки по ссылке"}</h2>
    <ErrorBox error={listing.error}/>
    {!listing.data&&!listing.error&&<p className="loading" role="status">Загружаем заявки…</p>}
    {listing.data&&(listing.data.items.length?<div className="panel">
      <ul className="list">
        {listing.data.items.map(item=><li className="list-row" key={item.id}>
          <div className="grow"><a className="order-link" href={item.href} rel="noreferrer">{item.title}</a><p className="small">{date(item.created_at)}</p></div>
          <span className="status">{requestStatus(item)}</span>
          {item.total!==null&&<strong>{money(item.total)}</strong>}
        </li>)}
      </ul>
      {staff?<Pager data={listing.data} target="/buyer/requests/"/>:listing.data.pages>1&&<nav className="pager" aria-label="Страницы заявок">
        {listing.data.page>1&&<a className="page-link" href={`/account/?requests_page=${listing.data.page-1}#requests`}>Назад</a>}
        <span className="small">Страница {listing.data.page} из {listing.data.pages}</span>
        {listing.data.page<listing.data.pages&&<a className="page-link" href={`/account/?requests_page=${listing.data.page+1}#requests`}>Далее</a>}
      </nav>}
    </div>:<p className="subtle">Заявок пока нет.</p>)}
    {!staff&&<a className="text-btn" href="/request/">Создать заявку</a>}
  </section>;
}

export function RequestPage({value,staff}:{value:string;staff:boolean}){
  const endpoint=`/api/requests/${staff?"buyer/":""}${encodeURIComponent(value)}`;
  const request=useLoad<RequestDetail>(endpoint);
  const [fault,setFault]=useState("");
  const [busy,setBusy]=useState(false);
  const [copyStatus,setCopyStatus]=useState("");
  const messageKey=useRef<{text:string;id:string}|null>(null);
  const data=request.data;

  async function act(action:string,body:unknown){
    if(busy)return false;
    setBusy(true);setFault("");
    try{
      await api(`${endpoint}/${action}`,body);
      request.reload();
      return true;
    }catch(error){
      setFault(errorText(error));
      if(error instanceof ApiError&&error.status===409)request.reload();
      return false;
    }finally{setBusy(false);}
  }

  async function sendMessage(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    const text=String(new FormData(form).get("text"));
    if(messageKey.current?.text!==text)messageKey.current={text,id:crypto.randomUUID()};
    if(await act("discussion",{text,request_id:messageKey.current.id})){
      form.reset();
      messageKey.current=null;
    }
  }

  async function copyLink(){
    try{
      await navigator.clipboard.writeText(location.href);
      setCopyStatus("Ссылка скопирована.");
    }catch{setCopyStatus("Скопируйте ссылку из адресной строки.");}
  }

  return <section className="request-page request-detail">
    <a className="back" href={staff?"/buyer/requests/":"/"}><ArrowLeft size={16} aria-hidden="true"/> {staff?"К заявкам":"В магазин"}</a>
    <ErrorBox error={fault||request.error}/>
    {!data&&!request.error&&<p className="loading" role="status">Загружаем заявку…</p>}
    {data&&<>
      <div className="page-head">
        <div><p className="subtle">Заявка № {data.id}</p><h1 className="page-title">{data.title}</h1></div>
        <span className="status">{requestStatus(data)}</span>
      </div>
      {!staff&&<div className="stack">
        <p className="small">Сохраните приватную ссылку, чтобы вернуться к обсуждению. Любой, у кого она есть, сможет открыть заявку.</p>
        <button type="button" className="btn secondary" onClick={copyLink}>Скопировать ссылку</button>
        {copyStatus&&<span className="small" role="status">{copyStatus}</span>}
      </div>}
      <div className="request-detail-grid">
        <section className="panel stack">
          <h2>Товар</h2>
          <a className="text-btn" href={data.url} target="_blank" rel="noreferrer">Открыть на площадке <ExternalLink size={15} aria-hidden="true"/></a>
          <dl className="request-properties">
            <div><dt>Количество</dt><dd>{data.quantity}</dd></div>
            {data.color&&<div><dt>Цвет</dt><dd>{data.color}</dd></div>}
            {data.size&&<div><dt>Размер</dt><dd>{data.size}</dd></div>}
            {data.description&&<div><dt>Описание</dt><dd>{data.description}</dd></div>}
            {data.notes&&<div><dt>Пожелания</dt><dd>{data.notes}</dd></div>}
            {staff&&data.contact&&<div><dt>{data.name} · {contacts[data.contact_type as keyof typeof contacts]}</dt><dd>{data.contact}</dd></div>}
          </dl>
        </section>
        <section className="panel stack">
          <h2>Итог с доставкой</h2>
          {data.total!==null?<strong className="request-total">{money(data.total)}</strong>:<p className="subtle">Байер ещё готовит расчёт.</p>}
          {data.order?<a className="btn" href={staff?`/buyer/orders/${data.order.id}/`:data.order.tracking_url}>Открыть заказ № {data.order.number}</a>:
            staff?<form className="stack" key={data.offer_version} onSubmit={event=>{
              event.preventDefault();
              void act("offer",{total:Number(new FormData(event.currentTarget).get("total"))});
            }}>
              <label className="field">Итог в рублях
                <input name="total" type="number" min={1} max={10000000} required defaultValue={data.total??undefined}/>
              </label>
              <button className="btn" disabled={busy}>{data.total===null?"Предложить итог":"Обновить итог"}</button>
            </form>:data.total!==null&&<button className="btn" disabled={busy} onClick={()=>act("confirm",{offer_version:data.offer_version})}>Подтвердить заказ за {money(data.total)}</button>}
        </section>
      </div>
      <section className="panel stack">
        <div className="page-head"><h2>Обсуждение</h2><button className="text-btn" disabled={busy} onClick={request.reload}>Обновить</button></div>
        {data.discussion.length?<ul className="list">
          {data.discussion.map(message=><li key={message.id} className="request-message">
            <div className="small">{message.role==="buyer"?"Байер":"Покупатель"} · {date(message.created_at)}</div>
            <p>{message.text}</p>
          </li>)}
        </ul>:<p className="subtle">Сообщений пока нет.</p>}
        <form className="stack" onSubmit={sendMessage}>
          <label className="field">Сообщение<textarea name="text" maxLength={2000} rows={3} disabled={busy} required/></label>
          <button className="btn secondary" disabled={busy}>Отправить сообщение</button>
        </form>
      </section>
    </>}
  </section>;
}
