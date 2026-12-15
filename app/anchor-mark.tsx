import Link from "next/link";

export function AnchorMark({href="/"}:{href?:string}) {
  return <Link href={href} className="brand anchor-brand" aria-label="Anchorline Capital">
    <svg className="anchor-mark" viewBox="0 0 36 36" aria-hidden="true">
      <defs><linearGradient id="am" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#D6BB87"/><stop offset="1" stopColor="#9C7F4B"/></linearGradient></defs>
      <rect x=".75" y=".75" width="34.5" height="34.5" rx="10" fill="#0B0D12" stroke="url(#am)" strokeWidth="1.5"/>
      <path d="M9.5 26.5 18 8l8.5 18.5" fill="none" stroke="#F2F3F5" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round"/>
      <path d="M13 21.5h10" stroke="url(#am)" strokeWidth="2.4" strokeLinecap="round"/>
      <circle cx="18" cy="8" r="2.3" fill="url(#am)"/>
      <path d="M12 30.2c3.9 1.5 8.1 1.5 12 0" fill="none" stroke="url(#am)" strokeOpacity=".7" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
    <span><b>Anchorline</b><em>Capital</em></span>
  </Link>;
}
