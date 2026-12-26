import {
  type KyselyPlugin,
  OperationNodeTransformer,
  type QueryId,
  type RawNode,
  type SelectQueryNode,
} from "kysely";

const LOCKS: ReadonlySet<string> = new Set([
  "ForUpdate",
  "ForNoKeyUpdate",
  "ForShare",
  "ForKeyShare",
  "NoWait",
  "SkipLocked",
]);
const TYPED = /\s+for (no key )?update( of \w+)?( skip locked| nowait)?/gi;

class LeavesOutLocks extends OperationNodeTransformer {
  protected override transformSelectQuery(node: SelectQueryNode, queryId?: QueryId): SelectQueryNode {
    const query = super.transformSelectQuery(node, queryId);
    if (!query.endModifiers) return query;
    return {
      ...query,
      endModifiers: query.endModifiers.filter((m) => !(m.modifier && LOCKS.has(m.modifier))),
    };
  }

  protected override transformRaw(node: RawNode, queryId?: QueryId): RawNode {
    const raw = super.transformRaw(node, queryId);
    return { ...raw, sqlFragments: raw.sqlFragments.map((text) => text.replace(TYPED, "")) };
  }
}

/**
 * Stores lock the rows that they are about to change. A page asks the same stores and changes nothing, so its queries go out
 * without the locks.
 */
export const withoutLocks: KyselyPlugin = (() => {
  const transformer = new LeavesOutLocks();
  return {
    transformQuery: ({ node, queryId }) => transformer.transformNode(node, queryId),
    transformResult: ({ result }) => Promise.resolve(result),
  };
})();
