import type { Metadata } from "next";
import "./styles.css";
import "./system.css";

export const metadata:Metadata={title:"Anchorline Capital | Paper equities pilot",description:"Autonomous investment intelligence for the Anchorline US equities paper pilot."};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:
    "try { document.documentElement.dataset.theme = localStorage.getItem('anchorline-theme') === 'light' ? 'light' : 'dark'; } catch {}"
  }}/></head><body>{children}</body></html>;
}
