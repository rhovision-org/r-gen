import { failureOf, parseWrite, type WireFailure } from "./api";
import * as journal from "./journal";
import type { JournalEntry, JournalPatch } from "./journal";
import type { WriteEnvelope } from "./types";

/**
 * Map the SDK's wire vocabulary (`rgen-wasm::js_error`) to a journal state.
 *
 * `refused` is a finalised contract refusal and `deploy` a finalised execution failure.
 * `chain` and `decode` are unresolved: the WASM facade collapses failures before and
 * after submission, so they must not be recorded as a failed deploy.
 */
export function statusForCode(code: string): JournalEntry["status"] {
  switch (code) {
    case "refused":
      return "refused";
    case "deploy":
    case "locked":
    case "validation":
    case "term":
      return "failed";
    case "unknown":
    case "chain":
    case "decode":
      return "unknown";
    default:
      return "unknown";
  }
}

export type WriteAttempt<T> =
  | { ok: true; envelope: WriteEnvelope<T> }
  | { ok: false; failure: WireFailure | null; cause: unknown };

/**
 * Run one signed write and journal it before submission.
 *
 * The journal is evidence, not a gate: if IndexedDB refuses, the write still runs and its
 * result is still returned. A timeout or ambiguous reply leaves the row `unknown`, with
 * the deploy id when the WASM layer reported one, so Activity can reconcile it.
 */
export async function attempt<T>(
  kind: string,
  summary: string,
  uri: string | undefined,
  fn: () => Promise<string>,
  successPatch?: (envelope: WriteEnvelope<T>) => JournalPatch,
): Promise<WriteAttempt<T>> {
  let id: string | undefined;
  try {
    id = await journal.begin(kind, summary, uri);
  } catch {
    id = undefined;
  }

  try {
    const envelope = parseWrite<T>(await fn());
    if (id) {
      try {
        await journal.mark(id, {
          ...successPatch?.(envelope),
          status: envelope.deploy.finalized ? "finalized" : "submitted",
          deployId: envelope.deploy.deployId,
          blockNumber: envelope.deploy.blockNumber,
        });
      } catch {
        // The journal must never turn a successful write into a failure.
      }
    }
    return { ok: true, envelope };
  } catch (cause) {
    const failure = failureOf(cause);
    if (id) {
      try {
        await journal.mark(id, {
          status: statusForCode(failure?.code ?? ""),
          deployId: failure?.deployId ?? failure?.deploy?.deployId ?? undefined,
          blockNumber: failure?.deploy?.blockNumber,
          refusal:
            failure?.refusal ??
            (failure && failure.code === "refused" ? failure.message : undefined),
        });
      } catch {
        // Keep the original write failure; a journal error is secondary.
      }
    }
    return { ok: false, failure, cause };
  }
}
