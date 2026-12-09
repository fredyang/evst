import type { TSESTree } from "@typescript-eslint/utils";
import { ESLintUtils } from "@typescript-eslint/utils";
import * as ts from "typescript";

import { isPublication } from "./event-usage";

const createRule = ESLintUtils.RuleCreator.withoutDocs;
const messageId = "multiplePublishers";

export default createRule<readonly [], typeof messageId>({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Ensures an event has one publishing call site in a project.",
    },
    schema: [],
    messages: {
      [messageId]:
        "Event `{{ event }}` has multiple publishers:\n{{ publishers }}\nPublish a source-specific event from each boundary, and let shared handlers react to those events.",
    },
  },
  defaultOptions: [],
  create(context) {
    const services = context.sourceCode.parserServices;
    const program = services?.program;
    const nodeMap = services?.esTreeNodeToTSNodeMap;
    const checker = program?.getTypeChecker();
    const localCalls: { node: TSESTree.CallExpression; event: string }[] = [];

    return {
      CallExpression(node: TSESTree.CallExpression) {
        const tsNode = nodeMap?.get(node);
        const event =
          publicationName(node) ??
          (checker && tsNode && taskPublicationTarget(tsNode, checker)
            ? memberName(node.callee)
            : undefined);
        if (event) localCalls.push({ node, event });
      },
      "Program:exit"() {
        if (!localCalls.length) return;
        // Rebuild from this program snapshot, not lint order or a global map.
        const publishers = new Map<ts.Symbol | string, string[]>();
        if (program && checker && nodeMap) {
          for (const file of program.getSourceFiles()) {
            if (
              file.isDeclarationFile ||
              program.isSourceFileFromExternalLibrary(file)
            )
              continue;
            file.forEachChild(function visit(node): void {
              const symbol = publisherSymbol(node, checker);
              if (symbol) {
                const { line, character } = file.getLineAndCharacterOfPosition(
                  node.getStart(file),
                );
                add(symbol, location(file.fileName, line + 1, character + 1));
              }
              ts.forEachChild(node, visit);
            });
          }
        } else {
          // Without a TypeScript project, only this file can be checked reliably.
          for (const { node, event } of localCalls) {
            add(
              event,
              location(
                context.physicalFilename,
                node.loc.start.line,
                node.loc.start.column + 1,
              ),
            );
          }
        }
        for (const { node, event } of localCalls) {
          const key =
            checker && nodeMap
              ? publisherSymbol(nodeMap.get(node), checker)
              : event;
          const locations = key && publishers.get(key);
          if (!locations || locations.length < 2) continue;
          context.report({
            node,
            messageId,
            data: { event, publishers: [...locations].sort().join("\n") },
          });
        }
        function add(key: ts.Symbol | string, location: string): void {
          const locations = publishers.get(key) ?? [];
          locations.push(location);
          publishers.set(key, locations);
        }
      },
    };
    function location(filename: string, line: number, column: number): string {
      const normalized = filename.replaceAll("\\", "/");
      const cwd = context.cwd.replaceAll("\\", "/").replace(/\/$/, "");
      const relative = normalized.startsWith(`${cwd}/`)
        ? normalized.slice(cwd.length + 1)
        : normalized;
      return `${relative}:${line}:${column}`;
    }
  },
});

function publisherSymbol(
  node: ts.Node,
  checker: ts.TypeChecker,
): ts.Symbol | undefined {
  if (!ts.isCallExpression(node)) return undefined;
  const target =
    publicationTarget(node) ?? taskPublicationTarget(node, checker);
  const symbol = target && checker.getSymbolAtLocation(target);
  return (
    symbol &&
    (symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol)
  );
}

// Direct dispatch is reported at the outer call. Task outputs are reported
// at the event creator call, which has no explicit dispatch around it.
function taskPublicationTarget(
  node: ts.Node,
  checker: ts.TypeChecker,
): ts.PropertyAccessExpression | undefined {
  if (
    !ts.isCallExpression(node) ||
    !ts.isPropertyAccessExpression(node.expression)
  )
    return;
  const target = node.expression;
  if (!checker.getTypeAtLocation(target).getProperty("publish")) return;
  return isPublication(target, { implicitOnly: true }) ? target : undefined;
}

function publicationName(node: TSESTree.CallExpression): string | undefined {
  if (!isMethodCall(node, "publish")) return dispatchActionName(node);
  return memberName(node.callee.object);
}

function dispatchActionName(node: TSESTree.CallExpression): string | undefined {
  if (!isMethodCall(node, "dispatch")) return;
  const [action] = node.arguments;
  if (!action || action.type !== "CallExpression") return;
  return memberName(action.callee);
}

function publicationTarget(node: ts.CallExpression): ts.Expression | undefined {
  if (isTsMethodCall(node, "publish")) return node.expression.expression;
  if (!isTsMethodCall(node, "dispatch")) return;
  const [action] = node.arguments;
  return action && ts.isCallExpression(action) ? action.expression : undefined;
}

function isMethodCall(
  node: TSESTree.CallExpression,
  method: string,
): node is TSESTree.CallExpression & { callee: TSESTree.MemberExpression } {
  return (
    node.callee.type === "MemberExpression" &&
    !node.callee.computed &&
    node.callee.property.type === "Identifier" &&
    node.callee.property.name === method
  );
}

function isTsMethodCall(
  node: ts.CallExpression,
  method: string,
): node is ts.CallExpression & { expression: ts.PropertyAccessExpression } {
  return (
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === method
  );
}

function memberName(node: TSESTree.Expression): string | undefined {
  if (node.type === "Identifier") return node.name;
  if (
    node.type === "MemberExpression" &&
    !node.computed &&
    node.property.type === "Identifier"
  ) {
    const parent = memberName(node.object);
    return parent ? `${parent}.${node.property.name}` : undefined;
  }
  return undefined;
}
