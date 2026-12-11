import {buyer} from "@/lib/auth";
import {getMedia} from "@/lib/catalog";
import {Problem} from "@/lib/validate";

export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:RouteContext<"/media/[id]/[variant]">) {
  try {
    const {id,variant}=await params;
    const data=await getMedia(id,variant,!!await buyer(request,false));
    return new Response(new Uint8Array(data),{headers:{"Content-Type":"image/webp","Cache-Control":"private, no-store"}});
  } catch(error) {
    return new Response(null,{status:error instanceof Problem?error.status:500});
  }
}
