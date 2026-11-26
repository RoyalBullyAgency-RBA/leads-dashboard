// A parameter's written type on a function whose type comes from where it is passed or assigned.
// TypeScript accepts it when the caller passes `any`, and when the slot is a method, which it
// compares both ways. Either way the parameter becomes a cast that nothing checks.
import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";
import ts from "typescript";

type Fn = TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression;

function annotated(param: TSESTree.Parameter): TSESTree.Node | undefined {
  if (param.type === AST_NODE_TYPES.TSParameterProperty) return undefined;
  if (param.type === AST_NODE_TYPES.AssignmentPattern) return param.left.typeAnnotation;
  return param.typeAnnotation;
}

export const checkedParameters = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: "problem",
    schema: [],
    messages: {
      any: "The caller passes `any` here, so this type is a cast that nothing checks. Type the parameter `unknown` and check the value.",
      wider:
        "The caller may pass a value this type doesn't allow, which TypeScript only accepts because the slot is a method. Accept what the caller passes, and check it.",
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();

    // An object literal's method takes its type from the property it fills.
    function slotType(tsNode: ts.Node): ts.Type | undefined {
      if (ts.isFunctionExpression(tsNode) || ts.isArrowFunction(tsNode)) {
        return checker.getContextualType(tsNode);
      }
      if (!ts.isMethodDeclaration(tsNode) || !ts.isObjectLiteralExpression(tsNode.parent)) {
        return undefined;
      }
      const object = checker.getContextualType(tsNode.parent);
      const symbol = checker.getSymbolAtLocation(tsNode.name);
      if (object === undefined || symbol === undefined) return undefined;
      const property = checker.getPropertyOfType(object, symbol.name);
      return property === undefined ? undefined : checker.getTypeOfSymbol(property);
    }

    // An `any` inside a type: in a union, an element, a property or what a function returns. Of the
    // default library's types, only elements and what a promise resolves to are read.
    function hasAny(type: ts.Type, depth: number, seen: Set<ts.Type>): boolean {
      if ((type.flags & ts.TypeFlags.Any) !== 0) return true;
      if (depth === 0 || seen.has(type)) return false;
      seen.add(type);
      const inner = (part: ts.Type | undefined) =>
        part !== undefined && hasAny(part, depth - 1, seen);
      if (type.isUnionOrIntersection()) return type.types.some(inner);
      if ((type.flags & ts.TypeFlags.Object) === 0) return false;
      if (inner(checker.getIndexTypeOfType(type, ts.IndexKind.Number))) return true;
      const declarations = type.getSymbol()?.getDeclarations() ?? [];
      const library = declarations.some((declaration) =>
        services.program.isSourceFileDefaultLibrary(declaration.getSourceFile()),
      );
      if (library) {
        const awaited = checker.getAwaitedType(type);
        return awaited !== type && inner(awaited);
      }
      if (inner(checker.getIndexTypeOfType(type, ts.IndexKind.String))) return true;
      const signatures = checker.getSignaturesOfType(type, ts.SignatureKind.Call);
      if (signatures.some((signature) => inner(signature.getReturnType()))) return true;
      return checker
        .getPropertiesOfType(type)
        .some((property) => inner(checker.getTypeOfSymbol(property)));
    }

    // What a caller passes as argument `index`, reading a rest parameter's elements.
    function passedType(signature: ts.Signature, index: number): ts.Type | undefined {
      const slots = signature.getParameters();
      const last = slots.at(-1);
      const declaration = last?.valueDeclaration;
      const rest =
        last !== undefined &&
        declaration !== undefined &&
        ts.isParameter(declaration) &&
        declaration.dotDotDotToken !== undefined;
      const slot = rest && index >= slots.length - 1 ? last : slots[index];
      if (slot === undefined) return undefined;
      const type = checker.getTypeOfSymbol(slot);
      if (slot !== last || !rest || (type.flags & ts.TypeFlags.Any) !== 0) return type;
      return checker.getIndexTypeOfType(type, ts.IndexKind.Number) ?? type;
    }

    function check(node: Fn) {
      const contextual = slotType(services.esTreeNodeToTSNodeMap.get(node));
      if (contextual === undefined) return;
      const parts = contextual.isUnion() ? contextual.types : [contextual];
      const signatures = parts.flatMap((part) =>
        checker.getSignaturesOfType(part, ts.SignatureKind.Call),
      );
      const params = node.params.filter(
        (param) => !(param.type === AST_NODE_TYPES.Identifier && param.name === "this"),
      );
      params.forEach((param, index) => {
        const written = annotated(param);
        if (written === undefined) return;
        const own = checker.getTypeAtLocation(services.esTreeNodeToTSNodeMap.get(param));
        // A function passed where `any` goes is called with `any`.
        const passedTypes =
          (contextual.flags & ts.TypeFlags.Any) !== 0
            ? [contextual]
            : signatures.flatMap((signature) => passedType(signature, index) ?? []);
        for (const passed of passedTypes) {
          if (hasAny(passed, 5, new Set())) {
            if ((own.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) === 0 && own !== passed) {
              context.report({ node: written, messageId: "any" });
              return;
            }
            continue;
          }
          // A rest parameter's type is the array, and a default replaces `undefined`.
          if (param.type === AST_NODE_TYPES.RestElement) continue;
          if ((passed.flags & ts.TypeFlags.TypeParameter) !== 0) continue;
          const arrives =
            param.type === AST_NODE_TYPES.AssignmentPattern
              ? checker.getNonNullableType(passed)
              : passed;
          if (!checker.isTypeAssignableTo(arrives, own)) {
            context.report({ node: written, messageId: "wider" });
            return;
          }
        }
      });
    }

    return { ArrowFunctionExpression: check, FunctionExpression: check };
  },
});
