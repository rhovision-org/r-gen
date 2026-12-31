import { addJournal, listJournal } from "./db";
import type { JournalEntry } from "./types";
import { useWallet } from "./store";

export type { JournalEntry };

/**
 * Persist a write attempt before it is submitted. The WASM facade signs and submits in
 * one call, so no deploy id exists yet: `unknown` is the honest state until an outcome
 * arrives. The returned id is stable across a reload.
 */
export function begin(kind: string, summary: string, uri?: string): Promise<string> {
  const chainIdentity = useWallet.getState().client?.chain_identity();
  return record({ kind, uri, status: "unknown", summary, chainIdentity });
}

export type JournalPatch = Partial<
  Pick<JournalEntry, "status" | "deployId" | "blockNumber" | "refusal" | "uri">
>;

export async function record(
  entry: Omit<JournalEntry, "id" | "createdAt"> & { id?: string },
): Promise<string> {
  const id = entry.id ?? `${entry.kind}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  await addJournal({ ...entry, id, createdAt: Date.now() });
  return id;
}

export async function list(): Promise<JournalEntry[]> {
  return listJournal();
}

export async function mark(id: string, patch: JournalPatch): Promise<void> {
  const entries = await listJournal();
  const entry = entries.find((item) => item.id === id);
  if (!entry) return;
  await addJournal({ ...entry, ...patch });
}
