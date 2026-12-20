import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata={title:"Staffline | Staff scheduling",description:"Simple staff scheduling for your center.",icons:{icon:"/favicon.svg"}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:'try{var theme=localStorage.getItem("staffline.theme");if(theme==="dark"||theme==="light")document.documentElement.dataset.theme=theme}catch{}'}}/></head><body>{children}</body></html>;}
