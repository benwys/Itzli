import Prism from 'prismjs';
import 'prismjs/components/prism-typescript.js';
import 'prismjs/components/prism-json.js';
import 'prismjs/components/prism-bash.js';
import 'prismjs/components/prism-python.js';
import 'prismjs/components/prism-yaml.js';
import 'prismjs/components/prism-markdown.js';
import 'prismjs/components/prism-diff.js';

Prism.manual = true;

// Additional grammars in SPEC §7.6, with their Prism dependencies.
const grammars: Record<string, { load: () => Promise<unknown>; requires?: string[] }> = {
  jsx: { load: () => import('prismjs/components/prism-jsx.js') },
  tsx: { load: () => import('prismjs/components/prism-tsx.js'), requires: ['jsx'] },
  java: { load: () => import('prismjs/components/prism-java.js') },
  c: { load: () => import('prismjs/components/prism-c.js') },
  cpp: { load: () => import('prismjs/components/prism-cpp.js'), requires: ['c'] },
  csharp: { load: () => import('prismjs/components/prism-csharp.js') },
  go: { load: () => import('prismjs/components/prism-go.js') },
  rust: { load: () => import('prismjs/components/prism-rust.js') },
  ruby: { load: () => import('prismjs/components/prism-ruby.js') },
  php: { load: () => import('prismjs/components/prism-php.js'), requires: ['markup-templating'] },
  sql: { load: () => import('prismjs/components/prism-sql.js') },
  toml: { load: () => import('prismjs/components/prism-toml.js') },
  ini: { load: () => import('prismjs/components/prism-ini.js') },
  docker: { load: () => import('prismjs/components/prism-docker.js') },
  kotlin: { load: () => import('prismjs/components/prism-kotlin.js') },
  swift: { load: () => import('prismjs/components/prism-swift.js') },
  lua: { load: () => import('prismjs/components/prism-lua.js') },
  perl: { load: () => import('prismjs/components/prism-perl.js') },
  r: { load: () => import('prismjs/components/prism-r.js') },
  scala: { load: () => import('prismjs/components/prism-scala.js'), requires: ['java'] },
  haskell: { load: () => import('prismjs/components/prism-haskell.js') },
  latex: { load: () => import('prismjs/components/prism-latex.js') },
  makefile: { load: () => import('prismjs/components/prism-makefile.js') },
  powershell: { load: () => import('prismjs/components/prism-powershell.js') },
  nginx: { load: () => import('prismjs/components/prism-nginx.js') },
  graphql: { load: () => import('prismjs/components/prism-graphql.js') },
  regex: { load: () => import('prismjs/components/prism-regex.js') },
  dart: { load: () => import('prismjs/components/prism-dart.js') },
  elixir: { load: () => import('prismjs/components/prism-elixir.js') },
  erlang: { load: () => import('prismjs/components/prism-erlang.js') },
  clojure: { load: () => import('prismjs/components/prism-clojure.js') },
  groovy: { load: () => import('prismjs/components/prism-groovy.js') },
  objectivec: { load: () => import('prismjs/components/prism-objectivec.js'), requires: ['c'] },
  ocaml: { load: () => import('prismjs/components/prism-ocaml.js') },
  matlab: { load: () => import('prismjs/components/prism-matlab.js') },
  nix: { load: () => import('prismjs/components/prism-nix.js') },
  zig: { load: () => import('prismjs/components/prism-zig.js') },
  vim: { load: () => import('prismjs/components/prism-vim.js') },
  http: { load: () => import('prismjs/components/prism-http.js') },
  protobuf: { load: () => import('prismjs/components/prism-protobuf.js') },
  julia: { load: () => import('prismjs/components/prism-julia.js') },
  fsharp: { load: () => import('prismjs/components/prism-fsharp.js') },
  hcl: { load: () => import('prismjs/components/prism-hcl.js') },
  properties: { load: () => import('prismjs/components/prism-properties.js') },
  csv: { load: () => import('prismjs/components/prism-csv.js') },
  json5: { load: () => import('prismjs/components/prism-json5.js') },
  'markup-templating': { load: () => import('prismjs/components/prism-markup-templating.js') },
};

const aliases: Record<string, string> = {
  html: 'markup',
  xml: 'markup',
  svg: 'markup',
  js: 'javascript',
  ts: 'typescript',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  py: 'python',
  'c++': 'cpp',
  cs: 'csharp',
  rs: 'rust',
  rb: 'ruby',
  yml: 'yaml',
  md: 'markdown',
  dockerfile: 'docker',
  kt: 'kotlin',
  hs: 'haskell',
  tex: 'latex',
  ps1: 'powershell',
  objc: 'objectivec',
  terraform: 'hcl',
};

const loads = new Map<string, Promise<unknown>>();

function loadGrammar(language: string): Promise<unknown> {
  const existing = loads.get(language);
  if (existing) return existing;
  if (!Object.hasOwn(grammars, language)) return Promise.resolve();
  const grammar = grammars[language];
  const pending = Promise.all((grammar.requires ?? []).map(loadGrammar)).then(grammar.load);
  loads.set(language, pending);
  return pending;
}

export function highlight(code: HTMLElement, root: HTMLElement): void {
  const declared = [...code.classList, ...(code.parentElement?.classList ?? [])]
    .map((name) => /^(?:lang|language)-(.+)$/i.exec(name)?.[1]?.toLowerCase())
    .find((language) => language !== undefined);
  if (!declared) return;
  const language = Object.hasOwn(aliases, declared) ? aliases[declared] : declared;
  const apply = (): void => {
    const grammar = Prism.languages[language];
    if (root.contains(code) && typeof grammar === 'object' && Object.hasOwn(Prism.languages, language)) {
      try {
        code.innerHTML = Prism.highlight(code.textContent ?? '', grammar, language);
      } catch (error) {
        console.error('[itzli] Prism highlighting failed', error);
      }
    }
  };
  if (Object.hasOwn(Prism.languages, language)) {
    apply();
  } else if (Object.hasOwn(grammars, language)) {
    void loadGrammar(language)
      .then(apply)
      .catch((error: unknown) => console.error('[itzli] Prism grammar failed', error));
  }
}
