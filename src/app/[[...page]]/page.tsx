import {headers} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {buyer} from "@/lib/auth";
import {BuyerLogin, BuyerNav, Shell} from "../shop-shell";
import {BuyerOrders, OrderDetail} from "../shop-orders";
import {PublicShop} from "../shop-public";
import {StaffShop} from "../shop-staff";
import {ChatImport} from "../shop-chat";

export const dynamic="force-dynamic";
interface PageProps {
  params:Promise<{page?:string[]}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
}
export default async function ShopPage({params,searchParams}:PageProps){
  const segments=(await params).page??[];
  const [section,view,key]=segments;
  const query=await searchParams;
  if(section==="buyer"){
    const request=new Request("http://localhost",{headers:await headers()});
    const signedIn=await buyer(request,false);
    if(view==="login"&&segments.length===2){
      if(signedIn)redirect("/buyer/");
      return <Shell><BuyerLogin/></Shell>;
    }
    if(!signedIn)redirect("/buyer/login/");
    if(segments.length>3)notFound();
    const active=view??"orders";
    let content;
    if(active==="orders") content=key ? <OrderDetail value={key} staff/> : <BuyerOrders page={typeof query.page==="string"?query.page:"1"}/>;
    else if(active==="chat-import"&&!key) content=<ChatImport/>;
    else if(active==="products"||(active==="import"&&!key)) content=<StaffShop segments={segments}/>;
    else notFound();
    return <Shell><BuyerNav active={active}/>{content}</Shell>;
  }
  if(section==="track"&&view&&segments.length===2) return <Shell><OrderDetail value={view} staff={false}/></Shell>;
  if(!section||(section==="cart"&&segments.length===1)||(section==="product"&&view&&segments.length===2)) return <Shell><PublicShop segments={segments}/></Shell>;
  notFound();
}
