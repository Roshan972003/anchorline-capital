import Link from "next/link";

export function AnchorMark({href="/"}:{href?:string}) {
  return <Link href={href} className="brand anchor-brand" aria-label="Anchorline Capital">
    <span className="anchor-mark" aria-hidden="true"><i/><i/><i/></span>
    <span>Anchorline <b>Capital</b></span>
  </Link>;
}
