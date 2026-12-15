"use client";

import { useState } from "react";
import type { ProviderCheck } from "@/lib/provider-check";

export function ProviderCheckPanel() {
  const [results,setResults]=useState<ProviderCheck[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  async function verify() {
    setLoading(true);
    setError("");
    setResults([]);
    try {
      const response=await fetch("/api/provider-check",{method:"POST",cache:"no-store"});
      if (!response.ok) throw new Error("Check failed");
      setResults(await response.json());
    } catch {
      setError("Provider checks could not run. Verify your session and try again.");
    } finally {
      setLoading(false);
    }
  }
  return <div className="policy-editor">
    <button className="outline" type="button" disabled={loading} onClick={verify}>
      {loading?"Checking providers…":"Verify providers"}
    </button>
    <div aria-live="polite">
      {error && <p className="bad">{error}</p>}
      {results.length>0 && <ul>
        {results.map(result=><li key={result.provider}>
          <strong className={result.state==="verified"?"good":result.state==="review"?"bad":""}>{result.provider}</strong>
          {" · "}{result.detail}
        </li>)}
      </ul>}
    </div>
  </div>;
}
