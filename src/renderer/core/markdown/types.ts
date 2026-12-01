/** Contract of the OFM renderer (SPEC §7.2). Changes only via the coordinator. */

export interface RenderOptions {
  strictLineBreaks: boolean;
  loadRemoteImages: boolean;
  allowIframes: boolean;
  /** Absolute directory of the document, used to resolve local links, images and embeds. */
  docDir: string;
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface Section {
  /** p | h1..h6 | ul | ol | blockquote | callout | pre | mermaid | math | table | hr | html | footnotes … */
  kind: string;
  /** Wrapper class: el-p, el-h2, el-ul, el-ol, el-blockquote, el-pre, el-table, el-hr, el-div. */
  className: string;
  lineStart: number;
  lineEnd: number;
  level?: HeadingLevel;
  headingId?: string;
  blockId?: string;
  /** Sanitized inner HTML of the wrapper. */
  html: string;
}

export interface HeadingInfo {
  level: HeadingLevel;
  text: string;
  id: string;
  line: number;
}

export type PropertyType =
  | 'text'
  | 'list'
  | 'number'
  | 'checkbox'
  | 'date'
  | 'datetime'
  | 'tags'
  | 'aliases'
  | 'cssclasses'
  | 'empty'
  | 'object';

export interface Property {
  key: string;
  type: PropertyType;
  value: unknown;
}

export interface Frontmatter {
  raw: string;
  lineStart: 0;
  /** Line of the closing delimiter. */
  lineEnd: number;
  format: 'yaml' | 'json';
  data: Record<string, unknown> | null;
  error: string | null;
  properties: Property[];
  cssclasses: string[];
  tags: string[];
}

export interface RenderResult {
  frontmatter: Frontmatter | null;
  sections: Section[];
  /** HTML of section.footnotes (goes into .mod-footer), null when the document has no footnotes. */
  footnotesHtml: string | null;
  /** Footnote id ('1', '2', …) → rendered HTML of its content (hover popovers). */
  footnotes: Record<string, string>;
  headings: HeadingInfo[];
  stats: { words: number; characters: number };
  features: { math: boolean; mermaid: boolean; code: boolean; tasks: boolean; embeds: boolean };
}
