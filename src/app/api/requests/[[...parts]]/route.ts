import {buyer,ensureOrigin,session} from "@/lib/auth";
import {confirmRequest,createRequest,offerRequest,requestDetail,requestList,requestMessage} from "@/lib/requests";
import {integer,json,Problem} from "@/lib/validate";

export const runtime="nodejs";
export const dynamic="force-dynamic";

function output(value:unknown,status=200){
  return Response.json(value,{status,headers:{"Cache-Control":"private, no-store"}});
}

type Context={params:Promise<{parts?:string[]}>};

async function handle(request:Request,context:Context){
  const parts=(await context.params).parts??[];
  const [scope,key,action]=parts;
  const post=request.method==="POST";
  try{
    if(post)ensureOrigin(request);
    const query=new URL(request.url).searchParams;
    if(!scope&&post){
      const viewer=await session(request);
      return output(await createRequest(await json(request),viewer?.role==="customer"?viewer.id:undefined),201);
    }
    if(scope==="account"&&parts.length===1&&!post){
      const viewer=await session(request);
      if(viewer?.role!=="customer")throw new Problem("Войдите в аккаунт покупателя.",viewer?403:401);
      return output(await requestList(query,viewer.id));
    }
    if(scope==="buyer"&&parts.length<=3){
      await buyer(request);
      if(!key&&!post)return output(await requestList(query));
      const id=integer(Number(key),"Номер заявки");
      if(!action&&!post)return output(await requestDetail(id));
      if(action==="discussion"&&post)return output(await requestMessage(id,await json(request)),201);
      if(action==="offer"&&post)return output(await offerRequest(id,await json(request)));
    }
    if(scope&&/^[\w-]{43}$/.test(scope)){
      if(parts.length===1&&!post)return output(await requestDetail(scope));
      if(parts.length===2&&key==="discussion"&&post)return output(await requestMessage(scope,await json(request)),201);
      if(parts.length===2&&key==="confirm"&&post)return output(await confirmRequest(scope,await json(request)));
    }
    throw new Problem("Заявка не найдена.",404);
  }catch(error){
    if(error instanceof Problem)return output({error:error.message,...error.details},error.status);
    console.error("Yupin request failed",error instanceof Error?error.name:"Unknown error");
    return output({error:"Не удалось выполнить действие. Попробуйте ещё раз."},500);
  }
}

export const GET=handle;
export const POST=handle;
