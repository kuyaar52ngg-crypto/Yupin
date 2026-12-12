import {Problem} from "./validate";
import {one,store} from "./db";

export function emailEnabled(){
  return process.env.YUPIN_EMAIL_LOGIN==="1" && !!process.env.SUPABASE_URL && !!process.env.SUPABASE_PUBLISHABLE_KEY;
}

export async function linkedCustomer(id:number){
  const {db}=await store();
  return !!await one(db,"SELECT customer_id FROM customer_identities WHERE customer_id=?",id);
}

export async function emailChallenge(email:string,code?:string):Promise<string|null>{
  const unavailable=new Problem("Вход по почте временно недоступен. Попробуйте позже.",503);
  if(!emailEnabled()) throw unavailable;
  if(email.length>254||!/^\S+@[^@\s]+\.[^@\s]+$/.test(email)||email.split("@").length!==2)
    throw new Problem("Проверьте адрес почты.");
  const invalid=new Problem("Код неверный или устарел. Проверьте последнее письмо.",401);
  if(code!==undefined&&!/^\d{6}$/.test(code)) throw invalid;
  const response=await fetch(process.env.SUPABASE_URL+"/auth/v1/"+(code?"verify":"otp"),{
    method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000),
    headers:{"Content-Type":"application/json",apikey:process.env.SUPABASE_PUBLISHABLE_KEY!},
    body:JSON.stringify(code?{email,token:code,type:"email"}:{email,create_user:true})
  }).catch(()=>{throw unavailable;});
  if(response.status===429) throw new Problem("Лимит запросов исчерпан. Попробуйте позже.",429);
  if(!response.ok) throw code&&[400,401,403,422].includes(response.status)?invalid:unavailable;
  if(!code)return null;
  const {user,access_token}=await response.json().catch(()=>{throw unavailable;});
  if(!access_token||!user?.email_confirmed_at||user.email?.toLowerCase()!==email||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(user.id)) throw invalid;
  return user.id;
}
