"use client";

import {useMemo, useState, type FormEvent} from "react";
import {useRouter} from "next/navigation";
import type {Chat, ChatSource} from "@/lib/chat";
import type {SourceMessage} from "@/lib/orders";
import {api, ErrorBox, errorText, money} from "./ui";
import "./management.css";

type Format = "telegram" | "whatsapp" | "text";
type ContactType = "email" | "phone" | "telegram";
type Item = {key: number; name: string; price: string; quantity: string};
type OrderDraft = {
  name: string;
  contact_type: ContactType;
  contact: string;
  items: {name: string; price: number; quantity: number}[];
  messages: SourceMessage[];
  source: ChatSource;
};
type ChatPreview = {chats: Chat[]; source: ChatSource};
type ImportedOrder = {order: {id: number}; duplicate: boolean};

const sources: Record<Format, {label: string; hint: string; accept?: string}> = {
  telegram: {label: "Telegram Desktop", hint: "Откройте меню чата, выберите «Экспорт истории чата» и формат JSON. Загрузите result.json.", accept: ".json,application/json"},
  whatsapp: {label: "WhatsApp", hint: "В чате выберите «Экспорт чата» без медиа. Если архив скачался в ZIP, сначала распакуйте его и выберите TXT.", accept: ".txt,text/plain"},
  text: {label: "Вставить текст", hint: "Скопируйте нужный фрагмент. Разделяйте сообщения пустой строкой."},
};
const contactLabels: Record<ContactType, string> = {email: "Email", phone: "Телефон", telegram: "Telegram"};
const MAX_SELECTED = 40;
const PAGE_SIZE = 30;
const MAX_SOURCE_BYTES = 2_000_000;
const emptyItem = (key: number): Item => ({key, name: "", price: "", quantity: "1"});

export function ChatImport() {
  const router = useRouter();
  const [format, setFormat] = useState<Format>("telegram");
  const [file, setFile] = useState<File | null>(null);
  const [pasted, setPasted] = useState("");
  const [preview, setPreview] = useState<ChatPreview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [orderError, setOrderError] = useState("");
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  const [chatIndex, setChatIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [contactType, setContactType] = useState<ContactType>("email");
  const [items, setItems] = useState([emptyItem(1)]);
  const [nextItemKey, setNextItemKey] = useState(2);
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const [saved, setSaved] = useState<ImportedOrder | null>(null);
  const chat = preview?.chats[chatIndex];
  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("ru");
    return (chat?.messages ?? []).filter(message => !needle || [message.text, message.author, message.time]
      .some(value => value.toLocaleLowerCase("ru").includes(needle))).slice().reverse();
  }, [chat, query]);
  const shown = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const selectedIds = new Set(selected);

  async function loadPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setPreviewError("");
    setOrderError("");
    setBusy("preview");
    try {
      if (file && file.size > MAX_SOURCE_BYTES && format !== "text") throw new Error("Выберите файл до 2 МБ.");
      const raw = format === "text" ? pasted : await file?.text();
      if (!raw?.trim()) throw new Error(format === "text" ? "Вставьте текст переписки." : "Выберите файл переписки.");
      if (new Blob([raw]).size > MAX_SOURCE_BYTES) throw new Error("Переписка слишком большая. Выберите один чат или вставьте нужный отрывок.");
      const result = await api<ChatPreview>("/api/buyer/chat-import/preview", {raw, format});
      setPreview(result);
      setChatIndex(0);
      setSelected([]);
      setQuery("");
      setPage(1);
      setDraft(null);
    } catch (error) {
      setPreviewError(errorText(error));
    } finally {
      setBusy(null);
    }
  }

  function reviewOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview || !chat || busy) return;
    if (!selected.length) {
      setOrderError("Выберите хотя бы одно сообщение из переписки.");
      return;
    }
    const values = new FormData(event.currentTarget);
    const name = String(values.get("name") ?? "").trim();
    const contact = String(values.get("contact") ?? "").trim();
    if (!name || !contact || items.some(item => !item.name.trim())) {
      setOrderError("Заполните имя, контакт и названия позиций.");
      return;
    }
    setOrderError("");
    setDraft({
      source: preview.source,
      messages: chat.messages.filter(message => selectedIds.has(message.id)),
      name,
      contact_type: contactType,
      contact,
      items: items.map(item => ({name: item.name.trim(), price: Number(item.price), quantity: Number(item.quantity)})),
    });
  }

  async function confirmOrder() {
    if (!draft || busy || saved) return;
    setOrderError("");
    setBusy("save");
    try {
      const result = await api<ImportedOrder>("/api/buyer/chat-import/confirm", draft);
      setSaved(result);
      if (!result.duplicate) router.push(`/buyer/orders/${result.order.id}/`);
    } catch (error) {
      setOrderError(errorText(error));
    } finally {
      setBusy(null);
    }
  }

  function editItem(key: number, field: "name" | "price" | "quantity", value: string) {
    setItems(rows => rows.map(item => item.key === key ? {...item, [field]: value} : item));
  }

  return <>
    <header className="page-head">
      <h1 className="page-title">Заказ из переписки</h1>
    </header>

    <form className="panel stack" onSubmit={loadPreview}>
      <h2>Загрузить переписку</h2>
      <div className="form-grid">
        <label className="field">Источник
          <select value={format} disabled={!!busy || !!draft} onChange={event => {
            setFormat(event.target.value as Format);
            setFile(null);
            setPreview(null);
            setPreviewError("");
            setOrderError("");
          }}>
            {Object.entries(sources).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
          </select>
        </label>
        {format !== "text" && <label className="field">Файл переписки
          <input className="min-w-0" type="file" key={format} accept={sources[format].accept} required disabled={!!busy || !!draft} onChange={event => {
            setFile(event.target.files?.[0] ?? null);
            setPreview(null);
            setPreviewError("");
            setOrderError("");
          }} />
        </label>}
      </div>
      {format === "text" && <label className="field">Текст переписки
        <textarea rows={6} required value={pasted} disabled={!!busy || !!draft}
          onChange={event => {
            setPasted(event.target.value);
            setPreview(null);
            setPreviewError("");
            setOrderError("");
          }} />
      </label>}
      <p className="small">{sources[format].hint}</p>
      <ErrorBox error={previewError} />
      <div><button className="btn" type="submit" disabled={!!busy || !!draft}>{busy === "preview" ? "Читаем переписку…" : "Показать сообщения"}</button></div>
    </form>

    {preview && <div className="grid items-start gap-6 py-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="panel stack" aria-labelledby="source-messages">
        <div className="spread">
          <h2 id="source-messages">Сообщения из переписки</h2>
          <span className="status" aria-live="polite">Выбрано {selected.length} из {MAX_SELECTED}</span>
        </div>
        <p className="small">Отметьте нужные договорённости. Эти сообщения увидит только байер.</p>
        {preview.chats.length > 1 && <label className="field">Чат
          <select value={chatIndex} disabled={!!draft} onChange={event => {
            setChatIndex(Number(event.target.value));
            setSelected([]);
            setPage(1);
            setQuery("");
          }}>
            {preview.chats.map((entry, index) => <option key={index} value={index}>{entry.name} · {entry.messages.length}</option>)}
          </select>
        </label>}
        <label className="field">Поиск по сообщениям
          <input type="search" disabled={!!draft} value={query} onChange={event => {setQuery(event.target.value);setPage(1);}} />
        </label>
        {shown.length ? <ul className="grid gap-2">
          {shown.map(message => {
            const checked = selectedIds.has(message.id);
            return <li key={message.id}>
              <label className="flex min-w-0 cursor-pointer items-start gap-3 rounded border border-[var(--line)] px-3 py-2.5 has-checked:bg-[var(--soft)]">
                <input className="mt-1 size-4 shrink-0 accent-[var(--green)]" type="checkbox" checked={checked}
                  disabled={!!draft || (!checked && selected.length >= MAX_SELECTED)}
                  onChange={event => {
                    const keep = event.target.checked;
                    setSelected(previous => keep ? [...previous, message.id] : previous.filter(id => id !== message.id));
                    setOrderError("");
                  }} />
                <span className="grid min-w-0 gap-1">
                  {(message.author || message.time) && <span className="small wrap-anywhere">{[message.author, message.time].filter(Boolean).join(" · ")}</span>}
                  <span className="whitespace-pre-wrap wrap-anywhere text-sm">{message.text}</span>
                </span>
              </label>
            </li>;
          })}
        </ul> : <p className="small" role="status">Сообщения по этому запросу не найдены.</p>}
        {matches.length > PAGE_SIZE && <nav className="spread" aria-label="Страницы сообщений">
          <button className="btn secondary" type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Назад</button>
          <span className="small">Страница {page} из {Math.ceil(matches.length / PAGE_SIZE)}</span>
          <button className="btn secondary" type="button" disabled={page * PAGE_SIZE >= matches.length} onClick={() => setPage(value => value + 1)}>Далее</button>
        </nav>}
      </section>

      <section className="panel stack" aria-labelledby="imported-order-title">
        <h2 id="imported-order-title">Данные заказа</h2>
        <form className="stack" onSubmit={reviewOrder} hidden={!!draft}>
          <label className="field">Имя покупателя<input name="name" maxLength={120} required /></label>
          <div className="form-grid">
            <label className="field">Тип контакта
              <select value={contactType} onChange={event => setContactType(event.target.value as ContactType)}>
                {Object.entries(contactLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="field">{contactLabels[contactType]}
              <input name="contact" type={contactType === "email" ? "email" : contactType === "phone" ? "tel" : "text"} maxLength={254} required />
            </label>
          </div>
          <fieldset className="grid min-w-0 gap-3">
            <legend className="mb-2 font-semibold">Позиции</legend>
            {items.map((item, index) => <div className="grid gap-2 rounded border border-[var(--line)] p-3" key={item.key}>
              <label className="field">Товар {index + 1}
                <input required maxLength={160} value={item.name} onChange={event => editItem(item.key, "name", event.target.value)} />
              </label>
              <div className="form-grid">
                <label className="field">Количество
                  <input type="number" required min={1} max={999} step={1} value={item.quantity} onChange={event => editItem(item.key, "quantity", event.target.value)} />
                </label>
                <label className="field">Согласованная цена, ₽
                  <input type="number" required min={1} max={99_999_999} step={1} value={item.price} onChange={event => editItem(item.key, "price", event.target.value)} />
                </label>
              </div>
              {items.length > 1 && <div><button type="button" className="text-btn" onClick={() => setItems(rows => rows.filter(row => row.key !== item.key))}>Удалить позицию {index + 1}</button></div>}
            </div>)}
            <div><button className="btn secondary" type="button" disabled={items.length >= 50} onClick={() => {
              setItems(rows => [...rows, emptyItem(nextItemKey)]);
              setNextItemKey(key => key + 1);
            }}>Добавить позицию</button></div>
          </fieldset>
          <button className="btn" type="submit">Проверить заказ</button>
        </form>

        {draft && !saved && <div className="stack">
          <p className="wrap-anywhere"><strong>{draft.name}</strong><br />{contactLabels[draft.contact_type]} · {draft.contact}</p>
          <ul className="grid gap-2">
            {draft.items.map((item, index) => <li className="spread border-b border-[var(--line)] pb-2" key={index}>
              <span className="wrap-anywhere">{item.name}</span><strong>{item.quantity} × {money(item.price)}</strong>
            </li>)}
          </ul>
          <p><strong>Итого {money(draft.items.reduce((total, item) => total + item.price * item.quantity, 0))}</strong></p>
          <p className="small">Сообщений для байера: {draft.messages.length}. Покупателю можно будет отправить личную ссылку на заказ.</p>
          <div className="actions">
            <button className="btn" type="button" disabled={!!busy} onClick={confirmOrder}>{busy === "save" ? "Создаём заказ…" : "Создать заказ"}</button>
            <button className="btn secondary" type="button" disabled={!!busy} onClick={() => {setDraft(null);setOrderError("");}}>Редактировать</button>
          </div>
        </div>}

        {saved && <div className="notice stack" role="status">
          <p>{saved.duplicate ? "Такой набор сообщений уже перенесён в заказ." : "Заказ создан."}</p>
          <a className="text-btn" href={`/buyer/orders/${saved.order.id}/`}>Открыть заказ № {String(saved.order.id).padStart(5, "0")}</a>
          <a className="text-btn" href="/buyer/chat-import/">Перенести другой заказ</a>
        </div>}
        <ErrorBox error={orderError} />
      </section>
    </div>}
  </>;
}
