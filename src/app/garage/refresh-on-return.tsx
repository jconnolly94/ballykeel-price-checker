"use client";

import { useEffect, useState, type ReactNode } from "react";

type Props = { children: ReactNode; refreshAction: () => Promise<ReactNode> };

export function RefreshOnReturn({ children, refreshAction }: Props) {
  const [results, setResults] = useState(children);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    async function refreshResults() {
      if (document.visibilityState !== "visible") return;
      try {
        setResults(await refreshAction());
        setFailed(false);
      } catch {
        setFailed(true);
      }
    }

    document.addEventListener("visibilitychange", refreshResults);
    return () => document.removeEventListener("visibilitychange", refreshResults);
  }, [refreshAction]);

  return (
    <>
      {results}
      {failed && <p className="error" role="alert">Prices couldn’t refresh. Search again to check the latest price and stock.</p>}
    </>
  );
}
