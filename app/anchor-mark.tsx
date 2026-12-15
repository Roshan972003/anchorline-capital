import Link from "next/link";

export function AnchorMark({href="/"}:{href?:string}) {
  return <Link href={href} className="brand anchor-brand" aria-label="Anchorline Capital">
    <svg className="anchor-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#0C1830" stroke="#CDB27A" strokeOpacity=".55"/>
      <path d="M8.5 23.5 16 8l7.5 15.5" fill="none" stroke="#E9EEF6" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/>
      <path d="M11.6 19h8.8" stroke="#CDB27A" strokeWidth="2.2" strokeLinecap="round"/>
      <circle cx="16" cy="8" r="2" fill="#CDB27A"/>
      <path d="M9 27.2c4.6 1.8 9.4 1.8 14 0" fill="none" stroke="#CDB27A" strokeOpacity=".6" strokeWidth="1.4" strokeLinecap="round"/>
    </svg>
    <span>Anchorline <b>Capital</b></span>
  </Link>;
}
