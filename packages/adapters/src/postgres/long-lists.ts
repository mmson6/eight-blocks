import {
  type BinaryOperationNode,
  FunctionNode,
  type KyselyPlugin,
  OperationNodeTransformer,
  OperatorNode,
  PrimitiveValueListNode,
  type QueryId,
  ValueNode,
} from "kysely";

const ONE_LIST: Readonly<Record<string, readonly ["=" | "<>", "any" | "all"]>> = {
  in: ["=", "any"],
  "not in": ["<>", "all"],
};

class SendsOneList extends OperationNodeTransformer {
  protected override transformBinaryOperation(
    node: BinaryOperationNode,
    queryId?: QueryId,
  ): BinaryOperationNode {
    const { operator, rightOperand, ...rest } = super.transformBinaryOperation(node, queryId);
    const way = OperatorNode.is(operator) ? ONE_LIST[operator.operator] : undefined;
    if (!way || !PrimitiveValueListNode.is(rightOperand)) return { ...rest, operator, rightOperand };
    return {
      ...rest,
      operator: OperatorNode.create(way[0]),
      rightOperand: FunctionNode.create(way[1], [ValueNode.create(rightOperand.values)]),
    };
  }
}

/**
 * `in ($1, $2, …)` sends each value by itself. PostgreSQL takes 65,535 of them and refuses the next one, and it knows a question with three
 * values and one with four as two. So every list goes as one array: `= any ($1)`. An empty one is allowed then, and finds nothing.
 */
export const oneList: KyselyPlugin = (() => {
  const transformer = new SendsOneList();
  return {
    transformQuery: ({ node, queryId }) => transformer.transformNode(node, queryId),
    transformResult: ({ result }) => Promise.resolve(result),
  };
})();

/** A long list in parts, because one statement takes so many values and not more. */
export function* inParts<T>(list: readonly T[], size: number): Generator<readonly T[]> {
  for (let i = 0; i < list.length; i += size) yield list.slice(i, i + size);
}
