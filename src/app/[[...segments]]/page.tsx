import {cache} from "react";
import {loadPublic,privateMetadata,publicFilters,storefrontJson,storefrontMetadata} from "@/lib/seo";
import {emailEnabled,linkedCustomer} from "@/lib/email-auth";
import {publicHome} from "@/lib/home";
import {homeState} from "@/lib/storefront";
import {Team} from "../team";
import {Builder,Preview} from "../builder";
import {headers} from "next/headers";
import {notFound,redirect,unstable_rethrow} from "next/navigation";
import {session} from "@/lib/auth";
import {BuyerNav, Shell} from "../shop-shell";
import {BuyerOrders, OrderDetail} from "../shop-orders";
import {PublicShop} from "../shop-public";
import {StaffShop} from "../shop-staff";
import {ChatImport} from "../shop-chat";
import {CustomerAccount,SignIn} from "../shop-account";

import {RequestForm,RequestPage,RequestsList} from "../shop-requests";

export const dynamic="force-dynamic";
const readStorefront=cache(homeState);
interface PageProps {
  params:Promise<{segments?:string[]}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
}
export async function generateMetadata({params,searchParams}:PageProps){
  const segments=(await params).segments??[];
  const [section,view]=segments;
  if(section && !(section==="product"&&view&&segments.length===2))return privateMetadata(section);
  const query=await searchParams;
  try {
    const home=publicHome((await readStorefront()).published);
    return storefrontMetadata(home,query,await loadPublic(view,publicFilters(query)));
  } catch (error) {
    unstable_rethrow(error); // Keep Next navigation and genuine 404s intact.
    // Let the page surface the read failure through its retry boundary.
    return privateMetadata("");
  }
}

export default async function ShopPage({params,searchParams}:PageProps){
  const segments=(await params).segments??[];
  const [section,view,key]=segments;
  const query=await searchParams;
  const storefront=await readStorefront();
  const home=publicHome(storefront.published);
  if(section==="buyer"&&view==="login"&&segments.length===2) redirect("/login/");
  if((section==="login"||section==="register"||section==="account")&&segments.length===1){
    const viewer=await session(new Request("http://localhost",{headers:await headers()}));
    if(viewer && viewer.role!=="customer") redirect("/buyer/");
    if(section==="account"){
      if(!viewer) redirect("/login/");
      return <Shell home={home}><CustomerAccount canLink={emailEnabled()&&!await linkedCustomer(viewer.id)} username={viewer.username.startsWith("email:")?"Вход по почте":viewer.username} page={typeof query.page==="string"?query.page:"1"} requestPage={typeof query.requests_page==="string"?query.requests_page:"1"}/></Shell>;
    }
    if(viewer)redirect("/account/");
    return <Shell home={home}><SignIn emailEnabled={emailEnabled()} registration={section==="register"}/></Shell>;
  }
  if(section==="buyer"){
    const viewer=await session(new Request("http://localhost",{headers:await headers()}));
    if(!viewer)redirect("/login/");
    if(viewer.role==="customer")redirect("/account/");
    if(segments.length>3)notFound();
    const active=view??"orders";
    if(viewer.role==="operator" && active!=="orders")redirect("/buyer/orders/");
    const root=viewer.role==="superadmin";
    if(active==="preview" && root && !key) return <Preview/>;
    let content;
    if(active==="orders") content=key ? <OrderDetail value={key} staff/> : <BuyerOrders canImport={viewer.role!=="operator"} page={typeof query.page==="string"?query.page:"1"}/>;
    else if(active==="employees"&&!key) content=<Team root={root}/>;
    else if(active==="home"&&root&&!key) content=<Builder initial={storefront}/>;
    else if(active==="requests") content=key?<RequestPage value={key} staff/>:<RequestsList staff page={typeof query.page==="string"?query.page:"1"}/>;
    else if(active==="chat-import"&&!key) content=<ChatImport/>;
    else if(active==="products"||(active==="import"&&!key)) content=<StaffShop segments={segments}/>;
    else notFound();
    return <Shell home={home}><BuyerNav active={active} role={viewer.role}/>{content}</Shell>;
  }
  if(section==="request"&&segments.length<=2) return <Shell home={home}>{view?<RequestPage value={view} staff={false}/>:<RequestForm/>}</Shell>;
  if(section==="track"&&view&&segments.length===2) return <Shell home={home}><OrderDetail value={view} staff={false}/></Shell>;
  if(!section||(section==="cart"&&segments.length===1)||(section==="product"&&view&&segments.length===2)){
    const searchQuery=publicFilters(query);
    const initial=section==="cart"?{}:await loadPublic(view,searchQuery);
    const json=section==="cart"?null:storefrontJson(home,query,initial);
    return <Shell home={home}>
      {json&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:json}}/>}
      <PublicShop home={home} segments={segments} searchQuery={searchQuery} initial={initial}/>
    </Shell>;
  }
  notFound();
}
