import {digest} from "./auth";
import type {SourceMessage} from "./orders";
import {object,Problem} from "./validate";

export interface Chat {name:string; messages:SourceMessage[]}
export type ChatSource = "Telegram"|"WhatsApp"|"Вставленный текст";
const MAX_MESSAGES=5000;
function telegramText(value:unknown):string {
  if (typeof value==="string") return value;
  return Array.isArray(value)?value.map(item=>{
    if (typeof item==="string") return item;
    return item && typeof item.text==="string" ? item.text : "";
  }).join(""):"";
}
function telegram(raw:string):Chat[] {
  let root;
  try {root=object(JSON.parse(raw));} catch {throw new Problem("Выберите result.json из Telegram Desktop.");}
  const list = (value:unknown): unknown[] => {
    if(!value || typeof value!=="object") return [];
    const {list}=value as {list?:unknown};
    return Array.isArray(list)?list:[];
  };
  const candidates:unknown[]=Array.isArray(root.messages)?[root]:[...list(root.chats),...list(root.left_chats)];
  return candidates
    .filter((value):value is {name?:unknown;id?:unknown;messages:unknown[]}=>!!value && typeof value==="object" && Array.isArray((value as {messages?:unknown}).messages))
    .map(chat=>{
    const name=typeof chat.name==="string"?chat.name.slice(0,150):"Чат Telegram";
    const messages=chat.messages
      .filter((item):item is {id?:unknown;from?:unknown;actor?:unknown;date?:unknown;text?:unknown}=>!!item && typeof item==="object" && (item as {type?:unknown}).type==="message")
      .map(item=>{
        const author=String(item.from??item.actor??"").slice(0,150);
        const time=String(item.date??"").slice(0,60);
        const text=telegramText(item.text).trim().slice(0,4000);
        const id=digest(JSON.stringify([chat.id??name,item.id??null,author,time,text]));
        return {id,author,time,text};
      }).filter((item:SourceMessage)=>item.text);
    return {name,messages};
  });
}
function whatsapp(raw:string):Chat[] {
  const messages:SourceMessage[]=[];
  const header=/^\[?(\d{1,4}[./-]\d{1,2}[./-]\d{1,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)\]?\s*(?:[-–]\s*)?(.*)$/i;
  let current:SourceMessage|undefined;
  for (const line of raw.split(/\r?\n/)) {
    const clean=line.replace(/[\u200e\u200f\u202a-\u202e\u202f]/g," ");
    const match=clean.match(header);
    if (match) {
      current=undefined;
      const fields=match[3].match(/^([^:]{1,150}):\s*(.*)$/);
      if (fields) {
        current={id:"",author:fields[1].trim(),time:`${match[1]} ${match[2]}`,text:fields[2].slice(0,4000)};
        messages.push(current);
      }
    } else if (current && current.text.length<4000) current.text=(current.text+"\n"+line).slice(0,4000);
  }
  const seen=new Map<string,number>();
  const usable=messages.filter(item=>item.text.trim()&&!/^<?(?:media omitted|без медиафайлов|медиафайл не включён)>?$/i.test(item.text.trim()));
  for (const item of usable) {
    item.text=item.text.trim();
    const key=digest(JSON.stringify([item.author,item.time,item.text]));
    const occurrence=(seen.get(key)??0)+1;
    seen.set(key,occurrence);
    item.id=key+":"+occurrence;
  }
  return [{name:"Чат WhatsApp",messages:usable}];
}
export function parseChat(raw:string,format:"telegram"|"whatsapp"|"text") {
  const value=raw.replace(/^\uFEFF/,"").trim();
  if (!value || Buffer.byteLength(value)>2_000_000) throw new Problem("Выберите экспорт или вставьте текст до 2 МБ.");
  let source:ChatSource, chats:Chat[];
  if (format==="telegram") {
    source="Telegram";
    try {chats=telegram(value);} catch (error) {if(error instanceof Problem) throw error; throw new Problem("Проверьте структуру экспорта Telegram.");}
  } else if (format==="whatsapp") {
    source="WhatsApp"; chats=whatsapp(value);
  } else {
    source="Вставленный текст";
    const messages=value.split(/\r?\n\s*\r?\n/).map(block=>block.trim()).filter(Boolean).map((block,index)=>{
      const text=block.slice(0,4000);
      return {id:digest(text)+":"+index,author:"",time:"",text};
    });
    chats=[{name:"Переписка",messages}];
  }
  const nonempty=chats.filter(chat=>chat.messages.length);
  if (!nonempty.length) throw new Problem("Текстовые сообщения не найдены. Проверьте формат файла или вставьте нужный отрывок.");
  if (nonempty.length>100||nonempty.reduce((count,chat)=>count+chat.messages.length,0)>MAX_MESSAGES) throw new Problem("Экспорт слишком большой. Экспортируйте один чат или вставьте выбранный отрывок.");
  return {source,chats:nonempty};
}
