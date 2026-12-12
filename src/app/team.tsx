"use client";

import {useState} from "react";
import {KeyRound,UserPlus} from "lucide-react";
import type {EmployeeRow} from "@/lib/employees";
import {api,ErrorBox,errorText,useLoad} from "./ui";
import "./management.css";

const endpoint="/api/buyer/employees";
const titles={buyer:"Байер-администратор",operator:"Оператор"};
export function Team({root}:{root:boolean}){
  const {data,error,reload}=useLoad<(EmployeeRow & {primary?:boolean})[]>(endpoint);
  const [fault,setFault]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [editing,edit]=useState("");
  async function submit(input:Record<string,unknown>,message:string,form?:HTMLFormElement){
    if(busy)return;
    setBusy(true);setFault("");setNotice("");
    try{
      await api(endpoint,input);
      form?.reset();edit("");reload();setNotice(message);
    }catch(e){setFault(errorText(e));}
    finally{setBusy(false);}
  }
  return <section className="management">
    <h1 className="page-title">{root?"Сотрудники":"Операторы"}</h1>
    <p className="subtle">Оператор видит заказы и контакты, отвечает покупателям и меняет статусы. {root&&"Байер также управляет товарами, заявками и операторами."}</p>
    <form className="team-add" onSubmit={e=>{
      e.preventDefault();
      const form=e.currentTarget;
      void submit({...Object.fromEntries(new FormData(form)),action:"create"},"Аккаунт создан. Вход через общую форму.",form);
    }}>
      <label className="field">Логин<input name="username" required minLength={3} maxLength={32} autoComplete="off" placeholder="Латиница и цифры"/></label>
      <label className="field">Пароль<input name="password" required type="password" autoComplete="new-password" minLength={8} maxLength={128} placeholder="От 8 символов"/></label>
      <label className="field">Роль<select name="role"><option value="operator">Оператор</option>{root&&<option value="buyer">{titles.buyer}</option>}</select></label>
      <button className="btn" disabled={busy}><UserPlus size={17}/>Добавить</button>
    </form>
    <ErrorBox error={fault||error}/><p role="status">{notice}</p>
    {data?.length===0&&<p>Пока нет сотрудников. Создайте первый аккаунт выше.</p>}
    {data?.map(({username,role,enabled,external,primary})=><article className="employee" key={username}>
      <div className="employee-info"><strong>{username}</strong><span className="small">{titles[role]} · {enabled?"Доступ открыт":"Доступ закрыт"}</span></div>
      {root&&!primary&&<button className="text-btn" disabled={busy} onClick={()=>{
        const next=role==="buyer"?"operator":"buyer";
        if(confirm("Изменить роль "+username+" на «"+titles[next]+"» и завершить сеансы?"))
          void submit({action:"role",username,role:next},"Роль изменена.");
      }}>{role==="buyer"?"Сделать оператором":"Сделать байером"}</button>}
      {!external&&<button className="text-btn" onClick={()=>edit(editing===username?"":username)}><KeyRound size={15}/> Пароль</button>}
      <button className="btn secondary" disabled={busy} onClick={()=>{
        if(enabled&&!confirm("Закрыть доступ для "+username+" и завершить сеансы?"))return;
        void submit({action:"access",username,enabled:!enabled},"Доступ обновлён.");
      }}>{enabled?"Отключить":"Включить"}</button>
      {editing===username&&<form key={username} className="reset-pass" onSubmit={e=>{
        e.preventDefault();
        void submit({action:"password",username,password:new FormData(e.currentTarget).get("password")},"Пароль изменён, прежние сеансы закрыты.",e.currentTarget);
      }}><label className="field">Новый пароль для {username}<input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password"/></label>
        <button className="btn" disabled={busy}>Сохранить пароль</button></form>}
    </article>)}
  </section>;
}
