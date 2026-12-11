import type {Metadata,Viewport} from "next";
import "./globals.css";

export const metadata:Metadata={title:"Yupin · Магазин вещей для дома",description:"Товары для дома и кабинет байера Yupin",referrer:"no-referrer",icons:{icon:"data:,"}};
export const viewport:Viewport={themeColor:"#f8f7f1"};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="ru"><body className="min-h-dvh">{children}</body></html>;
}
