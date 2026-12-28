import { parse } from 'parse5';
import { adapter } from 'parse5-htmlparser2-tree-adapter';
import { createHtmlDocument, type HtmlDocument } from './serverHtmlSelection.ts';

// Defense in depth for HTML from untrusted sources.
// These budgets are intentionally independent of network response limits.
export const HTML_BUDGET = { chars: 5 * 1024 * 1024, tags: 40000, depth: 256, nodes: 60000, siblings: 4000 } as const;
const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const OPTIONAL = new Set('p li dt dd tr td th thead tbody tfoot colgroup option optgroup rt rp html head body'.split(' '));

export function exceedsHtmlBudget(html: string): boolean {
  if (html.length > HTML_BUDGET.chars) return true;
  const token = /<!--[\s\S]*?(?:-->|$)|<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)|<(\/?)([a-zA-Z][^\s/>]*)([^<>]*)>?/gi;
  let tags = 0;
  let depth = 0;
  let m: RegExpExecArray | null;
  while ((m = token.exec(html)) !== null) {
    if (++tags > HTML_BUDGET.tags) return true;
    const tag = m[3]?.toLowerCase();
    if (!tag || VOID.has(tag) || OPTIONAL.has(tag)) continue;
    if (m[2]) depth = Math.max(0, depth - 1);
    else if (!m[4].trimEnd().endsWith('/') && ++depth > HTML_BUDGET.depth) return true;
  }
  return false;
}

type TreeNode = { type: string; children?: TreeNode[] };
function exceedsTreeBudget(root: TreeNode): boolean {
  const stack: Array<{ node: TreeNode; depth: number }> = [{ node: root, depth: 0 }];
  let count = 0;
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    if (++count > HTML_BUDGET.nodes || depth > HTML_BUDGET.depth) return true;
    const children = node.children || [];
    if (children.length > HTML_BUDGET.siblings || children.length + stack.length + count > HTML_BUDGET.nodes) return true;
    for (const child of children) stack.push({ node: child, depth: depth + 1 });
  }
  return false;
}

const emptyDocument = () => createHtmlDocument(parse('', { treeAdapter: adapter }));
export function loadHtmlSafe(html: string): HtmlDocument {
  if (exceedsHtmlBudget(html)) return emptyDocument();
  try {
    const parsed = parse(html, { treeAdapter: adapter });
    return exceedsTreeBudget(parsed) ? emptyDocument() : createHtmlDocument(parsed);
  } catch {
    // Do not run selectors on malformed or unbounded trees.
    return emptyDocument();
  }
}
