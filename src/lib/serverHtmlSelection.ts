// Minimal server-only selection API for the extraction routines. All selectors
// are constants in our code; external HTML is parsed, never executed or loaded.
import { is, selectAll } from 'css-select';
import { isTag, Text, type AnyNode, type Element, type Document } from 'domhandler';
import { removeElement, replaceElement, textContent } from 'domutils';

const childrenOf = (node: AnyNode): AnyNode[] => 'children' in node ? node.children : [];
const distinct = <T>(nodes: T[]): T[] => [...new Set(nodes)];

export class HtmlSelection<T extends AnyNode = AnyNode> {
  private readonly nodes: T[];
  constructor(nodes: T[]) { this.nodes = nodes; }
  get length(): number { return this.nodes.length; }
  first(): HtmlSelection<T> { return new HtmlSelection(this.nodes.slice(0, 1)); }
  toArray(): T[] { return this.nodes.slice(); }
  each(fn: (index: number, node: T) => void): this {
    this.nodes.forEach((node, index) => fn(index, node));
    return this;
  }
  attr(name: string): string | undefined {
    const node = this.nodes[0];
    return node && isTag(node) ? node.attribs[name] : undefined;
  }
  text(): string { return textContent(this.nodes); }
  find(selector: string): HtmlSelection<Element> {
    return new HtmlSelection(distinct(selectAll(selector, this.nodes.flatMap(childrenOf))));
  }
  children(selector?: string): HtmlSelection<Element> {
    const elements = distinct(this.nodes.flatMap(childrenOf).filter(isTag));
    return new HtmlSelection(selector ? elements.filter(node => is(node, selector)) : elements);
  }
  contents(): HtmlSelection<AnyNode> { return new HtmlSelection(distinct(this.nodes.flatMap(childrenOf))); }
  hasClass(name: string): boolean {
    return this.nodes.some(node => isTag(node) && (node.attribs.class || '').split(/\s+/).includes(name));
  }
  closest(selector: string): HtmlSelection<Element> {
    const matches: Element[] = [];
    for (const start of this.nodes) {
      let node: AnyNode | null = start;
      while (node) {
        if (isTag(node) && is(node, selector)) { matches.push(node); break; }
        node = node.parent;
      }
    }
    return new HtmlSelection(distinct(matches));
  }
  clone(): HtmlSelection<T> { return new HtmlSelection(this.nodes.map(node => node.cloneNode(true) as T)); }
  remove(): this { this.nodes.forEach(removeElement); return this; }
  // The only replacement operation used by the extractors is plain text (BR → LF).
  replaceWith(text: string): this {
    this.nodes.forEach(node => { if (node.parent) replaceElement(node, new Text(text)); });
    return this;
  }
}

export interface HtmlDocument {
  (selector: string): HtmlSelection<Element>;
  <T extends AnyNode>(node: T): HtmlSelection<T>;
  root(): HtmlSelection<Document>;
}

export function createHtmlDocument(root: Document): HtmlDocument {
  const select = ((input: string | AnyNode) => typeof input === 'string'
    ? new HtmlSelection(selectAll(input, root.children))
    : new HtmlSelection([input])) as HtmlDocument;
  select.root = () => new HtmlSelection([root]);
  return select;
}
