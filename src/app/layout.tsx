import type {Metadata,Viewport} from "next";
import "./globals.css";

export const metadata:Metadata={
  title:"Yupin",referrer:"no-referrer",robots:{index:false,follow:false},
  icons:{icon:{url:"/branding/YupinLogo.svg",type:"image/svg+xml"}}
};
export const viewport:Viewport={themeColor:"#ffffff"};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="ru"><body className="min-h-dvh">{children}</body></html>;
}
