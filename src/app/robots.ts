import type {MetadataRoute} from "next";
import {siteOrigin} from "@/lib/seo";

export const dynamic="force-dynamic";
export default function robots():MetadataRoute.Robots {
  const origin=siteOrigin();
  // Blocking HTML here would also hide the page-level noindex directive.
  return {rules:{userAgent:"*",allow:"/"},...(origin?{sitemap:origin+"/sitemap.xml"}:{})};
}
