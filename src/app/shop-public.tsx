"use client";

import {useEffect, useRef, useState, type FormEvent, type ReactNode} from "react";
import type {Photo} from "@/lib/catalog";
import {HeroCarousel} from "./hero-carousel";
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
interface CartItem {id: number; name: string; price: number; thumbnail: string; quantity: number}
type ContactType = "phone" | "telegram" | "email";
interface Draft {name: string; contact_type: ContactType; contact: string}
type RequestState<T> = {data: T; error: ""} | {data: null; error: string};

const cartKey = "yupin.cart";
const checkoutKey = "yupin.checkout";
const submissionKey = "yupin.submit";
const money = new Intl.NumberFormat("ru-RU", {style: "currency", currency: "RUB", minimumFractionDigits: 0});
const contactMethods = {phone: "Телефон", telegram: "Telegram", email: "Email"};
const contactExamples = {phone: "+7 999 123-45-67", telegram: "@username", email: "name@example.com"};
const blankDraft: Draft = {name: "", contact_type: "phone", contact: ""};
const iconPaths = {
  arrow: "M4 12h15m-6-6 6 6-6 6",
  back: "M20 12H5m6-6-6 6 6 6",
  search: "M21 21l-5.2-5.2M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z",
  add: "M12 5v14M5 12h14",
};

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

function usePublicLoad<T>(url: string | null) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{url: string; revision: number; state: RequestState<T>} | null>(null);

  useEffect(() => {
    if (!url) return;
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
  }, [url, revision]);

  const current = result?.url === url && result?.revision === revision ? result.state : null;
  return {data: current?.data ?? null, error: current?.error ?? "", retry: () => setRevision(value => value + 1)};
}

function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Yupin`;
  }, [title]);
}

function readCart(): CartItem[] {
  try {
    const rows = JSON.parse(localStorage.getItem(cartKey) ?? "[]");
    if (!Array.isArray(rows)) return [];
    return rows.filter(row =>
      row && Number.isSafeInteger(row.id) && row.id > 0 &&
      Number.isSafeInteger(row.quantity) && row.quantity > 0 && row.quantity <= 999 &&
      Number.isSafeInteger(row.price) && row.price > 0 &&
      typeof row.name === "string" && typeof row.thumbnail === "string");
  } catch {
    return [];
  }
}

function writeCart(rows: CartItem[]) {
  localStorage.setItem(cartKey, JSON.stringify(rows));
  window.dispatchEvent(new CustomEvent("yupin:cart", {
    detail: rows.reduce((total, row) => total + row.quantity, 0),
  }));
}

function addToCart(item: Item, quantity = 1) {
  const rows = readCart();
  const existing = rows.find(row => row.id === item.id);
  if (existing) {
    existing.quantity = Math.min(999, existing.quantity + quantity);
  } else {
    rows.push({id: item.id, name: item.name, quantity, price: item.price, thumbnail: item.thumbnail});
  }
  try {
    writeCart(rows);
    return "Добавлено в корзину";
  } catch {
    return "Корзина недоступна. Разрешите локальное хранение в браузере.";
  }
}

function Icon({name}: {name: keyof typeof iconPaths}) {
  return <svg className="ico" aria-hidden="true" viewBox="0 0 24 24"><path d={iconPaths[name]}/></svg>;
}

function Image({url, alt, eager = false}: {url?: string; alt: string; eager?: boolean}) {
  if (!url || !/^\/media\/[\da-f-]{36}\/(?:full|thumb)\/?$/i.test(url)) {
    return <span className="photo-none">Фото появится позже</span>;
  }
  return <img src={url} alt={alt} decoding="async" loading={eager ? "eager" : "lazy"}/>;
}

function Back({children}: {children: ReactNode}) {
  return <a className="back" href="/#catalog"><Icon name="back"/>{children}</a>;
}

function Empty({heading, description, link}: {heading: string; description: string; link?: string}) {
  return <section className="empty">
    <h2>{heading}</h2>
    <p className="subtle">{description}</p>
    {link && <a className="btn secondary" href="/#catalog">{link}</a>}
  </section>;
}

function PublicLoad({error, retry}: {error: string; retry: () => void}) {
  if (!error) return <p className="loading" role="status">Загружаем магазин…</p>;
  return <><Back>В каталог</Back><section className="panel stack">
    <h1 className="section-title">Не удалось открыть страницу</h1><p role="alert">{error}</p>
    <div><button className="btn secondary" type="button" onClick={retry}>Попробовать ещё раз</button></div>
  </section></>;
}

function ProductCard({item, onAdd}: {item: Item; onAdd: (item: Item) => void}) {
  const path = `/product/${item.id}/`;
  return <article className="product-card">
    <a className="card-image" href={path} aria-label={item.name}><Image url={item.thumbnail} alt={item.name}/></a>
    <div className="card-info">
      <div><a className="card-name" href={path}>{item.name}</a>
        <p className="card-summary">{item.category || item.description}</p><p className="card-price">{money.format(item.price)}</p>
      </div>
      <button className="icon-btn" type="button" aria-label={`В корзину: ${item.name}`} onClick={() => onAdd(item)}><Icon name="add"/></button>
    </div>
  </article>;
}

function Catalog({searchQuery}: {searchQuery: string}) {
  const search = new URLSearchParams(searchQuery);
  const [toast, setToast] = useState("");
  const term = search.get("q") ?? "";
  const category = search.get("category");
  const showLanding = !term && !category && !search.has("page");
  const query = new URLSearchParams({page: search.get("page") ?? "1"});
  if (term) query.set("q", term);
  if (category) query.set("category", category);
  const {data, error, retry} = usePublicLoad<CatalogPage>(showLanding ? null : `/api/products?${query}`);

  usePageTitle("Магазин вещей для дома");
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
    params.set("page", String(page));
    return `/?${params}#catalog`;
  }
  return <>
    {showLanding && <HeroCarousel/>}
    <section id="catalog" className="catalog scroll-mt-20">
      {showLanding ? <>
        <div className="section-head category-cards-heading">
          <div><h2 className="section-title">Каталог</h2></div>
          <form action="/#catalog" role="search" className="search">
            <input type="search" name="q" placeholder="Поиск по товарам" aria-label="Поиск по товарам"/>
            <button aria-label="Найти товары"><Icon name="search"/></button>
          </form>
        </div>
        <div className="category-cards">
          {[
            {name: "Для дома", image: "/catalog/table-lamp.webp"},
            {name: "Для кухни", image: "/catalog/wooden-rolling-pin.webp"},
          ].map(item => <a key={item.name} className="category-card" href={`/?${new URLSearchParams({category: item.name})}#catalog`}>
            <img src={item.image} alt="" loading="lazy"/>
            <span className="category-card-copy">
              <strong>{item.name}</strong><span className="category-card-action">Смотреть <Icon name="arrow"/></span>
            </span>
          </a>)}
        </div>
        <div className="category-all"><a className="btn secondary" href="/?page=1#catalog">Все товары <Icon name="arrow"/></a></div>
      </> : data ? <>
      <div className="page-head section-head">
        <div><h2 className="section-title">Каталог</h2><span className="small" aria-label="Найдено товаров">{data.total}</span></div>
        <form action="/#catalog" role="search" className="search">
          <input type="search" name="q" defaultValue={term} placeholder="Поиск по товарам" aria-label="Поиск по товарам"/>
          {category && <input type="hidden" name="category" value={category}/>}
          <button aria-label="Найти товары"><Icon name="search"/></button>
        </form>
      </div>
      <nav className="category-nav" aria-label="Категории товаров">
        {[["","Все товары"],["Для дома","Для дома"],["Для кухни","Для кухни"]].map(([value,label])=>{
          const filters=new URLSearchParams();
          if(term)filters.set("q",term);
          if(value)filters.set("category",value);
          else filters.set("page","1");
          return <a key={value} className="category-link" aria-current={(category??"")===value?"page":undefined}
            href={`/${filters.size?"?"+filters:""}#catalog`}>{label}</a>;
        })}
      </nav>
      {data.items.length ? <div className="product-grid">
        {data.items.map(item => <ProductCard key={item.id} item={item} onAdd={product => setToast(addToCart(product))}/>)}
      </div> : <Empty heading={term ? "Товары не найдены" : "Витрина пока пуста"}
        description={term ? "Попробуйте другое название или посмотрите весь каталог." : "Опубликованные товары появятся здесь."}
        link={term || category ? "Весь каталог" : undefined}/>}
      {data.pages > 1 && <nav className="pager" aria-label="Страницы списка">
        {data.page > 1 && <a className="page-link" href={pageURL(data.page - 1)}>Назад</a>}
        <span className="small">Страница {data.page} из {data.pages}</span>
        {data.page < data.pages && <a className="page-link" href={pageURL(data.page + 1)}>Далее</a>}
      </nav>}
      </> : <PublicLoad error={error} retry={retry}/>}
    </section>
    <p className={toast ? "toast" : "sr-only"} role="status">{toast}</p>
  </>;
}

function Stepper({name, quantity, change, disabled}: {
  name: string; quantity: number; change: (quantity: number) => void; disabled?: boolean;
}) {
  return <div className="stepper" aria-label={`Количество: ${name}`}>
    <button type="button" aria-label="Уменьшить количество" disabled={disabled || quantity === 1} onClick={() => change(quantity - 1)}>−</button>
    <output>{quantity}</output>
    <button type="button" aria-label="Увеличить количество" disabled={disabled || quantity === 999} onClick={() => change(quantity + 1)}>+</button>
  </div>;
}

function Product({id}: {id: string}) {
  const {data: item, error, retry} = usePublicLoad<Item>(`/api/products/${encodeURIComponent(id)}`);
  const [index, setIndex] = useState(0), [quantity, setQuantity] = useState(1), [toast, setToast] = useState("");
  usePageTitle(item?.name ?? "Карточка товара");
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
        <p className="price-large">{money.format(item.price)}</p><p className="description">{item.description}</p>
        <div className="actions"><Stepper name={item.name} quantity={quantity} change={setQuantity}/>
          <button className="btn" id="buy" type="button" onClick={() => setToast(addToCart(item, quantity))}>В корзину <Icon name="add"/></button>
        </div>
        <a className="text-btn justify-self-start" href="/cart/">Перейти в корзину</a>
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
  const [items, setItems] = useState<CartItem[] | null>(null);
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

  useEffect(() => {
    const sync = () => setItems(readCart());
    sync();
    setDraft(readDraft());
    const onStorage = (event: StorageEvent) => {
      if (event.key === cartKey || event.key === null) sync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", sync);
    };
  }, []);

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
    setItems(updated);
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
          <div className="thumb-frame"><Image url={item.thumbnail} alt={item.name}/></div>
          <div className="grow">
            <a className="list-title" href={`/product/${item.id}/`}>{item.name}</a>
            <p className="small">{money.format(item.price)} за шт.</p>
            <button className="text-btn" type="button" disabled={submitting} onClick={() => adjust(item.id, null)}>Удалить</button>
          </div>
          <Stepper name={item.name} quantity={item.quantity} disabled={submitting} change={quantity => adjust(item.id, quantity)}/>
          <strong>{money.format(item.price * item.quantity)}</strong>
        </div>)}
      </div></div>
      <form id="checkout" className="panel stack" onSubmit={submit}>
        <h2>Оформление заказа</h2>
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
          `Подтвердить ${money.format(total)}` : <>Оформить заказ <Icon name="arrow"/></>}</button>
      </form>
    </div> : <Empty heading="Ваша корзина пока пуста" description="Добавьте товары из каталога, чтобы оформить заказ." link="Перейти в каталог"/>}
  </>;
}

export function PublicShop({segments,searchQuery=""}: {segments:string[];searchQuery?:string}) {
  const [section, id] = segments;
  if (section === "product" && /^\d+$/.test(id ?? "")) return <Product key={id} id={id}/>;
  if (section === "cart") return <Cart/>;
  if (!section) return <Catalog searchQuery={searchQuery}/>;
  return <Empty heading="Страница не найдена" description="Вернитесь в каталог, чтобы продолжить покупки." link="На витрину"/>;
}
