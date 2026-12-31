import type {
  Envelope,
  ReadEnvelope,
  Receipt,
  RefusalEnvelope,
  WriteEnvelope,
} from "./types";

export class ChainRefusal extends Error {
  readonly envelope: RefusalEnvelope;
  constructor(envelope: RefusalEnvelope) {
    super(envelope.message || envelope.code || "refused");
    this.name = "ChainRefusal";
    this.envelope = envelope;
  }
}

/** A structured failure from the WASM boundary, whether finalised or unresolved. */
export interface WireFailure {
  code: string;
  message: string;
  deployId?: string | null;
  refusal?: string;
  deploy?: Receipt;
  retryAfterSeconds?: number;
}

function failureFromEnvelope(envelope: RefusalEnvelope): WireFailure {
  return {
    code: envelope.code || "unknown",
    message: envelope.message || envelope.code || "write failed",
    deployId: envelope.deployId ?? envelope.deploy?.deployId ?? null,
    refusal: envelope.refusal,
    deploy: envelope.deploy,
    ...(typeof envelope.retryAfterSeconds === "number" &&
      Number.isSafeInteger(envelope.retryAfterSeconds) && envelope.retryAfterSeconds >= 0
      ? { retryAfterSeconds: envelope.retryAfterSeconds }
      : {}),
  };
}

function failureFromText(text: string): WireFailure | null {
  if (!text.trimStart().startsWith("{")) return null;
  try {
    const value = JSON.parse(text) as Partial<RefusalEnvelope> | null;
    if (typeof value !== "object" || value === null || value.ok !== false) return null;
    if (typeof value.code !== "string") return null;
    return failureFromEnvelope(value as RefusalEnvelope);
  } catch {
    return null;
  }
}

/**
 * The WASM facade rejects with a JSON string (see `rgen-wasm::js_error`), while a
 * contract refusal arrives as `ChainRefusal`. Both carry a code and, when the deploy
 * was submitted, a deploy id. This is the single parser for both shapes.
 */
export function failureOf(error: unknown): WireFailure | null {
  if (error instanceof ChainRefusal) return failureFromEnvelope(error.envelope);
  if (typeof error === "string") return failureFromText(error);
  if (error instanceof Error) return failureFromText(error.message);
  return null;
}

export function decode<T>(text: string): Envelope<T> {
  const value = JSON.parse(text) as Envelope<T>;
  if (typeof value !== "object" || value === null || !("ok" in value)) {
    throw new Error("chain reply is not an envelope");
  }
  return value;
}

export function parseRead<T>(text: string): ReadEnvelope<T> {
  const envelope = decode<T>(text);
  if (!envelope.ok) throw new ChainRefusal(envelope);
  if (!("read" in envelope)) throw new Error("expected a read envelope");
  return envelope as ReadEnvelope<T>;
}

export function parseWrite<T>(text: string): WriteEnvelope<T> {
  const envelope = decode<T>(text);
  if (!envelope.ok) throw new ChainRefusal(envelope);
  if (!("deploy" in envelope)) throw new Error("expected a write envelope");
  return envelope as WriteEnvelope<T>;
}

export function refusalOf(error: unknown): RefusalEnvelope | null {
  return error instanceof ChainRefusal ? error.envelope : null;
}

export function message(error: unknown): string {
  const failure = failureOf(error);
  if (failure) return failure.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

export function receiptOf(error: unknown): Receipt | undefined {
  return error instanceof ChainRefusal ? error.envelope.deploy : undefined;
}

export function copy(text: string): Promise<void> {
  return navigator.clipboard.writeText(text);
}

export function shareUrl(kind: string, uri: string): string {
  return `${window.location.origin}${window.location.pathname}#/${kind}/${uri}`;
}

export function parseJson<T>(text: string, label: string): T {
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw new Error(`${label}: ${message(error)}`);
  }
}
