"use client";
export default function ErrorPage({reset}:{error:Error;reset:()=>void}) {
  return <main className="error-page"><h1>Console temporarily unavailable</h1><p>Check the database connection and try again.</p>
    <button className="outline" onClick={reset}>Retry</button></main>;
}
