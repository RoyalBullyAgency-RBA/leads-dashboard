// A call's type parameter that no argument's value fixes. TypeScript then takes it from a written
// type argument, or from the written type of a callback's parameter, and checks neither against
// what runs. Both are casts, such as supabase's `.single<Lead>()` or react-query's
// `getQueryData<Lead>()`.
import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";
import ts from "typescript";

type Generic = ts.SignatureDeclaration | ts.ClassLikeDeclaration;

// Whether `node` names one of `names` anywhere inside it.
function mentions(node: ts.Node | undefined, names: ReadonlySet<string>): boolean {
  if (node === undefined) return false;
  if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) {
    if (names.has(node.typeName.text)) return true;
  }
  return ts.forEachChild(node, (child) => mentions(child, names) || undefined) ?? false;
}

// The names in `node` where a value of that type goes in, rather than comes out. A function's
// parameter flips the direction, so `(resolve: (value: T) => void) => void` takes in a `T`.
// Some positions check nothing about the type they name, so the search stops there: `keyof T` is
// only a string, `T[K]` takes nothing in from `T` or `K`, a conditional's check only picks a branch,
// and an optional mapped type such as `Partial<T>` accepts `{}`. A type alias is read through.
function takenIn(
  checker: ts.TypeChecker,
  node: ts.Node,
  names: ReadonlySet<string>,
  into: boolean,
  found: Set<string>,
  aliases: ReadonlySet<ts.TypeAliasDeclaration> = new Set(),
) {
  const walk = (child: ts.Node, direction = into) => {
    takenIn(checker, child, names, direction, found, aliases);
  };
  if (ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.KeyOfKeyword) return;
  if (ts.isIndexedAccessTypeNode(node)) return;
  if (ts.isConditionalTypeNode(node)) {
    walk(node.trueType);
    walk(node.falseType);
    return;
  }
  if (ts.isMappedTypeNode(node)) {
    const optional =
      node.questionToken !== undefined && node.questionToken.kind !== ts.SyntaxKind.MinusToken;
    if (optional) return;
    // `{ [K in keyof T]: … }` needs every key of `T`.
    const constraint = node.typeParameter.constraint;
    if (
      constraint !== undefined &&
      ts.isTypeOperatorNode(constraint) &&
      constraint.operator === ts.SyntaxKind.KeyOfKeyword
    ) {
      walk(constraint.type);
    }
    if (node.type !== undefined) walk(node.type);
    return;
  }
  if (ts.isTypeReferenceNode(node)) {
    if (ts.isIdentifier(node.typeName) && names.has(node.typeName.text)) {
      if (into) found.add(node.typeName.text);
      return;
    }
    const alias = aliasOf(checker, node.typeName);
    // An intrinsic alias, such as `NoInfer<T>`, has no body to read, and each is its argument
    // or a string made from it.
    if (alias !== undefined && alias.type.kind !== ts.SyntaxKind.IntrinsicKeyword) {
      if (aliases.has(alias)) return;
      // Which of the alias's own parameters its body takes in, then the arguments in those places.
      const own = new Set((alias.typeParameters ?? []).map(({ name }) => name.text));
      const ownFound = new Set<string>();
      takenIn(checker, alias.type, own, true, ownFound, new Set([...aliases, alias]));
      (alias.typeParameters ?? []).forEach((parameter, index) => {
        const argument = node.typeArguments?.[index];
        if (argument !== undefined && ownFound.has(parameter.name.text)) walk(argument);
      });
      return;
    }
  }
  if (ts.isFunctionLike(node)) {
    for (const parameter of node.parameters) {
      if (parameter.type !== undefined) walk(parameter.type, !into);
    }
    if (node.type !== undefined) walk(node.type);
    return;
  }
  ts.forEachChild(node, (child) => {
    walk(child);
  });
}

function aliasOf(
  checker: ts.TypeChecker,
  name: ts.EntityName,
): ts.TypeAliasDeclaration | undefined {
  let symbol = checker.getSymbolAtLocation(name);
  if (symbol !== undefined && (symbol.flags & ts.SymbolFlags.Alias) !== 0) {
    symbol = checker.getAliasedSymbol(symbol);
  }
  return symbol?.declarations?.find(ts.isTypeAliasDeclaration);
}

function typeParametersOf(declaration: Generic): readonly ts.TypeParameterDeclaration[] {
  if (ts.isConstructorDeclaration(declaration)) {
    return declaration.parent.typeParameters ?? [];
  }
  return declaration.typeParameters ?? [];
}

function parametersOf(declaration: Generic): readonly ts.ParameterDeclaration[] {
  if (ts.isClassLike(declaration)) return [];
  return declaration.parameters;
}

// The type parameters an argument's value fixes: those it takes in, and those whose default or
// constraint names one of them.
function fixed(
  checker: ts.TypeChecker,
  declaration: Generic,
): { free: Set<string>; all: string[] } | undefined {
  const all = typeParametersOf(declaration).map(({ name }) => name.text);
  const names = new Set(all);
  const found = new Set<string>();
  for (const parameter of parametersOf(declaration)) {
    // Without a written type the parameter is `any`, which fixes nothing but is no cast either.
    if (parameter.type === undefined) return undefined;
    takenIn(checker, parameter.type, names, true, found);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const typeParameter of typeParametersOf(declaration)) {
      if (!found.has(typeParameter.name.text)) continue;
      for (const other of all) {
        if (found.has(other)) continue;
        const one = new Set([other]);
        if (mentions(typeParameter.default, one) || mentions(typeParameter.constraint, one)) {
          found.add(other);
          grew = true;
        }
      }
    }
  }
  return { free: new Set(all.filter((name) => !found.has(name))), all };
}

function functionTypes(node: ts.TypeNode): ts.FunctionTypeNode[] {
  if (ts.isFunctionTypeNode(node)) return [node];
  if (ts.isParenthesizedTypeNode(node)) return functionTypes(node.type);
  if (ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node)) {
    return node.types.flatMap(functionTypes);
  }
  return [];
}

export const checkedTypeArguments = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: "problem",
    schema: [],
    messages: {
      written:
        "No argument fixes this type parameter, so the type you write here is a cast that nothing checks. Parse the value, or use types that come from it.",
      annotated:
        "No argument fixes the type this parameter has, so its written type picks it, and nothing checks it. Leave the parameter's type out and check the value.",
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();

    function check(node: TSESTree.CallExpression | TSESTree.NewExpression) {
      const call = services.esTreeNodeToTSNodeMap.get(node);
      const declaration = checker.getResolvedSignature(call)?.declaration;
      if (declaration === undefined || ts.isJSDocSignature(declaration)) return;
      const parameters = fixed(checker, declaration);
      if (parameters === undefined || parameters.free.size === 0) return;

      const written = node.typeArguments?.params ?? [];
      written.forEach((argument, index) => {
        const name = parameters.all[index];
        if (name !== undefined && parameters.free.has(name)) {
          context.report({ node: argument, messageId: "written" });
        }
      });
      if (written.length > 0) return;

      const slots = parametersOf(declaration);
      node.arguments.forEach((argument, index) => {
        if (
          argument.type !== AST_NODE_TYPES.ArrowFunctionExpression &&
          argument.type !== AST_NODE_TYPES.FunctionExpression
        ) {
          return;
        }
        const slot = slots[index];
        if (slot?.type === undefined || slot.dotDotDotToken !== undefined) return;
        const types = functionTypes(slot.type);
        argument.params.forEach((param, position) => {
          const annotation =
            param.type === AST_NODE_TYPES.AssignmentPattern
              ? param.left.typeAnnotation
              : param.type === AST_NODE_TYPES.TSParameterProperty
                ? undefined
                : param.typeAnnotation;
          if (annotation === undefined) return;
          const picks = types.some((type) =>
            mentions(type.parameters[position]?.type, parameters.free),
          );
          if (picks) context.report({ node: annotation, messageId: "annotated" });
        });
      });
    }

    return { CallExpression: check, NewExpression: check };
  },
});
