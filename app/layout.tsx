import type { Metadata } from "next";
import "./styles.css";

export const metadata:Metadata={title:"Anchorline Capital | Paper equities pilot",description:"Autonomous investment intelligence for the Anchorline US equities paper pilot."};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}
