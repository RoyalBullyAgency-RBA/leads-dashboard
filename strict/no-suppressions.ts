// Finds what switches a check off, anywhere in a file's text and in any case, because the tools
// that honour these comments read more places and spellings than one rule's parser sees.
// Each pattern is spelt so that this file doesn't match it.
import type { Rule } from "eslint";

const suppressions: { pattern: RegExp; message: string }[] = [
  {
    pattern: /eslint[-](disable|enable|env)/giu,
    message: "An ESLint directive switches lint off. Fix the problem instead.",
  },
  {
    pattern: /[/][*]\s*eslint\s/giu,
    message: "An inline ESLint config changes the rules. Fix the problem instead.",
  },
  {
    pattern: /[@]ts[-](ignore|expect[-]error|nocheck)/giu,
    message: "A TypeScript directive hides type errors. Fix the error instead.",
  },
  {
    pattern: /[/]{3}\s*<\s*(reference|amd)/giu,
    message: "A triple-slash directive adds types or globals that nothing checks.",
  },
  {
    pattern: /prettier[-]ignore/giu,
    message: "Let Prettier format the code.",
  },
];

export const noSuppressions: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: { description: "Forbid comments that switch a check off" },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        const { text } = context.sourceCode;
        for (const { pattern, message } of suppressions) {
          for (const match of text.matchAll(pattern)) {
            const start = context.sourceCode.getLocFromIndex(match.index);
            const end = context.sourceCode.getLocFromIndex(match.index + match[0].length);
            context.report({ loc: { start, end }, message });
          }
        }
      },
    };
  },
};
