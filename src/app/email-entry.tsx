"use client";

import {useEffect,useState,type FormEvent} from "react";
import {api,ErrorBox,errorText} from "./ui";

export function EmailEntry({link=false}:{link?:boolean}){
  const [email,setEmail]=useState("");
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [fault,setFault]=useState("");
  const [wait,setWait]=useState(0);
  useEffect(()=>{
    if(!wait)return;
    const timer=setTimeout(()=>setWait(wait-1),1000);
    return ()=>clearTimeout(timer);
  },[wait]);

  async function send(fields?:FormData){
    if(busy)return;
    setBusy(true);setFault("");
    try{
      await api("/api/email",{mode:link?"link":"login",email,...(fields?Object.fromEntries(fields):{})});
      if(fields)location.replace("/account/");
      else {setSent(true);setWait(60);}
    }catch(error){setFault(errorText(error));}
    finally{setBusy(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    void send(sent?new FormData(event.currentTarget):undefined);
  }
  return <form className="stack" onSubmit={submit}>
    {!sent?<><p className="subtle">{link?"После подтверждения почты вы сможете входить по коду.":"При первом входе мы создадим профиль покупателя. Уже есть аккаунт? Войдите по паролю и привяжите почту в профиле."}</p>
      <label className="field">Электронная почта
        <input type="email" autoComplete="email" autoCapitalize="none" maxLength={254} required value={email} onChange={event=>setEmail(event.target.value)}/>
      </label></>:<>
      <p role="status" className="small break-all">Код отправлен на {email}. Он действует 10 минут.</p>
      <label className="field">Код из письма
        <input autoFocus name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required/>
      </label>
      {link&&<label className="field">Пароль аккаунта Yupin<input name="password" type="password" autoComplete="current-password" required/></label>}
    </>}
    <ErrorBox error={fault}/>
    <button className="btn" disabled={busy}>{busy?"Подождите…":!sent?"Получить код":link?"Привязать почту":"Войти"}</button>
    {sent&&<div className="flex flex-wrap gap-4">
      <button type="button" className="text-btn" disabled={busy||wait>0} onClick={()=>void send()}>{wait?"Повторить через "+wait+" с":"Отправить ещё раз"}</button>
      <button type="button" className="text-btn" disabled={busy} onClick={()=>{setSent(false);setFault("");}}>Изменить почту</button>
    </div>}
  </form>;
}
