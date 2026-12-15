"use client";

import {useEffect, useRef, useState, type FormEvent, type ReactNode, type Ref} from "react";
import {ArrowLeft, ArrowRight, ArrowUpRight, Minus, Plus, Search, ShoppingBag, Trash2} from "lucide-react";
import type {PublicSnapshot} from "@/lib/seo";
import type {Photo} from "@/lib/catalog";
import {defaultCategories} from "@/lib/collections";
import {coverHeading,coverPhoto,initialHome,isMapCover,type Home} from "@/lib/home";
import {cartLimit, readCart, useCart, writeCart, type CartItem} from "./shop-cart";
import "./store-cover.css";
import {MarketplaceMap} from "./marketplace-map";
import {ShopPaths} from "./market-search";
import {CategoryCover} from "./category-cover";
import "./category-cards.css";

interface Item {
  id: number;
  sku: string;
  name: string;
  price: number;
  description: string;
  category: string;
  thumbnail: string;
  photos: Photo[];
}
interface CatalogPage {page: number; pages: number; total: number; items: Item[]}
type ContactType = "phone" | "telegram" | "email";
interface Draft {name: string; contact_type: ContactType; contact: string}
type RequestState<T> = {data: T; error: ""} | {data: null; error: string};

const checkoutKey = "yupin.checkout";
const submissionKey = "yupin.submit";
const money = new Intl.NumberFormat("ru-RU", {style: "currency", currency: "RUB", minimumFractionDigits: 0});
const contactMethods = {phone: "Телефон", telegram: "Telegram", email: "Email"};
const contactExamples = {phone: "+7 999 123-45-67", telegram: "@username", email: "name@example.com"};
const blankDraft: Draft = {name: "", contact_type: "phone", contact: ""};
class ShopError extends Error {
  constructor(message: string, readonly details: Record<string, unknown>, readonly status: number) {
    super(message);
  }
}

async function publicApi<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    headers: {Accept: "application/json", ...(options?.body ? {"Content-Type": "application/json"} : {})},
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ShopError(payload.error || "Не удалось выполнить действие.", payload, response.status);
  }
  return payload as T;
}

function message(error: unknown) {
  return error instanceof ShopError ? error.message : "Не удалось связаться с магазином. Попробуйте ещё раз.";
}

function usePublicLoad<T>(url: string | null, initial?:T) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{url: string; revision: number; state: RequestState<T>} | null>(null);

  useEffect(() => {
    if (!url || (initial!==undefined && revision===0)) return;
    const controller = new AbortController();
    publicApi<T>(url, {signal: controller.signal})
      .then(data => setResult({url, revision, state: {data, error: ""}}))
      .catch(error => {
        if (!controller.signal.aborted) {
          const text = error instanceof ShopError && error.status === 404 ? "Товар не найден." : message(error);
          setResult({url, revision, state: {data: null, error: text}});
        }
      });
    return () => controller.abort();
  }, [url, revision, initial]);

  const current = result?.url === url && result?.revision === revision ? result.state : null;
  return {data: current?.data ?? (revision===0 ? initial : undefined) ?? null, error: current?.error ?? "", retry: () => setRevision(value => value + 1)};
}

function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Yupin`;
  }, [title]);
}

function Image({url, alt, eager = false}: {url?: string; alt: string; eager?: boolean}) {
  if (!url || !/^\/media\/[\da-f-]{36}\/(?:full|thumb)\/?$/i.test(url)) {
    return <span className="photo-none">Фото появится позже</span>;
  }
  return <img src={url} alt={alt} decoding="async" loading={eager ? "eager" : "lazy"}/>;
}

function Back({children}: {children: ReactNode}) {
  return <a className="back" href="/?page=1#catalog"><ArrowLeft className="ico" aria-hidden="true"/>{children}</a>;
}

function Empty({heading, description, link, href = "/?page=1#catalog"}: {heading: string; description: string; link?: string; href?: string}) {
  return <section className="empty">
    <h2>{heading}</h2>
    <p className="subtle">{description}</p>
    {link && <a className="btn secondary" href={href}>{link}</a>}
  </section>;
}

function PublicLoad({error, retry}: {error: string; retry: () => void}) {
  if (!error) return <p className="loading" role="status">Загружаем магазин…</p>;
  return <><Back>В каталог</Back><section className="panel stack">
    <h1 className="section-title">Не удалось открыть страницу</h1><p role="alert">{error}</p>
    <div><button className="btn secondary" type="button" onClick={retry}>Попробовать ещё раз</button></div>
  </section></>;
}

function ProductCard({item, quantity, onError}: {item: Item; quantity: number; onError: (error: string) => void}) {
  const path = `/product/${item.id}`;
  return <article className="product-card">
    <a className="card-link" href={path} aria-label={item.name}>
      <span className="card-image"><Image url={item.thumbnail} alt=""/></span>
      <div className="card-info">
        <h2 className="card-name">{item.name}</h2>
        <p className="card-price">{money.format(item.price)}</p>
      </div>
    </a>
    <p className="card-summary">{item.description || item.category}</p>
    <PurchaseControl item={item} quantity={quantity} onError={onError}/>
  </article>;
}

function categoryLink(name: string) {
  return `/?${new URLSearchParams({category: name})}#catalog`;
}

// Choose black or white using relative luminance, including custom builder colors.
function inkFor(hex:string){
  const [r,g,b]=[1,3,5].map(offset=>{
    const c=parseInt(hex.slice(offset,offset+2),16)/255;
    return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;
  });
  return 0.2126*r+0.7152*g+0.0722*b>0.179?"#000":"#fff";
}

function StoreCover({home,title}:{home:Home;title:string}){
  const photo=coverPhoto(home);
  const heading=title.trim()||coverHeading;
  const map=isMapCover(photo);
  return <section className="store-cover" data-map={map} aria-labelledby="cover-title">
    {map?<MarketplaceMap/>:<div className="cover-photo">
      <img src={photo.image} alt={photo.alt} fetchPriority="high" loading="eager"
        style={{objectPosition:"50% "+photo.position+"%"}}/>
    </div>}
    <h1 id="cover-title" className={heading===coverHeading?"cover-title":"cover-title custom-title"}>
      {heading===coverHeading?<><span>Товары</span>{" "}<span>из Китая</span></>:<span>{heading}</span>}
    </h1>
    <div className="cover-action">
      <a className="btn" href={home.sections.some(s=>s.kind==="catalog"&&s.visible)?"#catalog":"/?page=1#catalog"}>
        Смотреть каталог <ArrowRight size={20} aria-hidden="true"/>
      </a>
    </div>
  </section>;
}

export function Landing({home}:{home:Home}){
  const visible=home.sections.filter(section=>section.visible);
  const palette={"--sheet":home.background,"--on-sheet":inkFor(home.background),
    "--action":home.accent,"--on-action":inkFor(home.accent)} as React.CSSProperties;
  return <div className="landing" style={palette}>
    {!visible.some(block=>block.kind==="hero")&&<h1 className="sr-only">{coverHeading}</h1>}
    {visible.map(block=>{
      if(block.kind==="hero") return <StoreCover key={block.id} home={home} title={block.title}/>;
      if(block.kind==="request") return <ShopPaths key={block.id} title={block.title} body={block.body} catalog={visible.some(s=>s.kind==="catalog")}/>;
      if(block.kind==="banner") return <section key={block.id} className="home-banner wrap">
        {block.image&&<img src={block.image} alt="" loading="lazy"/>}
        <div><h2>{block.title}</h2><p>{block.body}</p>
          {block.link&&block.label&&<a className="btn" href={block.link}>{block.label} <ArrowRight size={18}/></a>}
        </div>
      </section>;
      return <section key={block.id} id="catalog" className="wrap catalog">
        <div className="section-head category-cards-heading">
          <h2 className="section-title">{block.title}</h2>
          <form action="/#catalog" role="search" className="search">
            <input type="search" name="q" placeholder="Поиск по товарам" aria-label="Поиск по товарам"/>
            <button aria-label="Найти товары"><Search className="ico" aria-hidden="true"/></button>
          </form>
        </div>
        <div className="category-cards" style={{"--columns":home.columns} as React.CSSProperties}>
          {home.tiles.filter(tile=>tile.visible).map(({name,image})=>
            <a key={name} className={image?"category-card":"category-text-card"} href={categoryLink(name)}>
              {image&&<CategoryCover image={image} columns={home.columns}/>}
              <span className={image?"category-card-copy":"spread"}><strong>{name}</strong><ArrowUpRight className="ico" aria-hidden="true"/></span>
            </a>)}
        </div>
        <div className="category-all"><a className="btn" href="/?page=1#catalog">Все товары <ArrowRight className="ico" aria-hidden="true"/></a></div>
      </section>;
    })}
  </div>;
}

function Catalog({searchQuery,home,initial}: {searchQuery: string;home:Home;initial?:CatalogPage}) {
  const search = new URLSearchParams(searchQuery);
  const [toast, setToast] = useState("");
  const items = useCart();
  const quantities = new Map(items?.map(item => [item.id, item.quantity]));
  const term = search.get("q") ?? "";
  const category = search.get("category");
  const showLanding = !term && !category && !search.has("page");
  const query = new URLSearchParams({page: search.get("page") ?? "1"});
  if (term) query.set("q", term);
  if (category) query.set("category", category);
  const {data, error, retry} = usePublicLoad<CatalogPage>(showLanding ? null : `/api/products?${query}`,initial);

  const categoryList = usePublicLoad<string[]>(showLanding ? null : "/api/categories",home.tiles.length?home.tiles.map(tile=>tile.name):undefined);
  const categories = categoryList.data ?? defaultCategories;

  useEffect(() => {
    if (data && location.hash === "#catalog") document.getElementById("catalog")?.scrollIntoView();
  }, [data]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2700);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function pageURL(page: number) {
    const params = new URLSearchParams(query);
    if (category && page===1) params.delete("page");
    else params.set("page", String(page));
    return `/?${params}#catalog`;
  }
  if(showLanding) return <Landing home={home}/>;
  return <>
    <section id="catalog" className="catalog">
      {data ? <>
      <div className="page-head section-head">
        <div><h1 className="section-title">{category && categories.includes(category) ? category : "Каталог"}</h1><span className="small" aria-label="Найдено товаров">{data.total}</span></div>
        <form action="/#catalog" role="search" className="search">
          <input type="search" name="q" defaultValue={term} placeholder="Поиск по товарам" aria-label="Поиск по товарам"/>
          {category && <input type="hidden" name="category" value={category}/>}
          <button aria-label="Найти товары"><Search className="ico" aria-hidden="true"/></button>
        </form>
      </div>
      <nav className="category-nav" aria-label="Категории товаров">
        {["", ...categories].map(value => {
          const filters=new URLSearchParams();
          if(term)filters.set("q",term);
          if(value)filters.set("category",value);
          else filters.set("page","1");
          return <a key={value} className="category-link" aria-current={(category??"")===value?"page":undefined}
            href={`/${filters.size?"?"+filters:""}#catalog`}>{value || "Все товары"}</a>;
        })}
      </nav>
      {data.items.length ? <div className="product-grid">
        {data.items.map(item => <ProductCard key={item.id} item={item} quantity={quantities.get(item.id) ?? 0} onError={setToast}/>)}
      </div> : category && !term ? <Empty heading="В этой рубрике пока нет товаров"
        description="Если у вас есть ссылка на товар, отправьте её байеру."
        link="Оставить заявку" href="/request/"/> : <Empty heading={term ? "Товары не найдены" : "Витрина пока пуста"}
        description={term ? "Попробуйте другое название или посмотрите весь каталог." : "Опубликованные товары появятся здесь."}
        link={term || category ? "Весь каталог" : undefined}/>}
      {data.pages > 1 && <nav className="pager" aria-label="Страницы списка">
        {data.page > 1 && <a className="page-link" href={pageURL(data.page - 1)}>Назад</a>}
        <span className="small">Страница {data.page} из {data.pages}</span>
        {data.page < data.pages && <a className="page-link" href={pageURL(data.page + 1)}>Далее</a>}
      </nav>}
      </> : <PublicLoad error={error} retry={retry}/>}
    </section>
    {categoryList.error && <div className="wrap"><PublicLoad error={categoryList.error} retry={categoryList.retry}/></div>}
    <p className={toast ? "toast" : "sr-only"} role="status">{toast}</p>
  </>;
}

function Stepper({name, quantity, change, disabled, increaseRef}: {
  name: string; quantity: number; change: (quantity: number) => void; disabled?: boolean; increaseRef?: Ref<HTMLButtonElement>;
}) {
  return <div className="stepper" role="group" aria-label={`Количество: ${name}`}>
    <button type="button" aria-label="Уменьшить количество" disabled={disabled || quantity === 1} onClick={() => change(quantity - 1)}><Minus className="ico" aria-hidden="true"/></button>
    <output>{quantity}</output>
    <button ref={increaseRef} type="button" aria-label="Увеличить количество" disabled={disabled || quantity === cartLimit} onClick={() => change(quantity + 1)}><Plus className="ico" aria-hidden="true"/></button>
  </div>;
}

function PurchaseControl({item, quantity, onError}: {item: Item; quantity: number; onError: (error: string) => void}) {
  const focusAfterUpdate = useRef(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const increaseButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!focusAfterUpdate.current) return;
    focusAfterUpdate.current = false;
    (quantity ? increaseButton : addButton).current?.focus();
  }, [quantity]);

  function adjust(delta: number | null) {
    const rows = readCart();
    const existing = rows.find(row => row.id === item.id);
    const next = Math.min(cartLimit, Math.max(1, (existing?.quantity ?? 0) + (delta ?? 0)));
    try {
      if (delta === null) {
        focusAfterUpdate.current = true;
        writeCart(rows.filter(row => row.id !== item.id));
      } else if (existing) {
        existing.quantity = next;
        writeCart(rows);
      } else {
        focusAfterUpdate.current = true;
        writeCart([...rows, {id: item.id, name: item.name, quantity: next, price: item.price, thumbnail: item.thumbnail}]);
      }
      onError("");
    } catch {
      focusAfterUpdate.current = false;
      onError("Корзина недоступна. Разрешите локальное хранение в браузере.");
    }
  }

  return <div className="purchase-control">
    {quantity ? <>
      <Stepper name={item.name} quantity={quantity} change={value => adjust(value - quantity)} increaseRef={increaseButton}/>
      <button className="remove-from-cart" type="button" aria-label={`Убрать из корзины: ${item.name}`} onClick={() => adjust(null)}>
        <Trash2 className="ico" aria-hidden="true"/>
      </button>
    </> : <button ref={addButton} className="btn" type="button" aria-label={`В корзину: ${item.name}`} onClick={() => adjust(1)}>
      <ShoppingBag className="ico" aria-hidden="true"/>В корзину
    </button>}
  </div>;
}

function Product({id,initial}: {id: string;initial?:Item}) {
  const {data: item, error, retry} = usePublicLoad<Item>(`/api/products/${encodeURIComponent(id)}`,initial);
  const [index, setIndex] = useState(0), [toast, setToast] = useState("");
  const quantity = useCart()?.find(row => row.id === item?.id)?.quantity ?? 0;
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2700);
    return () => window.clearTimeout(timer);
  }, [toast]);
  if (!item) return <PublicLoad error={error} retry={retry}/>;

  return <>
    <Back>В каталог</Back>
    <article className="detail-layout">
      <div>
        <div className="media-stage" id="stage"><Image url={item.photos[index]?.url || item.thumbnail} alt={item.name} eager/></div>
        {item.photos.length > 1 && <div className="gallery">
          {item.photos.map((photo, position) => <button type="button" key={photo.id} aria-label={`Показать фото ${position + 1}`}
            aria-pressed={index === position} onClick={() => setIndex(position)}>
            <Image url={photo.thumbnail} alt=""/>
          </button>)}
        </div>}
      </div>
      <div className="detail-info">
        <p className="sku">Артикул {item.sku}</p>
        <h1 className="display">{item.name}</h1>
        <p className="price-large">{money.format(item.price)}</p>
        <PurchaseControl item={item} quantity={quantity} onError={setToast}/>
        {quantity>0&&<a className="text-btn justify-self-start" href="/cart/">Перейти в корзину</a>}
        {item.description&&<div className="product-description"><h2>Описание</h2><p className="description">{item.description}</p></div>}
      </div>
    </article>
    <p className={toast ? "toast" : "sr-only"} role="status">{toast}</p>
  </>;
}

function sessionGet(key: string): string | null {
  try {return sessionStorage.getItem(key);} catch {return null;}
}

function sessionSet(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {}
}

function readDraft(): Draft {
  try {
    const saved = JSON.parse(sessionGet(checkoutKey) ?? "null");
    if (saved && typeof saved.name === "string" && typeof saved.contact === "string" &&
      Object.hasOwn(contactMethods, saved.contact_type)) return saved;
  } catch {}
  return blankDraft;
}

function Cart() {
  const items = useCart();
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reconfirm, setReconfirm] = useState(false);
  const pending = useRef(false);
  const errorBox = useRef<HTMLParagraphElement>(null);
  const previous = useRef<{fingerprint: string; id: string} | null>(null);
  const session = useRef<Promise<unknown> | null>(null);
  const total = items?.reduce((sum, item) => sum + item.price * item.quantity, 0) ?? 0;
  usePageTitle("Корзина");

  useEffect(() => setDraft(readDraft()), []);

  useEffect(() => {
    if (error) errorBox.current?.focus();
  }, [error]);

  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    const updated = {...draft, [key]: value};
    setDraft(updated);
    sessionSet(checkoutKey, JSON.stringify(updated));
  }

  function updateItems(updated: CartItem[]) {
    writeCart(updated);
  }

  function adjust(id: number, quantity: number | null) {
    const updated = quantity === null
      ? readCart().filter(item => item.id !== id)
      : readCart().map(item => item.id === id ? {...item, quantity} : item);
    try {
      updateItems(updated);
      setError("");
    } catch {
      setError("Не удалось обновить корзину. Проверьте доступность локального хранения.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const current = readCart();
    if (!current.length) return;
    const payload = {...draft, items: current.map(({id, quantity, price}) => ({id, quantity, price}))};
    const fingerprint = JSON.stringify(payload);
    let saved = previous.current;
    if (!saved) {
      try {saved = JSON.parse(sessionGet(submissionKey) ?? "null");} catch {}
    }
    const requestId = saved?.fingerprint === fingerprint ? saved.id : crypto.randomUUID();
    previous.current = {fingerprint, id: requestId};
    sessionSet(submissionKey, JSON.stringify(previous.current));
    setError("");
    setSubmitting(true);
    pending.current = true;

    try {
      session.current ??= publicApi("/api/session").catch(error => {
        session.current = null;
        throw error;
      });
      await session.current;
      const order = await publicApi<{tracking_url: string}>("/api/orders", {
        method: "POST",
        body: JSON.stringify({...payload, request_id: requestId}),
      });
      try {updateItems([]);} catch {}
      sessionSet(submissionKey, null);
      sessionSet(checkoutKey, null);
      sessionSet("yupin.justOrdered", order.tracking_url);
      location.assign(order.tracking_url);
    } catch (caught) {
      const details = caught instanceof ShopError ? caught.details : null;
      if (details?.code === "price_changed" && Array.isArray(details.items) && typeof details.total === "number") {
        const prices = new Map<number, number>(details.items.map(({id, price}) => [id, price]));
        try {
          updateItems(readCart().map(row => ({...row, price: prices.get(row.id) ?? row.price})));
          setReconfirm(true);
          setError(`Цена изменилась. Новый итог — ${money.format(details.total)}. Проверьте сумму и подтвердите заказ.`);
        } catch {setError("Не удалось обновить цены в корзине. Разрешите локальное хранение и попробуйте снова.");}
      } else if (details?.code === "unavailable") {
        const unavailable = Array.isArray(details.ids) ? details.ids : [];
        const names = current.filter(item => unavailable.includes(item.id)).map(item => item.name);
        setError(names.length ? `Товары сняты с витрины: ${names.join(", ")}. Удалите их из корзины.` : message(caught));
      } else setError(message(caught));
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  return <>
    <Back>Продолжить покупки</Back><div className="page-head"><h1 className="page-title">Корзина</h1><a className="text-btn" href="/account/">Мои заказы</a></div>
    {items === null ? <p className="loading" role="status">Загружаем корзину…</p> : items.length ? <div className="checkout-layout">
      <div className="stack"><div id="cart-list" className="list">
        {items.map(item => <div key={item.id} className="list-row cart-row">
          <div className="thumb-frame"><Image url={item.thumbnail} alt=""/></div>
          <div className="grow">
            <a className="list-title" href={`/product/${item.id}/`}>{item.name}</a>
            <p className="small">{money.format(item.price)} за шт.</p>
            <button className="text-btn" type="button" disabled={submitting} onClick={() => adjust(item.id, null)}>Удалить</button>
          </div>
          <Stepper name={item.name} quantity={item.quantity} disabled={submitting} change={quantity => adjust(item.id, quantity)}/>
          <strong className="line-total">{money.format(item.price * item.quantity)}</strong>
        </div>)}
      </div></div>
      <form id="checkout" className="panel stack" onSubmit={submit}>
        <h2>Оформление заказа</h2>
        <p className="subtle">Байер свяжется с вами, чтобы уточнить доставку.</p>
        <label className="field">Имя<input name="name" required maxLength={120} autoComplete="given-name"
          value={draft.name} onChange={event => updateDraft("name", event.currentTarget.value)}/></label>
        <label className="field">Способ связи<select name="contact_type" value={draft.contact_type}
          onChange={event => updateDraft("contact_type", event.currentTarget.value as ContactType)}>
          {Object.entries(contactMethods).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
        </select></label>
        <label className="field">{contactMethods[draft.contact_type]}
          <input name="contact" required maxLength={254} placeholder={contactExamples[draft.contact_type]}
            autoComplete={draft.contact_type === "phone" ? "tel" : draft.contact_type === "email" ? "email" : "off"}
            type={draft.contact_type === "phone" ? "tel" : draft.contact_type === "email" ? "email" : "text"}
            value={draft.contact} onChange={event => updateDraft("contact", event.currentTarget.value)}/>
        </label>
        <div className="total-row">Итого <output id="cart-total">{money.format(total)}</output></div>
        {error && <p id="form-error" className="error" role="alert" tabIndex={-1} ref={errorBox}>{error}</p>}
        <button className="btn" type="submit" disabled={submitting}>{submitting ? "Отправляем…" : reconfirm ?
          `Подтвердить ${money.format(total)}` : <>Оформить заказ <ArrowRight className="ico" aria-hidden="true"/></>}</button>
      </form>
    </div> : <Empty heading="Ваша корзина пока пуста" description="Добавьте товары из каталога, чтобы оформить заказ." link="Перейти в каталог"/>}
  </>;
}

export function PublicShop({segments,searchQuery="",home=initialHome,initial}: {segments:string[];searchQuery?:string;home?:Home;initial?:PublicSnapshot}) {
  const [section, id] = segments;
  if (section === "product" && /^\d+$/.test(id ?? "")) return <Product key={id} id={id} initial={initial?.product}/>;
  if (section === "cart") return <Cart/>;
  if (!section) return <Catalog searchQuery={searchQuery} home={home} initial={initial?.catalog}/>;
  return <Empty heading="Страница не найдена" description="Вернитесь в каталог, чтобы продолжить покупки." link="На витрину"/>;
}
