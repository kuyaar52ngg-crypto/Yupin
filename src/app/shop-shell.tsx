"use client";

import type {Home} from "@/lib/home";
import type {StaffRole} from "@/lib/auth";
import {Link2, ShoppingBag, UserRound} from "lucide-react";
import {type ReactNode, useState} from "react";
import {useCart} from "./shop-cart";
import {api,ErrorBox,errorText} from "./ui";
import "./header-profile.css";

function Brand({home}:{home:Home}){
  return <a className="brand" href="/" aria-label={home.brand+" — на главную"}>{home.logo?<img src={home.logo} width={32} height={32} alt=""/>:<i className="brand-mark" aria-hidden="true"><i/><i/><i/><i/></i>}{home.brand}</a>;
}

export function Shell({children,home}: {children: ReactNode;home:Home}) {
  const catalog=home.sections.some(s=>s.kind==="catalog"&&s.visible)?"/#catalog":"/?page=1#catalog";
  const count = useCart()?.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  return <>
    <a className="skip" href="#main">Перейти к содержимому</a>
    <header className="site-header">
      <div className="wrap header-inner">
        <Brand home={home}/>
        <nav className="site-nav" aria-label="Основное меню">
          <a href={catalog}>{home.catalogLabel}</a>
          <a className="header-request" href="/request/"><Link2 className="ico" aria-hidden="true"/>{home.requestLabel}</a>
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
    <footer className="wrap site-footer"><Brand home={home}/>{home.footer&&<p className="small">{home.footer}</p>}<nav aria-label="Ссылки в подвале"><a href={catalog}>{home.catalogLabel}</a><a href="/request/">{home.requestLabel}</a></nav></footer>
  </>;
}

export function BuyerNav({active,role}:{active:string;role:StaffRole}){
  const links=[["orders","Заказы"]];
  if(role!=="operator") links.push(["requests","Заявки"],["products","Товары"],["import","Импорт Excel"],["chat-import","Перенос из чата"],["employees",role==="buyer"?"Операторы":"Сотрудники"]);
  if(role==="superadmin") links.push(["home","Конструктор"]);

  const [fault,setFault]=useState("");
  const [busy,setBusy]=useState(false);
  return <>
    <nav className="buyer-nav" aria-label="Кабинет байера">
      {links.map(([route,label])=><a href={`/buyer/${route}/`} key={route} aria-current={active===route?"page":undefined}>{label}</a>)}
      <span className="small">{{buyer:"Байер",operator:"Оператор",superadmin:"Суперадмин"}[role]}</span>
      <button disabled={busy} type="button" onClick={async()=>{
        setBusy(true);setFault("");
        try{await api("/api/logout",{});location.assign("/login/");}
        catch(error){setFault(errorText(error));setBusy(false);}
      }}>Выйти</button>
    </nav>
    <ErrorBox error={fault}/>
  </>;
}
