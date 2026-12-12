import {headers} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {session} from "@/lib/auth";
import {BuyerNav, Shell} from "../shop-shell";
import {BuyerOrders, OrderDetail} from "../shop-orders";
import {PublicShop} from "../shop-public";
import {StaffShop} from "../shop-staff";
import {ChatImport} from "../shop-chat";
import {CustomerAccount,SignIn} from "../shop-account";

import {RequestForm,RequestPage,RequestsList} from "../shop-requests";

export const dynamic="force-dynamic";
interface PageProps {
  params:Promise<{page?:string[]}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
}
export default async function ShopPage({params,searchParams}:PageProps){
  const segments=(await params).page??[];
  const [section,view,key]=segments;
  const query=await searchParams;
  if(section==="buyer"&&view==="login"&&segments.length===2) redirect("/login/");
  if((section==="login"||section==="register"||section==="account")&&segments.length===1){
    const viewer=await session(new Request("http://localhost",{headers:await headers()}));
    if(viewer?.role==="buyer") redirect("/buyer/");
    if(section==="account"){
      if(!viewer) redirect("/login/");
      return <Shell><CustomerAccount username={viewer.username} page={typeof query.page==="string"?query.page:"1"} requestPage={typeof query.requests_page==="string"?query.requests_page:"1"}/></Shell>;
    }
    if(viewer)redirect("/account/");
    return <Shell><SignIn registration={section==="register"}/></Shell>;
  }
  if(section==="buyer"){
    const viewer=await session(new Request("http://localhost",{headers:await headers()}));
    if(!viewer)redirect("/login/");
    if(viewer.role!=="buyer")redirect("/account/");
    if(segments.length>3)notFound();
    const active=view??"orders";
    let content;
    if(active==="orders") content=key ? <OrderDetail value={key} staff/> : <BuyerOrders page={typeof query.page==="string"?query.page:"1"}/>;
    else if(active==="requests") content=key?<RequestPage value={key} staff/>:<RequestsList staff page={typeof query.page==="string"?query.page:"1"}/>;
    else if(active==="chat-import"&&!key) content=<ChatImport/>;
    else if(active==="products"||(active==="import"&&!key)) content=<StaffShop segments={segments}/>;
    else notFound();
    return <Shell><BuyerNav active={active}/>{content}</Shell>;
  }
  if(section==="request"&&segments.length<=2) return <Shell>{view?<RequestPage value={view} staff={false}/>:<RequestForm/>}</Shell>;
  if(section==="track"&&view&&segments.length===2) return <Shell><OrderDetail value={view} staff={false}/></Shell>;
  if(!section||(section==="cart"&&segments.length===1)||(section==="product"&&view&&segments.length===2)){
    const filters=new URLSearchParams();
    for(const key of ["q","category","page"]){
      const value=query[key];
      if(typeof value==="string")filters.set(key,value);
    }
    return <Shell><PublicShop segments={segments} searchQuery={filters.toString()}/></Shell>;
  }
  notFound();
}
