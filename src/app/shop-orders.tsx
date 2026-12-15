"use client";

import {ArrowLeft} from "lucide-react";
import {type FormEvent,useEffect,useState} from "react";
import type {Line,Message,OrderStatus,SourceMessage} from "@/lib/orders";
import {api,contacts,date,ErrorBox,errorText,money,Pager,useLoad} from "./ui";

import "./management.css";

interface Order {
  id:number;number:string;status:OrderStatus;total:number;created_at:string;items:Line[];
  name?:string;contact?:string;contact_type?:keyof typeof contacts;tracking_url?:string;
  discussion:Message[];imported?:{source:string;messages:SourceMessage[]}|null;
}
interface OrderPage {items:Order[];page:number;pages:number;new_count:number}
function Status({value}:{value:OrderStatus}){
  return <span className={"status"+(value==="Новый"?" new":"")}>{value}</span>;
}
export function BuyerOrders({page,canImport}:{page:string;canImport:boolean}){
  const {data,error,reload}=useLoad<OrderPage>("/api/buyer/orders?page="+encodeURIComponent(page));
  return <>
    <div className="page-head"><div className="heading-count"><h1 className="page-title">Заказы</h1>{data&&<span className="status new">Новых: {data.new_count}</span>}</div>
      <div className="actions order-actions">{canImport&&<a className="btn" href="/buyer/chat-import/">Перенести из чата</a>}<button className="btn secondary" onClick={reload}>Обновить список</button></div>
    </div>
    <ErrorBox error={error}/>
    {!data&&!error&&<p className="loading" role="status">Загружаем заказы…</p>}
    {data&&(data.items.length?<section>
      <table className="desk-table orders-table" aria-label="Список заказов">
        <thead><tr>
          <th scope="col">Заказ</th><th scope="col">Покупатель</th><th scope="col">Сумма</th><th scope="col">Статус</th>
        </tr></thead>
        <tbody>{data.items.map(order=><tr key={order.id}>
          <td><a className="record-link" href={`/buyer/orders/${order.id}/`}>
            <span className="order-link">№ {order.number}</span>
            <time className="small" dateTime={order.created_at}>{date(order.created_at)}</time>
          </a></td>
          <td>{order.name}<div className="small">{order.contact}</div></td>
          <td><strong>{money(order.total)}</strong></td>
          <td><Status value={order.status}/></td>
        </tr>)}</tbody>
      </table>
      <Pager data={data} target="/buyer/orders/"/></section>:<section className="empty"><h2>Пока нет заказов</h2><p>Здесь появятся покупки с витрины и перенесённые заказы.</p><a className="btn secondary" href="/">Открыть витрину</a></section>)}
  </>;
}
function CopyLink({path}:{path:string}){
  const [link,setLink]=useState(path);
  const [copyStatus,setCopyStatus]=useState("");
  useEffect(()=>{setLink(new URL(path, location.origin).href);},[path]);
  async function copy(){
    try{
      await navigator.clipboard.writeText(link);
      setCopyStatus("Ссылка скопирована.");
    }catch{
      setCopyStatus("Выделите ссылку и скопируйте её вручную.");
    }
  }
  return <section className="panel stack desk-aside">
    <h2>Личная ссылка на заказ</h2>
    <p className="subtle">По ней можно посмотреть заказ и написать байеру. Не публикуйте ссылку.</p>
    <div className="copy-field">
      <input readOnly aria-label="Личная ссылка на заказ" value={link} onFocus={event=>event.target.select()}/>
      <button className="btn secondary" type="button" onClick={copy}>Скопировать</button>
    </div>
    {copyStatus&&<p className="small" role="status">{copyStatus}</p>}
  </section>;
}
function Discussion({staff,discussion,endpoint,reload}:{staff:boolean;discussion:Message[];endpoint:string;reload:()=>void}){
  const [draft,setDraft]=useState("");
  const [fault,setFault]=useState("");
  const [busy,setBusy]=useState(false);
  const [attempt,setAttempt]=useState<{draft:string;id:string}>();
  async function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||!draft.trim())return;
    setBusy(true);setFault("");
    const request=attempt?.draft===draft?attempt:{draft,id:crypto.randomUUID()};
    setAttempt(request);
    try {
      await api(endpoint,{text:draft,request_id:request.id});
      setDraft("");setAttempt(undefined);reload();
    } catch(error){setFault(errorText(error));} finally{setBusy(false);}
  }
  return <section className="panel stack desk-discussion" aria-labelledby="discussion-title">
    <div className="spread"><h2 id="discussion-title">Обсуждение заказа</h2><button className="btn secondary" onClick={reload}>Обновить сообщения</button></div>
    {discussion.length?<ol className="discussion-log" aria-label="Сообщения" tabIndex={0}>
      {discussion.map(message=><li className={"desk-message"+((message.role==="buyer")===staff?" own":"")} key={message.id}>
        <div className="spread small"><strong>{message.role==="buyer"?"Байер":"Покупатель"}</strong><time dateTime={message.created_at}>{date(message.created_at)}</time></div>
        <p className="message-text">{message.text}</p>
      </li>)}
    </ol>:<p className="subtle">Сообщений пока нет. Здесь можно уточнить детали заказа.</p>}
    <form className="stack" onSubmit={send}>
      <label className="field">Сообщение<textarea value={draft} readOnly={busy} onChange={event=>setDraft(event.target.value)} placeholder={staff?"Ответьте покупателю":"Напишите байеру"} maxLength={2000} rows={3} required/></label>
      <ErrorBox error={fault}/>
      <div><button className="btn" disabled={busy||!draft.trim()}>Отправить</button></div>
    </form>
  </section>;
}
export function OrderDetail({value,staff}:{value:string;staff:boolean}){
  const endpoint=staff?`/api/buyer/orders/${encodeURIComponent(value)}`:`/api/track/${encodeURIComponent(value)}`;
  const {data,error,reload}=useLoad<Order>(endpoint);
  const [fresh,setFresh]=useState(false);
  const [fault,setFault]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(staff)return;
    try {
      const path=sessionStorage.getItem("yupin.justOrdered");
      if(path?.replace(/\/$/,"")===location.pathname.replace(/\/$/,"")){
        setFresh(true);sessionStorage.removeItem("yupin.justOrdered");
      }
    } catch {}
  },[staff]);
  const next=data&&({"Новый":"В работе","В работе":"Выполнен"} as Partial<Record<OrderStatus,OrderStatus>>)[data.status];
  return <section className="order-detail">
    <a className="back" href={staff?"/buyer/orders/":"/?page=1#catalog"}><ArrowLeft className="ico" aria-hidden="true"/>{staff?"К заказам":"В каталог"}</a>
    <div className="page-head"><h1 className="page-title">{staff&&data?`Заказ № ${data.number}`:fresh?"Заказ оформлен":"Отслеживание заказа"}</h1>{staff&&data&&<Status value={data.status}/>}</div>
    <ErrorBox error={error}/>
    {!data&&!error&&<p className="loading" role="status">Загружаем заказ…</p>}
    {data&&<div className="stack">
      <div className="desk-grid">
        <section className="panel stack">
          {staff?<h2>Состав заказа</h2>:<div className="spread"><h2>Заказ № {data.number}</h2><Status value={data.status}/></div>}
          <time className="small" dateTime={data.created_at}>{date(data.created_at)}</time>
          <div className="list">{data.items.map((line,index)=><div className="list-row" key={index}><div className="grow"><span className="list-title">{line.name}</span><p className="small">{line.quantity} × {money(line.price)}</p></div><strong>{money(line.price*line.quantity)}</strong></div>)}</div>
          <div className="total-row">Итого <strong>{money(data.total)}</strong></div>
        </section>
        {staff?<div className="stack">
          <section className="panel stack desk-aside"><h2>Покупатель</h2><strong>{data.name}</strong>
          <p className="break">{data.contact_type?contacts[data.contact_type]:"Контакт"}: {data.contact}</p>
          <ErrorBox error={fault}/>
          {next&&<button type="button" className="btn" disabled={busy} onClick={async()=>{
            setBusy(true);setFault("");
            try{await api(endpoint,{status:next});reload();}catch(fault){setFault(errorText(fault));}finally{setBusy(false);}
          }}>Перевести в «{next}»</button>}</section>
          {data.tracking_url&&<CopyLink path={data.tracking_url}/>}
        </div>:<CopyLink path={`/track/${value}/`}/>}
      </div>
      <Discussion staff={staff} discussion={data.discussion} endpoint={endpoint+"/discussion"} reload={reload}/>
      {data.imported&&staff&&<section className="panel stack"><h2>Источник заказа</h2><p className="small">{data.imported.source}. Видно только в кабинете байера.</p>
        <ul className="grid gap-3">{data.imported.messages.map(message=><li className="desk-message" key={message.id}><div className="small">{[message.author,message.time].filter(Boolean).join(" · ")}</div><p className="message-text">{message.text}</p></li>)}</ul>
      </section>}
    </div>}
  </section>;
}
