"use client";

import {Link2, ShoppingBag, UserRound} from "lucide-react";
import {type ReactNode, useState} from "react";
import {useCart} from "./shop-cart";
import {api,ErrorBox,errorText} from "./ui";
import "./header-profile.css";

function Brand(){
  return <a className="brand" href="/" aria-label="Yupin — на главную"><i className="brand-mark" aria-hidden="true"><i/><i/><i/><i/></i>Yupin</a>;
}

export function Shell({children}: {children: ReactNode}) {
  const count = useCart()?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  return <>
    <a className="skip" href="#main">Перейти к содержимому</a>
    <header className="site-header">
      <div className="wrap header-inner">
        <Brand/>
        <nav className="site-nav" aria-label="Основное меню">
          <a href="/#catalog">Каталог</a>
          <a className="header-request" href="/request/"><Link2 className="ico" aria-hidden="true"/>Заказать по ссылке</a>
        </nav>
        <div className="header-actions">
          <a className="profile-link" href="/account/" aria-label="Личный кабинет"><UserRound className="ico" aria-hidden="true"/></a>
          <a className="cart-link" href="/cart/" aria-label={`Корзина, товаров: ${count}`}>
            <ShoppingBag className="ico" aria-hidden="true"/><span id="cart-count" aria-hidden="true">{count}</span>
          </a>
        </div>
      </div>
    </header>
    <main id="main" className="wrap">{children}</main>
    <footer className="wrap site-footer"><Brand/><nav aria-label="Ссылки в подвале"><a href="/#catalog">Каталог</a><a href="/request/">Заказать по ссылке</a></nav></footer>
  </>;
}

export function BuyerNav({active}:{active:string}){
  const [fault,setFault]=useState("");
  const [busy,setBusy]=useState(false);
  return <>
    <nav className="buyer-nav" aria-label="Кабинет байера">
      {[["orders","Заказы"],["requests","Заявки"],["products","Товары"],["import","Импорт Excel"],["chat-import","Перенос из чата"]].map(([route,label])=><a href={`/buyer/${route}/`} key={route} aria-current={active===route?"page":undefined}>{label}</a>)}
      <button disabled={busy} type="button" onClick={async()=>{
        setBusy(true);setFault("");
        try{await api("/api/logout",{});location.assign("/login/");}
        catch(error){setFault(errorText(error));setBusy(false);}
      }}>Выйти</button>
    </nav>
    <ErrorBox error={fault}/>
  </>;
}
