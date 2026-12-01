/**
 * Lightweight YAML frontmatter BlockParser + StreamLanguage tokenizer for CodeMirror 6.
 * Prevents Markdown from misparsing YAML frontmatter (e.g. `[a, b]` as links or closing `---`
 * as a Setext heading underline) and highlights YAML keys, values, lists, and comments using
 * standard @lezer/highlight tags. Owner: W5 / agy-b.
 */
import type * as CmLangMarkdown from '@codemirror/lang-markdown';
import type * as CmLanguage from '@codemirror/language';
import type * as LezerHighlight from '@lezer/highlight';

type MarkdownExtension = NonNullable<NonNullable<Parameters<typeof CmLangMarkdown.markdown>[0]>['extensions']>;

interface YamlStreamState {
  inValue: boolean;
  flowStack: ('seq' | 'map')[];
  blockScalarIndent: number | null;
}

const OPEN_FENCE_RE = /^---[ \t]*$/;
const CLOSE_FENCE_RE = /^(?:---|\.\.\.)[ \t]*$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?(?=$|[\s,\]}])/;
const NUMBER_RE = /^[+-]?(?:0x[0-9a-fA-F]+|0o[0-7]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?=$|[\s,\]}])/;
const BOOL_RE = /^(?:true|false)(?=$|[\s,\]}])/i;
const NULL_RE = /^(?:null|~)(?=$|[\s,\]}])/i;
const URL_RE = /^https?:\/\/[^\s,\]}]+/;
const BLOCK_SCALAR_RE = /^[|>][+-]?\d*(?=$|[ \t]+#|[ \t]*$)/;
const QUOTED_DOUBLE_KEY_RE = /^"(?:[^"\\]|\\.)*"(?=[ \t]*:)/;
const QUOTED_SINGLE_KEY_RE = /^'(?:[^']|'')*'(?=[ \t]*:)/;
const UNQUOTED_KEY_RE = /^[^:[\]{},#"'&*!|>%@`\s][^:[\]{},#]*?(?=[ \t]*:(?:[ \t]|$))/;
const FLOW_UNQUOTED_KEY_RE = /^[^:[\]{},#"'&*!|>%@`\s][^:[\]{},#]*?(?=[ \t]*:)/;
const ANCHOR_OR_TAG_RE = /^(?:[&*][^\s,[\]{}]+|![^\s,[\]{}]*)/;

/** Returns true when `source` starts with `---` on line 1 and has a closing `---` or `...` line. */
export function hasClosingFrontmatter(source: string): boolean {
  const firstNl = source.indexOf('\n');
  if (firstNl < 0) return false;
  if (!OPEN_FENCE_RE.test(source.slice(0, firstNl))) return false;
  let pos = firstNl + 1;
  while (pos <= source.length) {
    const nextNl = source.indexOf('\n', pos);
    const end = nextNl < 0 ? source.length : nextNl;
    if (CLOSE_FENCE_RE.test(source.slice(pos, end))) return true;
    if (nextNl < 0) break;
    pos = nextNl + 1;
  }
  return false;
}

function createYamlStreamLanguage(
  langMod: typeof CmLanguage,
  highlightMod: typeof LezerHighlight,
): CmLanguage.StreamLanguage<YamlStreamState> {
  const { tags } = highlightMod;

  return langMod.StreamLanguage.define<YamlStreamState>({
    startState: () => ({
      inValue: false,
      flowStack: [],
      blockScalarIndent: null,
    }),

    copyState: (state) => ({
      inValue: state.inValue,
      flowStack: [...state.flowStack],
      blockScalarIndent: state.blockScalarIndent,
    }),

    tokenTable: {
      comment: tags.comment,
      propertyName: tags.propertyName,
      punctuation: tags.punctuation,
      string: tags.string,
      number: tags.number,
      bool: tags.bool,
      atom: tags.atom,
      url: tags.url,
      meta: tags.meta,
      list: tags.list,
    },

    token(stream, state) {
      if (stream.sol()) {
        if (state.blockScalarIndent !== null) {
          if (stream.eol() || /^[ \t]*$/.test(stream.string)) {
            stream.skipToEnd();
            return null;
          }
          if (stream.indentation() > state.blockScalarIndent) {
            stream.skipToEnd();
            return 'string';
          }
          state.blockScalarIndent = null;
        }
        if (state.flowStack.length === 0) {
          state.inValue = false;
        }
      }

      if (stream.eatSpace()) return null;

      const ch = stream.peek();
      if (!ch) return null;

      // Comments start with '#' at start of line or after whitespace
      if (ch === '#' && (stream.pos === 0 || /[ \t]/.test(stream.string[stream.pos - 1]))) {
        stream.skipToEnd();
        return 'comment';
      }

      const inFlow = state.flowStack.length > 0;
      const flowTop = inFlow ? state.flowStack[state.flowStack.length - 1] : null;

      // Block sequence item marker ('-' followed by space or EOL at start of line/indent)
      if (!inFlow && !state.inValue && ch === '-' && stream.match(/^-(?=[ \t]|$)/)) {
        return 'list';
      }

      // Flow collection delimiters
      if (ch === '[') {
        stream.next();
        state.flowStack.push('seq');
        state.inValue = true;
        return 'punctuation';
      }
      if (ch === '{') {
        stream.next();
        state.flowStack.push('map');
        state.inValue = false;
        return 'punctuation';
      }
      if (ch === ']' || ch === '}') {
        stream.next();
        if (state.flowStack.length > 0) state.flowStack.pop();
        return 'punctuation';
      }
      if (inFlow && ch === ',') {
        stream.next();
        state.inValue = flowTop === 'seq';
        return 'punctuation';
      }

      // Keys (mapping entries at block level or inside flow maps)
      const expectKey = (!inFlow && !state.inValue) || (flowTop === 'map' && !state.inValue);
      if (expectKey) {
        if (ch === '"' && stream.match(QUOTED_DOUBLE_KEY_RE)) return 'propertyName';
        if (ch === "'" && stream.match(QUOTED_SINGLE_KEY_RE)) return 'propertyName';
        if (stream.match(inFlow ? FLOW_UNQUOTED_KEY_RE : UNQUOTED_KEY_RE)) return 'propertyName';
        if (ch === ':') {
          stream.next();
          state.inValue = true;
          return 'punctuation';
        }
      }

      // Quoted string values
      if (ch === '"') {
        stream.next();
        while (!stream.eol()) {
          const c = stream.next();
          if (c === '\\') {
            stream.next();
          } else if (c === '"') {
            break;
          }
        }
        return 'string';
      }
      if (ch === "'") {
        stream.next();
        while (!stream.eol()) {
          const c = stream.next();
          if (c === "'") {
            if (stream.peek() === "'") stream.next();
            else break;
          }
        }
        return 'string';
      }

      // Block scalar header (|, >, |-, >+)
      if (!inFlow && state.inValue && (ch === '|' || ch === '>') && stream.match(BLOCK_SCALAR_RE)) {
        state.blockScalarIndent = stream.indentation();
        return 'meta';
      }

      // Anchors, aliases, and explicit YAML tags
      if ((ch === '&' || ch === '*' || ch === '!') && stream.match(ANCHOR_OR_TAG_RE)) {
        return 'meta';
      }

      // Typed scalar values
      if (stream.match(BOOL_RE)) return 'bool';
      if (stream.match(NULL_RE)) return 'atom';
      if (stream.match(ISO_DATE_RE)) return 'atom';
      if (stream.match(NUMBER_RE)) return 'number';
      if (stream.match(URL_RE)) return 'url';

      // Plain unquoted scalar (stop before flow punctuation or whitespace + '#')
      const start = stream.pos;
      while (!stream.eol()) {
        const cur = stream.peek();
        if (!cur) break;
        if (inFlow && (cur === ',' || cur === ']' || cur === '}')) break;
        if (cur === '#' && stream.pos > start && /[ \t]/.test(stream.string[stream.pos - 1])) break;
        if ((cur === ' ' || cur === '\t') && /^[ \t]+(?:#|$)/.test(stream.string.slice(stream.pos))) break;
        if (inFlow && (cur === ' ' || cur === '\t') && /^[ \t]+[,\]}]/.test(stream.string.slice(stream.pos))) break;
        stream.next();
      }
      if (stream.pos > start) return 'string';

      stream.next();
      return null;
    },
  });
}

const TOKEN_TO_NODE: Record<string, string> = {
  comment: 'YamlComment',
  propertyName: 'YamlKey',
  punctuation: 'YamlPunctuation',
  string: 'YamlString',
  number: 'YamlNumber',
  bool: 'YamlBool',
  atom: 'YamlAtom',
  url: 'YamlUrl',
  list: 'YamlListMark',
  meta: 'YamlMeta',
};

export function createFrontmatterExtension(
  langMod: typeof CmLanguage,
  highlightMod: typeof LezerHighlight,
  getDocText: () => string,
): MarkdownExtension {
  const { tags } = highlightMod;
  const yamlLanguage = createYamlStreamLanguage(langMod, highlightMod);

  return {
    defineNodes: [
      { name: 'Frontmatter', block: true },
      { name: 'FrontmatterMark', style: tags.processingInstruction },
      { name: 'YamlComment', style: tags.comment },
      { name: 'YamlKey', style: tags.propertyName },
      { name: 'YamlPunctuation', style: tags.punctuation },
      { name: 'YamlString', style: tags.string },
      { name: 'YamlNumber', style: tags.number },
      { name: 'YamlBool', style: tags.bool },
      { name: 'YamlAtom', style: tags.atom },
      { name: 'YamlUrl', style: tags.url },
      { name: 'YamlListMark', style: tags.list },
      { name: 'YamlMeta', style: tags.meta },
    ],
    parseBlock: [
      {
        name: 'Frontmatter',
        before: 'HorizontalRule',
        parse(cx, line) {
          if (cx.lineStart !== 0 || cx.depth !== 1 || !OPEN_FENCE_RE.test(line.text)) return false;
          if (!hasClosingFrontmatter(getDocText())) return false;

          const openEnd = line.text.length;
          const bodyLines: string[] = [];
          let bodyStart = -1;
          let closeStart = -1;
          let closeEnd = -1;

          while (cx.nextLine()) {
            if (CLOSE_FENCE_RE.test(line.text)) {
              closeStart = cx.lineStart;
              closeEnd = cx.lineStart + line.text.length;
              break;
            }
            if (bodyStart < 0) bodyStart = cx.lineStart;
            bodyLines.push(line.text);
          }

          if (closeStart < 0) return false;

          const children = [cx.elt('FrontmatterMark', 0, openEnd)];
          const body = bodyLines.join('\n');
          if (body.length > 0 && bodyStart >= 0) {
            const offset = bodyStart;
            const yamlTree = yamlLanguage.parser.parse(body);
            yamlTree.iterate({
              enter(node) {
                const mapped = TOKEN_TO_NODE[node.name];
                if (mapped && node.to > node.from) {
                  children.push(cx.elt(mapped, offset + node.from, offset + node.to));
                }
              },
            });
          }
          children.push(cx.elt('FrontmatterMark', closeStart, closeEnd));

          cx.addElement(cx.elt('Frontmatter', 0, closeEnd, children));
          cx.nextLine();
          return true;
        },
      },
    ],
  };
}
