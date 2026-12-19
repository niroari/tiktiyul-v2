"use client";

import { useEffect, useState } from "react";
import { subscribeToSignature, type SignatureDoc } from "@/lib/firestore/signatures";

/** Live signature documents by doc ID. One listener each, since the rules forbid listing the collection. */
export function useSignatures(docIds: string[]): Record<string, SignatureDoc | null> {
  const [docs, setDocs] = useState<Record<string, SignatureDoc | null>>({});
  const key = docIds.join("|");

  useEffect(() => {
    if (!key) return;
    const unsubscribes = key.split("|").map((id) =>
      subscribeToSignature(id, (data) => setDocs((prev) => ({ ...prev, [id]: data })))
    );
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [key]);

  return docs;
}
