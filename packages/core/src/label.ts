import type { Provider } from "./enums.ts";

/**
 * Connectors store one label per connection: `<identity> (<plan>)`, or only the identity, or
 * a generic product name when the provider gave no identity. The overview shows the parts
 * separately, so this splits the label without asking the provider again.
 */

/**
 * The label a connector falls back to when it has no email or login. It doubles as the product
 * name: Copilot labels read `<login> (Copilot)`, where the parentheses hold the product, not a plan.
 */
const fallbackLabels: Readonly<Record<Provider, string>> = {
  codex: "Codex",
  claude: "Claude",
  grok: "Grok",
  antigravity: "Antigravity",
  copilot: "Copilot",
  cursor: "Cursor",
  vercel_ai_gateway: "Vercel AI Gateway",
};

export interface SplitLabel {
  /** Text before a trailing parenthesis group; null when empty or only the generic fallback. */
  readonly identity: string | null;
  /** Text inside the trailing parentheses; null when absent or only the product name. */
  readonly plan: string | null;
}

/** The label's text before its trailing "(...)" group, and the text inside that group. */
function labelParts(label: string): { readonly head: string; readonly tail: string } {
  const trimmed = label.trim();
  // A trailing "(...)" with no parenthesis inside it holds the plan. Found by index, not by a regex, so a long run of
  // spaces cannot make the match slow.
  const open = trimmed.endsWith(")") ? trimmed.lastIndexOf("(") : -1;
  const inner = open >= 0 ? trimmed.slice(open + 1, -1) : null;
  const hasPlan = inner !== null && !inner.includes(")");
  return {
    head: (hasPlan ? trimmed.slice(0, open) : trimmed).trim(),
    tail: (hasPlan ? inner : "").trim(),
  };
}

/** The stored label with its plan replaced, so a refresh that reads only the plan keeps the stored email. */
export function withPlan(label: string, plan: string): string {
  return `${labelParts(label).head} (${plan})`;
}

export function splitLabel(provider: Provider, label: string): SplitLabel {
  const { head, tail } = labelParts(label);
  const identity = head === "" || head === fallbackLabels[provider] ? null : head;
  // "Antigravity Starter Quota" repeats the product name; the plan is "Starter Quota".
  const product = fallbackLabels[provider];
  const bare = tail.startsWith(`${product} `) ? tail.slice(product.length + 1).trim() : tail;
  const plan = bare === "" || bare === product ? null : bare;
  return { identity, plan };
}
