import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./styles.css";
import "./system.css";

const geist=Geist({subsets:["latin"],variable:"--font-geist",display:"swap"});
const geistMono=Geist_Mono({subsets:["latin"],variable:"--font-geist-mono",display:"swap"});
export const metadata:Metadata={title:"Anchorline Capital | Paper equities pilot",description:"Autonomous investment intelligence for the Anchorline US equities paper pilot."};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>) {
  return <html lang="en" className={`${geist.variable} ${geistMono.variable}`} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:
    "try { document.documentElement.dataset.theme = localStorage.getItem('anchorline-theme') === 'light' ? 'light' : 'dark'; } catch {}"
  }}/></head><body>{children}</body></html>;
}
