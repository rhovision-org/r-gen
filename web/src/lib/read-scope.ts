// Client instance and verified chain identity are both part of an observation.
export interface ReadScopeSource {
  client: object | null;
  node: string;
  readiness: {
    state: string;
    networkId?: string;
    shard?: string;
    genesis?: string;
    root?: string;
  };
}

export function captureReadScope(source: ReadScopeSource) {
  const { client, node, readiness } = source;
  return { client, node, state: readiness.state, networkId: readiness.networkId,
    shard: readiness.shard, genesis: readiness.genesis, root: readiness.root };
}

type ReadScope = ReturnType<typeof captureReadScope>;
const generations = new WeakMap<object, number>();
let nextGeneration = 0;

export function readScopeKey(scope: ReadScope): readonly unknown[] {
  let id = 0;
  if (scope.client) {
    id = generations.get(scope.client) ?? ++nextGeneration;
    generations.set(scope.client, id);
  }
  return [id, scope.node, scope.networkId, scope.shard, scope.genesis, scope.root];
}

function assertScope(scope: ReadScope, current: ReadScopeSource): void {
  const actual = captureReadScope(current);
  if (!scope.client || scope.state !== "ready" || actual.state !== "ready" ||
      actual.client !== scope.client || actual.node !== scope.node ||
      actual.networkId !== scope.networkId || actual.shard !== scope.shard ||
      actual.genesis !== scope.genesis || actual.root !== scope.root) {
    throw new DOMException("Read chain identity changed", "AbortError");
  }
}

/** Check immediately before the queued network request and again before its
 * observation can enter the query cache. An old client never starts a queued
 * request after replacement; a prior in-flight response is discarded. */
export async function checkedRead<T>(
  scope: ReadScope,
  current: () => ReadScopeSource,
  work: () => Promise<T>,
): Promise<T> {
  assertScope(scope, current());
  const result = await work();
  assertScope(scope, current());
  return result;
}
