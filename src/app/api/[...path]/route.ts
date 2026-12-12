import {homeState,saveHome,homeImage,addHomeImage} from "@/lib/storefront";
import {employees} from "@/lib/employees";
import {requireStaff,staffOwner,checkoutCookie,ensureOrigin,emailAccess,login,logout,register,session} from "@/lib/auth";
import {browse,saveProduct,upload} from "@/lib/catalog";
import {categoryNames,createCategory} from "@/lib/categories";
import {parseChat} from "@/lib/chat";
import {excelConfirm,excelPreview,excelTemplate} from "@/lib/excel";
import {changeStatus,checkout,customerOrders,importOrder,orderDetail,orderList,postMessage} from "@/lib/orders";
import {formFile,integer,json,MAX_PHOTO,Problem} from "@/lib/validate";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=30;
function output(value:unknown,status=200,cookies:string|null|string[]=null) {
  const headers=new Headers({"Cache-Control":"private, no-store"});
  for(const cookie of Array.isArray(cookies)?cookies:cookies?[cookies]:[]) headers.append("Set-Cookie",cookie);
  return Response.json(value,{status,headers});
}
function id(value:string) {return integer(Number(value),"Номер");}
function token(value:string) {
  if(!/^[\w-]{43}$/.test(value)) throw new Problem("Заказ не найден.",404);
  return value;
}
type Route=RouteContext<"/api/[...path]">;
async function handle(request:Request, context:Route) {
  const {path}=await context.params;
  const route=path.join("/");
  const query=new URL(request.url).searchParams;
  const post=request.method==="POST";
  try {
    if(post) ensureOrigin(request);
    if(route==="session"&&!post){
      const viewer=await session(request);
      return output({authenticated:!!viewer,role:viewer?.role??null},200,checkoutCookie(request).header);
    }
    if(route==="email"&&post){
      const result=await emailAccess(request,await json(request));
      return result?output({authenticated:true,role:result.role},200,result.cookies):output({sent:true});
    }
    if((route==="login"||route==="register")&&post){
      const action=route==="login"?login:register;
      const result=await action(request,await json(request));
      return output({authenticated:true,role:result.role},route==="login"?200:201,result.cookies);
    }
    if(route==="logout"&&post) return output({authenticated:false},200,await logout(request));
    if(route==="account/orders"&&!post){
      const viewer=await session(request);
      if(viewer?.role!=="customer") throw new Problem("Войдите в аккаунт покупателя.",viewer?403:401);
      return output(await customerOrders(viewer.id,query));
    }
    if(route==="categories"&&!post) return output(await categoryNames());
    if(path[0]==="products"&&!post&&path.length<=2) return output(await browse(query,false,path[1]===undefined?undefined:id(path[1])));
    if(route==="orders"&&post) {
      const cookie=checkoutCookie(request);
      const viewer=await session(request);
      return output(await checkout(await json(request),cookie.fingerprint,viewer?.role==="customer"?viewer.id:undefined),200,cookie.header);
    }
    if(path[0]==="track"&&path.length>=2) {
      const key=token(path[1]);
      if(path.length===2&&!post) return output(await orderDetail(key,false));
      if(path.length===3&&path[2]==="discussion"&&post) return output(await postMessage(key,"customer",await json(request)),201);
    }
    if(!post && path[0]==="storefront" && path[1]==="images" && path.length===3){
      return await homeImage(path[2],(await session(request))?.role==="superadmin");
    }
    if(path[0]==="buyer") {
      if(path[1]==="home"){
        await requireStaff(request,["superadmin"]);
        if(path.length===2) return output(post?await saveHome(await json(request)):await homeState());
        if(post && route==="buyer/home/images") return output(await addHomeImage(await formFile(request,MAX_PHOTO)),201);
      }
      if(route==="buyer/employees") return output(await employees(request,post?await json(request):undefined));
      const viewer=await requireStaff(request,path[1]==="orders"?["superadmin","buyer","operator"]:["superadmin","buyer"]);
      const owner=staffOwner(viewer.username);
      if(route==="buyer/categories"&&post) return output(await createCategory((await json(request)).name),201);
      if(path[1]==="products"&&path.length<=3) {
        const key=path[2]===undefined?undefined:id(path[2]);
        return output(post?await saveProduct(await json(request),owner,key):await browse(query,true,key));
      }
      if(route==="buyer/photos"&&post) {
        const file=await formFile(request,MAX_PHOTO);
        return output(await upload(Buffer.from(await file.arrayBuffer()),owner),201);
      }
      if(route==="buyer/orders"&&!post) return output(await orderList(query));
      if(path[1]==="orders"&&path.length>=3) {
        const key=id(path[2]);
        if(path.length===3) return output(post?await changeStatus(key,(await json(request)).status):await orderDetail(key,true,viewer.role!=="operator"));
        if(path.length===4&&path[3]==="discussion"&&post) return output(await postMessage(key,"buyer",await json(request)),201);
      }
      if(route==="buyer/import/template"&&!post) return excelTemplate();
      if(route==="buyer/import/preview"&&post){
        const file=await formFile(request,2*1024*1024);
        return output(await excelPreview(Buffer.from(await file.arrayBuffer()),owner));
      }
      if(route==="buyer/import/confirm"&&post) return output(await excelConfirm((await json(request)).token,owner));
      if(route==="buyer/chat-import/preview"&&post) {
        const data=await json(request);
        if(typeof data.raw!=="string" || !["telegram","whatsapp","text"].includes(String(data.format))) throw new Problem("Укажите формат переписки.");
        return output(parseChat(data.raw,data.format as "telegram"|"whatsapp"|"text"));
      }
      if(route==="buyer/chat-import/confirm"&&post) return output(await importOrder(await json(request)),201);
    }
    throw new Problem("Страница не найдена.",404);
  } catch(error) {
    if(error instanceof Problem) return output({error:error.message,...error.details},error.status);
    console.error("Yupin API failed", error instanceof Error ? error.name : "Unknown error");
    return output({error:"Не удалось выполнить действие. Попробуйте ещё раз."},500);
  }
}
export const GET=handle;
export const POST=handle;
