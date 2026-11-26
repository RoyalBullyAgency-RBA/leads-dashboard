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

    // Whether an `any` in what is passed lands where the written type names something other than
    // `any` or `unknown`. The two are walked side by side, so a part the written type repeats or
    // leaves out doesn't count.
    function anyReaches(passed: ts.Type, own: ts.Type, depth: number): boolean {
      if ((own.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) return false;
      if ((passed.flags & ts.TypeFlags.Any) !== 0) return true;
      if (passed === own || depth === 0) return false;
      const next = (from: ts.Type | undefined, to: ts.Type | undefined) =>
        from !== undefined && to !== undefined && anyReaches(from, to, depth - 1);
      const owns = own.isUnion() ? own.types : [own];
      if (passed.isUnion()) {
        return passed.types.some((part) => !owns.includes(part) && anyReaches(part, own, depth));
      }
      if (own.isUnion()) return owns.some((part) => anyReaches(passed, part, depth));
      if ((passed.flags & ts.TypeFlags.Object) === 0) return false;
      const index = (type: ts.Type, kind: ts.IndexKind) => checker.getIndexTypeOfType(type, kind);
      if (next(index(passed, ts.IndexKind.Number), index(own, ts.IndexKind.Number))) return true;
      const declarations = passed.getSymbol()?.getDeclarations() ?? [];
      const library = declarations.some((declaration) =>
        services.program.isSourceFileDefaultLibrary(declaration.getSourceFile()),
      );
      if (library) {
        const awaited = checker.getAwaitedType(passed);
        return awaited !== passed && next(awaited, checker.getAwaitedType(own));
      }
      if (next(index(passed, ts.IndexKind.String), index(own, ts.IndexKind.String))) return true;
      const returns = (type: ts.Type) =>
        checker.getSignaturesOfType(type, ts.SignatureKind.Call)[0]?.getReturnType();
      if (next(returns(passed), returns(own))) return true;
      return checker.getPropertiesOfType(passed).some((property) => {
        const mine = checker.getPropertyOfType(own, property.name);
        return (
          mine !== undefined &&
          next(checker.getTypeOfSymbol(property), checker.getTypeOfSymbol(mine))
        );
      });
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

    // Whether what a caller passes as argument `index` reaches a parameter of type `own` unchecked.
    function compare(
      contextual: ts.Type,
      signatures: readonly ts.Signature[],
      index: number,
      own: ts.Type,
      param: { rest: boolean; optional: boolean },
    ): "any" | "wider" | undefined {
      // A function passed where `any` goes is called with `any`.
      const passedTypes =
        (contextual.flags & ts.TypeFlags.Any) !== 0
          ? [contextual]
          : signatures.flatMap((signature) => passedType(signature, index) ?? []);
      for (const passed of passedTypes) {
        // A rest parameter's written type is the array of what each argument arrives as.
        const each = param.rest
          ? (checker.getIndexTypeOfType(own, ts.IndexKind.Number) ?? own)
          : own;
        if (anyReaches(passed, each, 5)) return "any";
        // Any other `any` makes the comparison below accept anything.
        if (hasAny(passed, 5, new Set())) continue;
        // A rest parameter's type is the array, and a default replaces `undefined`.
        if (param.rest) continue;
        if ((passed.flags & ts.TypeFlags.TypeParameter) !== 0) continue;
        const arrives = param.optional ? checker.getNonNullableType(passed) : passed;
        if (!checker.isTypeAssignableTo(arrives, own)) return "wider";
      }
      return undefined;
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
        const problem = compare(contextual, signatures, index, own, {
          rest: param.type === AST_NODE_TYPES.RestElement,
          optional: param.type === AST_NODE_TYPES.AssignmentPattern,
        });
        if (problem !== undefined) context.report({ node: written, messageId: problem });
      });
    }

    // A function passed by name, such as `query.then(handle)`: its parameters' types are written
    // where it is declared, so they are compared with what the call passes in the same way.
    function checkReference(node: TSESTree.CallExpression | TSESTree.NewExpression) {
      for (const argument of node.arguments) {
        if (argument.type !== AST_NODE_TYPES.Identifier) continue;
        const tsArgument = services.esTreeNodeToTSNodeMap.get(argument);
        if (!ts.isIdentifier(tsArgument)) continue;
        const declared = declaredFunction(tsArgument);
        if (declared === undefined) continue;
        const contextual = checker.getContextualType(tsArgument);
        if (contextual === undefined) continue;
        const parts = contextual.isUnion() ? contextual.types : [contextual];
        const signatures = parts.flatMap((part) =>
          checker.getSignaturesOfType(part, ts.SignatureKind.Call),
        );
        const params = declared.parameters.filter(
          (param) => !(ts.isIdentifier(param.name) && param.name.text === "this"),
        );
        // One report for the argument, at its first unchecked parameter.
        params.some((param, index) => {
          if (param.type === undefined) return false;
          const own = checker.getTypeFromTypeNode(param.type);
          const problem = compare(contextual, signatures, index, own, {
            rest: param.dotDotDotToken !== undefined,
            optional: param.questionToken !== undefined || param.initializer !== undefined,
          });
          if (problem !== undefined) context.report({ node: argument, messageId: problem });
          return problem !== undefined;
        });
      }
    }

    // The function declared under a name: a function declaration, or a `const` set to one.
    function declaredFunction(name: ts.Node): ts.SignatureDeclaration | undefined {
      let symbol = checker.getSymbolAtLocation(name);
      if (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) {
        symbol = checker.getAliasedSymbol(symbol);
      }
      const declaration = symbol?.valueDeclaration;
      if (declaration === undefined) return undefined;
      if (ts.isFunctionDeclaration(declaration)) {
        // Overloads: which one the call picks isn't known here.
        const overloads = symbol?.declarations?.filter(ts.isFunctionDeclaration) ?? [];
        return overloads.length === 1 && declaration.typeParameters === undefined
          ? declaration
          : undefined;
      }
      if (!ts.isVariableDeclaration(declaration) || declaration.initializer === undefined) {
        return undefined;
      }
      let value: ts.Expression = declaration.initializer;
      while (ts.isParenthesizedExpression(value) || ts.isSatisfiesExpression(value)) {
        value = value.expression;
      }
      if (!ts.isArrowFunction(value) && !ts.isFunctionExpression(value)) return undefined;
      return value.typeParameters === undefined ? value : undefined;
    }

    return {
      ArrowFunctionExpression: check,
      FunctionExpression: check,
      CallExpression: checkReference,
      NewExpression: checkReference,
    };
  },
});
