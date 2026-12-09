import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { message } from "./api";
import type { Receipt, WriteEnvelope } from "./types";
import { attempt } from "./write";

/**
 * Run one signed write. Every outcome re-reads the entity: a refusal can still change
 * state (expiry, a failed execution receipt), so "refused" is not "nothing happened".
 * The write is journaled before submission; an unresolved outcome stays `unknown` and is
 * reconciled from Activity, never retried automatically.
 */
export function useAction(kind: string, uri?: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const run = useCallback(
    async (
      summary: string,
      fn: () => Promise<string>,
      invalidate: readonly unknown[][] = [],
    ): Promise<WriteEnvelope<unknown> | null> => {
      setBusy(true);
      setError(null);
      setRefusal(null);
      setReceipt(null);
      try {
        const result = await attempt<unknown>(kind, summary, uri, fn);
        if (result.ok) {
          setReceipt(result.envelope.deploy);
          return result.envelope;
        }
        if (result.failure?.code === "refused") {
          setRefusal(result.failure.message);
        } else {
          setError(message(result.cause));
        }
        return null;
      } finally {
        setBusy(false);
        await Promise.all(
          invalidate.map((key) => queryClient.invalidateQueries({ queryKey: key })),
        ).catch(() => undefined);
      }
    },
    [kind, uri, queryClient],
  );

  return { busy, error, receipt, refusal, run };
}
