"use client";

import {ArrowDown, Link2, Search} from "lucide-react";
import {useState} from "react";
import {extractMarketUrl} from "@/lib/market-url";
import "./market-search.css";

export const marketKey = "yupin.market.once";
export const linkError = "Вставьте одну HTTPS-ссылку на товар с Taobao, Tmall, 1688, JD или Pinduoduo.";

export function MarketSearch({value, change, search, busy, disabled}: {
  value: string; change: (value: string) => void; search: () => void; busy?: boolean; disabled?: boolean;
}) {
  return <div className="market-search">
    <label>
      <Link2 size={20} aria-hidden="true"/>
      <input aria-label="Ссылка на товар" name="url" type="text" inputMode="url" autoComplete="off"
        placeholder="Вставьте ссылку на товар" required value={value} disabled={disabled}
        onChange={event => change(event.target.value)}
        onPaste={event => {
          const url = extractMarketUrl(event.clipboardData.getData("text"));
          if (url) {event.preventDefault(); change(url);}
        }}
        onKeyDown={event => {
          if (event.key === "Enter") {event.preventDefault(); if (!busy) search();}
        }}/>
    </label>
    <button type="button" className="btn" disabled={busy || disabled} onClick={search}>
      <Search size={17} aria-hidden="true"/>{busy ? "Ищем…" : "Найти товар"}
    </button>
  </div>;
}

export function ShopPaths({title,body,catalog}:{title:string;body:string;catalog:boolean}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  function search() {
    const url = extractMarketUrl(text);
    if (!url) {setError(linkError); return;}
    try {
      sessionStorage.setItem(marketKey, url);
    } catch {
      setError("Браузер не сохранил ссылку. Вставьте её в форме заявки.");
      return;
    }
    location.assign("/request/");
  }
  return <section className="shop-paths">
    <div className="wrap">
      <div>
        <h2>{title}</h2>
        <p className="subtle">{body}</p>
      </div>
      <div>
        <MarketSearch value={text} change={value => {setText(value); setError("");}} search={search}/>
        {error && <p role="alert">{error} <a href="/request/">Открыть форму</a></p>}
      </div>
      <a className="btn secondary" href={catalog?"#catalog":"/?page=1#catalog"}>К каталогу <ArrowDown size={17} aria-hidden="true"/></a>
    </div>
  </section>;
}
