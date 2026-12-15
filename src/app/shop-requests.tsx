"use client";

import {ArrowLeft,ExternalLink} from "lucide-react";
import {extractMarketUrl} from "@/lib/market-url";
import {MarketSearch,marketKey,linkError} from "./market-search";
import {useEffect,useRef,useState,type FormEvent} from "react";
import type {requestDetail,requestList} from "@/lib/requests";
import {api,ApiError,ContactFields,contacts,date,ErrorBox,errorText,money,Pager,useLoad} from "./ui";
import "./management.css";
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
  const generation=useRef(0);
  const pending=useRef(false);
  const edited=useRef({title:false,description:false});
  const [revision,setRevision]=useState(0);

  function changeLink(next:string){
    const current=extractMarketUrl(url);
    setUrl(next);
    setFault("");setParseFault("");
    if(!current || current===extractMarketUrl(next))return;
    generation.current++;
    pending.current=false;
    setParsing(false);setPreview(null);
    setTitle("");setDescription("");
    edited.current={title:false,description:false};
    setRevision(value=>value+1);
  }

  async function readProduct(text:string,withScreenshot=false){
    if(pending.current)return;
    const link=extractMarketUrl(text);
    if(!link){setParseFault(linkError);return;}
    setUrl(link);
    const fields=new FormData();
    fields.set("url",link);
    if(withScreenshot){
      const file=screenshot.current?.files?.[0];
      if(!file||file.size>2*1024*1024){
        setParseFault("Выберите скриншот размером до 2 МБ.");return;
      }
      fields.set("screenshot",file);
    }
    const id=++generation.current;
    pending.current=true;
    setParsing(true);setParseFault("");
    try{
      const result=await api<Preview>("/api/market",fields);
      if(generation.current!==id)return;
      setPreview(result);
      if(!edited.current.title)setTitle(previewText(result.title,160));
      if(!edited.current.description)setDescription(previewText(result.description,2000));
    }catch(error){
      if(generation.current===id)setParseFault(error instanceof ApiError?error.message:"Не удалось получить данные с площадки.");
    }finally{
      if(generation.current===id){pending.current=false;setParsing(false);}
    }
  }

  useEffect(()=>{
    try{
      const link=sessionStorage.getItem(marketKey);
      if(!link)return;
      sessionStorage.removeItem(marketKey);
      void readProduct(link);
    }catch{
      // Direct input remains available when storage is blocked.
      return;
    }
  },[]);

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(sending)return;
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    const link=extractMarketUrl(url);
    if(!link){setFault(linkError);return;}
    if(link!==url){setUrl(link);setFault("Проверьте выделенную ссылку и отправьте заявку ещё раз.");return;}
    setSending(true);setFault("");
    try{
      const result=await api<{request_url:string}>("/api/requests",{...fields,quantity:Number(fields.quantity)});
      location.assign(result.request_url);
    }catch(error){setFault(errorText(error));setSending(false);}
  }

  const image=previewImage(preview?.image);
  const attributes=Array.isArray(preview?.attributes)?preview.attributes.slice(0,20).map(value=>previewText(value,200)).filter(Boolean):[];
  return <section className="request-page request-start">
    <header className="request-intro">
      <a className="back" href="/"><ArrowLeft size={16} aria-hidden="true"/> В магазин</a>
      <h1 className="page-title">Заказать по ссылке</h1>
      <p className="subtle">Пришлите ссылку на товар. Байер уточнит детали и предложит итог с доставкой.</p>
    </header>
    <form className="request-form stack" onSubmit={submit}>
      <fieldset className="panel stack request-source">
        <legend>1. Ссылка на товар</legend>
        <MarketSearch value={url} change={changeLink} search={()=>readProduct(url)} busy={parsing} disabled={sending}/>
        <p className="small">Taobao, Tmall, 1688, JD и Pinduoduo. Можно вставить текст из меню «Поделиться».</p>
        {parseFault&&<p className="error" role="alert">{parseFault} Заполните данные ниже вручную.</p>}
        <details key={revision} className="request-import">
          <summary>Использовать скриншот</summary>
          <div className="stack">
            <label className="field">Скриншот товара (по желанию)
              <input ref={screenshot} type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="request-screenshot-help"/>
            </label>
            <p className="small" id="request-screenshot-help">При нажатии «Разобрать скриншот» выбранный скриншот передаётся в OpenRouter. Загружайте только публичное изображение товара без личных данных (JPG, PNG или WebP, до 2 МБ).</p>
            <button type="button" className="btn secondary" disabled={!url||parsing||sending} onClick={()=>readProduct(url,true)}>Разобрать скриншот</button>
          </div>
        </details>
      </fieldset>
      <fieldset className="panel stack" key={revision}>
        <legend>2. Товар и варианты</legend>
            {preview&&<div className="request-preview" aria-live="polite">
              {image&&<img src={image} alt="Фото товара с площадки" referrerPolicy="no-referrer"/>}
              <div className="stack">
                {previewText(preview.price,120)&&<p>Цена из карточки · {previewText(preview.price,120)}</p>}
                {!!attributes.length&&<ul>{attributes.map((value,index)=><li key={index}>{value}</li>)}</ul>}
                <p className="small">{previewText(preview.warning,500)||(previewText(preview.title,160)?"Проверьте данные с площадки.":"Укажите название вручную.")}</p>
              </div>
            </div>}
        <label className="field">Название<input name="title" maxLength={160} required value={title} onChange={event=>{
          edited.current.title=true;setTitle(event.target.value);
        }}/></label>
        <label className="field">Описание товара (по желанию)
          <textarea name="description" maxLength={2000} rows={2} value={description} onChange={event=>{
            edited.current.description=true;setDescription(event.target.value);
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
        <legend>3. Контакт для байера</legend>
        <ContactFields/>
      </fieldset>
      <ErrorBox error={fault}/>
      <button className="btn" disabled={sending||parsing}>{sending?"Отправляем…":"Отправить заявку"}</button>
    </form>
  </section>;
}

function requestStatus(item:RequestList["items"][number]){
  return item.ordered?"Заказ оформлен":item.total!==null?"Есть предложение":"Ждёт расчёта";
}

export function RequestsList({staff,page="1"}:{staff:boolean;page?:string}){
  const listing=useLoad<RequestList>(`/api/requests/${staff?"buyer":"account"}?page=${encodeURIComponent(page)}`);
  return <section className="request-list">
    {staff?<header className="page-head"><h1 className="page-title">Заявки по ссылке</h1></header>:
      <header className="spread">
        <h2 className="desk-heading">Мои заявки по ссылке</h2>
        <a className="btn secondary" href="/request/">Создать заявку</a>
      </header>}
    <ErrorBox error={listing.error}/>
    {!listing.data&&!listing.error&&<p className="loading" role="status">Загружаем заявки…</p>}
    {listing.data&&(listing.data.items.length?<div>
      <ul className="list record-list">
        {listing.data.items.map(item=><li className="list-row" key={item.id}>
          <a className="record-link" href={item.href} rel="noreferrer">
            <span className="order-link">{item.title}</span>
            <time className="small" dateTime={item.created_at}>{date(item.created_at)}</time>
          </a>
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
  </section>;
}

export function RequestPage({value,staff}:{value:string;staff:boolean}){
  const endpoint=`/api/requests/${staff?"buyer/":""}${encodeURIComponent(value)}`;
  const request=useLoad<RequestDetail>(endpoint,4000);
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
      if(new FormData(form).get("text")===text)form.reset();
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
    {!data&&<h1 className="page-title">Заявка по ссылке</h1>}
    <ErrorBox error={fault}/>
    {request.error&&<p className="error" role="status">{request.error} Пробуем обновить заявку…</p>}
    {!data&&!request.error&&<p className="loading" role="status">Загружаем заявку…</p>}
    {data&&<>
      <div className="page-head">
        <div><p className="subtle">Заявка № {data.id}</p><h1 className="page-title">{data.title}</h1></div>
        <span className="status">{requestStatus(data)}</span>
      </div>
      <div className="desk-grid">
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
        <section className="panel stack desk-aside">
          <h2>Итог с доставкой</h2>
          {data.total!==null?<strong className="request-total">{money(data.total)}</strong>:null}
          <p className="subtle" role="status">{data.order?"Заказ подтверждён. Статус доставки доступен в заказе.":
            data.total===null ? staff?"Уточните детали в обсуждении и предложите сумму с доставкой.":"Байер готовит расчёт. Вопросы можно задать в обсуждении.":
            staff?"Ждём подтверждения покупателя.":"Проверьте сумму. Если всё подходит, подтвердите заказ."}</p>
          {data.order?<a className="btn" href={staff?`/buyer/orders/${data.order.id}/`:data.order.tracking_url}>Открыть заказ № {data.order.number}</a>:
            staff?<form className="stack"  onSubmit={event=>{
              event.preventDefault();
              void act("offer",{total:Number(new FormData(event.currentTarget).get("total"))});
            }}>
              <label className="field">Итог в рублях
                <input name="total" type="number" min={1} max={10000000} required placeholder={String(data.total??"")}/>
              </label>
              <button className="btn" disabled={busy}>{data.total===null?"Предложить итог":"Обновить итог"}</button>
            </form>:data.total!==null&&<button key={data.offer_version} className="btn" disabled={busy} onClick={()=>act("confirm",{offer_version:data.offer_version})}>Подтвердить заказ за {money(data.total)}</button>}
        </section>
      </div>
      <section className="panel stack desk-discussion">
        <h2>{staff?"Обсуждение с покупателем":"Обсуждение с байером"}</h2>
        {data.discussion.length?<ul className="discussion-log" aria-label="Сообщения" tabIndex={0}>
          {data.discussion.map(message=><li key={message.id} className={"desk-message"+((message.role==="buyer")===staff?" own":"")}>
            <div className="spread small"><strong>{message.role==="buyer"?"Байер":"Покупатель"}</strong><time dateTime={message.created_at}>{date(message.created_at)}</time></div>
            <p className="message-text">{message.text}</p>
          </li>)}
        </ul>:<p className="subtle">Сообщений пока нет.</p>}
        <form className="stack" onSubmit={sendMessage}>
          <label className="field">Сообщение<textarea name="text" maxLength={2000} rows={2} required/></label>
          <button className="btn secondary" disabled={busy}>Отправить сообщение</button>
        </form>
      </section>
      {!staff&&<div className="request-copy">
        <p className="small">Сохраните приватную ссылку, чтобы вернуться к обсуждению. По ней можно подтвердить заказ.</p>
        <button type="button" className="text-btn" onClick={copyLink}>Скопировать ссылку</button>
        {copyStatus&&<span className="small" role="status">{copyStatus}</span>}
      </div>}
    </>}
  </section>;
}
