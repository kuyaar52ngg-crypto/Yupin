"use client";

import {type ReactNode,useEffect,useState} from "react";
import {api,ErrorBox,errorText} from "./ui";
import "./header-profile.css";

function Brand(){
  return <a className="brand" href="/" aria-label="Yupin — на главную"><i className="brand-mark" aria-hidden="true"><i/><i/><i/><i/></i>Yupin</a>;
}
export function Shell({children}:{children:ReactNode}){
  const [count,setCount]=useState(0);
  useEffect(()=>{
    function read(){
      try {
        const data=JSON.parse(localStorage.getItem("yupin.cart")??"[]") as {quantity?:number}[];
        setCount(Array.isArray(data)?data.reduce((sum,item)=>sum+(Number.isSafeInteger(item?.quantity)&&item.quantity!>0?item.quantity!:0),0):0);
      } catch{setCount(0);}
    }
    read();
    window.addEventListener("storage",read);
    window.addEventListener("yupin:cart",read);
    return ()=>{window.removeEventListener("storage",read);window.removeEventListener("yupin:cart",read);};
  },[]);
  return <>
    <a className="skip" href="#main">Перейти к содержимому</a>
    <header className="site-header"><div className="wrap header-inner"><Brand/><nav className="site-nav" aria-label="Основное меню"><a href="/#catalog">Каталог</a><a className="desktop-category" href="/?category=Для+дома#catalog">Для дома</a><a className="desktop-category" href="/?category=Для+кухни#catalog">Для кухни</a></nav>
    <div className="header-actions"><a className="profile-link" href="/account/" aria-label="Личный кабинет"><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg></a><a className="cart-link" href="/cart/" aria-label={`Корзина, товаров: ${count}`}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 8h14l1 12H4L5 8Zm3 1V7a4 4 0 0 1 8 0v2"/></svg><span className="cart-label">Корзина</span> <span id="cart-count">{count}</span></a></div></div></header>
    <main id="main" className="wrap">{children}</main>
    <footer className="wrap site-footer"><Brand/><nav aria-label="Ссылки в подвале"><a href="/#catalog">Каталог</a></nav></footer>
  </>;
}
export function BuyerNav({active}:{active:string}){
  const [fault,setFault]=useState("");
  const [busy,setBusy]=useState(false);
  return <>
    <nav className="buyer-nav" aria-label="Кабинет байера">
      {[["orders","Заказы"],["products","Товары"],["import","Импорт Excel"],["chat-import","Перенос из чата"]].map(([route,label])=><a href={`/buyer/${route}/`} key={route} aria-current={active===route?"page":undefined}>{label}</a>)}
      <button disabled={busy} type="button" onClick={async()=>{
        setBusy(true);setFault("");
        try{await api("/api/logout",{});location.assign("/login/");}
        catch(error){setFault(errorText(error));setBusy(false);}
      }}>Выйти</button>
    </nav>
    <ErrorBox error={fault}/>
  </>;
}
