"use client";

import {EmailEntry} from "./email-entry";
import {ArrowLeft,Eye,EyeOff} from "lucide-react";
import "./management.css";
import {type FormEvent,useState} from "react";
import {api,date,ErrorBox,errorText,money,Pager,useLoad} from "./ui";

import {RequestsList} from "./shop-requests";

const loginHelp="3–32 символа: латинские буквы, цифры, точка, дефис или подчёркивание. Первый символ — буква или цифра.";

export function SignIn({registration=false,emailEnabled=false}:{registration?:boolean;emailEnabled?:boolean}){
  const [byEmail,setByEmail]=useState(false);
  const [fault,setFault]=useState("");
  const [busy,setBusy]=useState(false);
  const [visible,setVisible]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    setBusy(true);setFault("");
    try{
      const {role}=await api<{role:"buyer"|"operator"|"superadmin"|"customer"}>(registration?"/api/register":"/api/login",Object.fromEntries(new FormData(event.currentTarget)));
      location.replace(role==="customer"?"/account/":role==="superadmin"?"/buyer/home/":"/buyer/");
    }catch(error){setFault(errorText(error));setBusy(false);}
  }
  return <section className="account-entry">
    <div className="account-entry-main">
      <a className="back" href="/"><ArrowLeft size={16} aria-hidden="true"/> В магазин</a>
      <h1 className="page-title">{byEmail?"Вход по почте":registration?"Создать аккаунт":"Вход в Yupin"}</h1>
      {byEmail?<EmailEntry/>:<>
      <p className="subtle">{registration?"В аккаунте будут заказы, оформленные после входа.":"Введите логин и пароль от аккаунта покупателя или сотрудника."}</p>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          Логин
          <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
            minLength={registration?3:undefined} maxLength={registration?32:128}
            pattern={registration?"[a-zA-Z0-9][a-zA-Z0-9_.\\-]{2,31}":undefined}
            aria-describedby={registration?"login-help":undefined} required/>
        </label>
        {registration&&<p id="login-help" className="small">{loginHelp}</p>}
        <div className="password-field">
          <label className="field">
            Пароль
            <input name="password" type={visible?"text":"password"}
              autoComplete={registration?"new-password":"current-password"}
              minLength={registration?8:undefined} maxLength={registration?128:256}
              aria-describedby={registration?"password-help":undefined} required/>
          </label>
          <button className="password-toggle" type="button" aria-label={visible?"Скрыть пароль":"Показать пароль"}
            title={visible?"Скрыть пароль":"Показать пароль"} onClick={()=>setVisible(value=>!value)}>
            {visible?<EyeOff size={19} aria-hidden="true"/>:<Eye size={19} aria-hidden="true"/>}
          </button>
        </div>
        {registration&&<p id="password-help" className="small">От 8 символов.</p>}
        <ErrorBox error={fault}/>
        <button className="btn" disabled={busy}>{busy?"Подождите…":registration?"Зарегистрироваться":"Войти"}</button>
      </form></>}
      {emailEnabled&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{setFault("");setByEmail(!byEmail);}}>{byEmail?"Вернуться к паролю":"Получить код на почту"}</button>}
      <p className="small account-alternate">{registration?"Уже есть аккаунт?":"Впервые в Yupin?"}{" "}
        <a className="text-btn" href={registration?"/login/":"/register/"}>{registration?"Войти":"Создать аккаунт"}</a>
      </p>
    </div>
  </section>;
}

interface CustomerOrders {
  items:{id:number;number:string;status:string;total:number;created_at:string;tracking_url:string}[];
  page:number;
  pages:number;
}
export function CustomerAccount({username,page,requestPage,canLink}:{canLink?:boolean;username:string;page:string;requestPage:string}){
  const orders=useLoad<CustomerOrders>("/api/account/orders?page="+encodeURIComponent(page));
  const [fault,setFault]=useState("");
  const [busy,setBusy]=useState(false);
  async function signOut(){
    setBusy(true);setFault("");
    try{await api("/api/logout",{});location.assign("/login/");}
    catch(error){setFault(errorText(error));setBusy(false);}
  }
  return <section className="customer-area">
    <header className="page-head">
      <h1 className="page-title">Мои заказы</h1>
      <div className="account-actions">
        <span className="small">{username}</span>
        <button className="btn secondary" onClick={signOut} disabled={busy}>Выйти</button>
      </div>
    </header>
    {canLink&&<details className="desk-disclosure"><summary>Привязать почту</summary><div className="mt-4"><EmailEntry link/></div></details>}
    <ErrorBox error={fault||orders.error}/>
    {!orders.data&&!orders.error&&<p className="loading" role="status">Загружаем заказы…</p>}
    {orders.data&&(orders.data.items.length?
      <section aria-label="Список заказов">
        <ul className="list record-list">
          {orders.data.items.map(order=><li className="list-row" key={order.id}>
            <a className="record-link" href={order.tracking_url}>
              <span className="order-link">Заказ № {order.number}</span>
              <time className="small" dateTime={order.created_at}>{date(order.created_at)}</time>
            </a>
            <span className="status">{order.status}</span>
            <strong>{money(order.total)}</strong>
          </li>)}
        </ul>
        <Pager data={orders.data} target="/account/"/>
      </section>:
      <section className="empty"><h2>У вас пока нет заказов</h2><p>Здесь появятся покупки, оформленные после входа в аккаунт.</p><a className="btn" href="/?page=1#catalog">Смотреть каталог</a></section>)}
    <div id="requests"><RequestsList staff={false} page={requestPage}/></div>
  </section>;
}
