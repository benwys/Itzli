// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { countWords, headingSlug, renderMarkdown } from '../../../src/renderer/core/markdown';
import type { RenderOptions } from '../../../src/renderer/core/markdown';
import showcase from '../../fixtures/showcase.md?raw';

const corpus = import.meta.glob('../../fixtures/ofm/*.{md,html}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const OPTS: RenderOptions = { strictLineBreaks: false, loadRemoteImages: true, allowIframes: true, docDir: '/doc' };
const render = (src: string, o: Partial<RenderOptions> = {}) => renderMarkdown(src, { ...OPTS, ...o });
const html = (src: string, o: Partial<RenderOptions> = {}) =>
  render(src, o)
    .sections.map((s) => s.html)
    .join('\n');

describe('countWords / headingSlug', () => {
  it('counts words with inner apostrophes/hyphens, CJK per character, characters without newlines', () => {
    expect(countWords("don't stop well-known 2024")).toEqual({ words: 4, characters: 26 });
    expect(countWords('日本語 text').words).toBe(4);
    expect(countWords('a\nb').characters).toBe(2);
    expect(countWords('').words).toBe(0);
  });
  it('builds GitHub-style unique slugs', () => {
    const used = new Set<string>();
    expect(headingSlug('Inline formatting', used)).toBe('inline-formatting');
    expect(headingSlug('Inline formatting', used)).toBe('inline-formatting-1');
    expect(headingSlug('Zażółć gęślą!', used)).toBe('zażółć-gęślą');
    expect(headingSlug('a_b  c?', used)).toBe('a_b--c');
    expect(headingSlug('!!!', used)).toBe('heading');
  });
  it('resumes suffix searches for repeated headings and skips literal collisions', () => {
    class CountingSet extends Set<string> {
      lookups = 0;

      override has(value: string): boolean {
        this.lookups++;
        return super.has(value);
      }
    }
    const used = new CountingSet(['heading', 'heading-1', 'heading-3']);
    const suffixes = new Map<string, number>();
    const duplicates = Array.from({ length: 10_000 }, () => headingSlug('Heading', used, suffixes));
    expect(duplicates.slice(0, 3)).toEqual(['heading-2', 'heading-4', 'heading-5']);
    expect(duplicates.at(-1)).toBe('heading-10002');
    expect(used.size).toBe(10_003);
    expect(used.lookups).toBeLessThan(30_000);

    const doc = '# Heading\n# Heading-1\n# Heading\n# Heading';
    expect(render(doc).headings.map((heading) => heading.id)).toEqual([
      'heading',
      'heading-1',
      'heading-2',
      'heading-3',
    ]);
  });
});

describe('frontmatter (§5.4)', () => {
  it('parses YAML, infers property types, maps lines after it', () => {
    const r = render(
      '---\ntags: [a, "#b"]\naliases: x\ncssclasses: wide dark\nn: 4.5\nok: true\nd: 2026-12-01\nt: 2026-12-01T18:30\ne:\nl: [1, 2]\no: {k: v}\ns: hello\n---\n\nText',
    );
    const fm = r.frontmatter!;
    expect(fm.error).toBeNull();
    expect(fm.lineEnd).toBe(12);
    expect(Object.fromEntries(fm.properties.map((p) => [p.key, p.type]))).toEqual({
      tags: 'tags',
      aliases: 'aliases',
      cssclasses: 'cssclasses',
      n: 'number',
      ok: 'checkbox',
      d: 'date',
      t: 'datetime',
      e: 'empty',
      l: 'list',
      o: 'object',
      s: 'text',
    });
    expect(fm.tags).toEqual(['a', 'b']);
    expect(fm.cssclasses).toEqual(['wide', 'dark']);
    expect(r.sections[0]).toMatchObject({ kind: 'p', lineStart: 14 });
  });
  it('accepts JSON, "..." close, reports invalid YAML without crashing', () => {
    expect(render('---\n{"a": 1}\n...\nx').frontmatter).toMatchObject({ format: 'json', data: { a: 1 } });
    const bad = render('---\na: [1\n---\nbody');
    expect(bad.frontmatter?.error).toBeTruthy();
    expect(bad.frontmatter?.properties).toEqual([]);
    expect(bad.sections.map((s) => s.kind)).toEqual(['p']);
    expect(render('---\n---\nx').frontmatter).toMatchObject({ data: {}, properties: [] });
    expect(render('---\nnot closed').frontmatter).toBeNull();
  });
  it.each(['tags: &self [*self]', 'data: &self { again: *self }'])(
    'reports cyclic aliases in %s and renders the body',
    (raw) => {
      const r = render(`---\n${raw}\n---\n\nBody remains visible.`);
      expect(r.frontmatter).toMatchObject({
        raw,
        error: 'Circular YAML alias in frontmatter',
        data: null,
        properties: [],
      });
      expect(r.sections[0]).toMatchObject({ lineStart: 4, html: '<p dir="auto">Body remains visible.</p>' });
    },
  );
  it('allows shared references to acyclic YAML values', () => {
    const r = render('---\nitems: &items [a, b]\ntags: *items\naliases: *items\n---\nBody');
    expect(r.frontmatter).toMatchObject({ error: null, tags: ['a', 'b'], data: { items: ['a', 'b'] } });
  });
});

describe('blocks and line mapping (§5.2, §7.3.1)', () => {
  it('splits top-level sections with data lines and wrapper classes', () => {
    const r = render('# A\n\npara\n\n- x\n- y\n\n1. a\n\n> q\n\n---\n\n| a |\n|---|\n| b |\n\n    code');
    expect(r.sections.map((s) => [s.className, s.lineStart, s.lineEnd])).toEqual([
      ['el-h1', 0, 0],
      ['el-p', 2, 2],
      ['el-ul', 4, 5],
      ['el-ol', 7, 7],
      ['el-blockquote', 9, 9],
      ['el-hr', 11, 11],
      ['el-table', 13, 15],
      ['el-pre', 17, 17],
    ]);
    expect(r.headings).toEqual([{ level: 1, text: 'A', id: 'a', line: 0 }]);
  });
  it('line breaks follow strictLineBreaks', () => {
    expect(html('a\nb')).toContain('a<br>');
    expect(html('a\nb', { strictLineBreaks: true })).not.toContain('<br>');
    expect(html('a  \nb', { strictLineBreaks: true })).toContain('<br>');
  });
  it('headings carry plain data-heading, id, dir; HTML headings stay out of the outline', () => {
    const r = render('## **Bold** `code` #tag\n\n<h2>raw</h2>');
    expect(r.sections[0]!.html).toContain('data-heading="Bold code #tag" id="bold-code-tag" dir="auto"');
    expect(r.headings).toHaveLength(1);
  });
  it('lists: bullets, start, tasks with any status char', () => {
    expect(html('- a')).toBe(
      '<ul class="has-list-bullet">\n<li data-line="0" dir="auto"><span class="list-bullet"></span>a</li>\n</ul>',
    );
    expect(html('3. a')).toContain('<ol start="3">');
    const t = html('- [ ] a\n- [x] b\n- [>] c\n1. [ ] d');
    expect(t).toContain(
      '<li class="task-list-item" data-task="" data-line="0" dir="auto"><input type="checkbox" class="task-list-item-checkbox" data-line="0">a</li>',
    );
    expect(t).toContain('class="task-list-item is-checked" data-task="&gt;" data-line="2"');
    expect(t).toContain('<ol class="contains-task-list">');
    expect(t).not.toContain('list-bullet');
    expect(render('- [ ] a').features.tasks).toBe(true);
  });
  it('code fences: language class, mermaid placeholder, nested fences', () => {
    expect(html('```TS\nx\n```')).toBe('<pre class="language-ts"><code class="language-ts">x</code></pre>');
    const r = render('```mermaid\ngraph LR\n```');
    expect(r.sections[0]).toMatchObject({ kind: 'mermaid', className: 'el-pre' });
    expect(r.sections[0]!.html).toBe(
      '<div class="block-language-mermaid"><pre class="mermaid-source"><code>graph LR</code></pre></div>',
    );
    expect(r.features).toMatchObject({ mermaid: true, code: false });
    expect(html('````md\n```js\nx\n```\n````')).toContain('```js\nx\n```</code>');
  });
});

describe('inline OFM (§5.2.3, §5.2.15, §5.2.16, §5.2.22)', () => {
  it('strikethrough renders as <del>', () => {
    expect(html('~~x~~')).toBe('<p dir="auto"><del>x</del></p>');
  });
  it('highlights, colored highlights, escapes', () => {
    expect(html('==a== ==🟢b==')).toBe('<p dir="auto"><mark>a</mark> <mark class="highlight-green">b</mark></p>');
    expect(html('\\==no\\== \\#no \\$x\\$')).toBe('<p dir="auto">==no== #no $x$</p>');
  });
  it('tags: word start, ≥1 non-digit, not in code or URLs', () => {
    const h = html('#a/b (#c) #1984 x#y `#z` https://e.com/#frag www.e.com/#w #zażółć #12a');
    expect(h).toContain('<a href="#a/b" class="tag" data-tag="a/b">#a/b</a>');
    expect(h).toContain('data-tag="c"');
    expect(h).toContain('data-tag="zażółć"');
    expect(h).toContain('data-tag="12a"');
    expect(h).not.toMatch(/data-tag="(1984|y|z|frag|w)"/);
  });
  it('math: inline rules, prices, blocks', () => {
    const r = render('$a+b$ but $5 and $10, $ x$ and \\$y$\n\n$$\nx^2\n$$');
    expect(r.sections[0]!.html).toBe(
      '<p dir="auto"><span class="math math-inline">a+b</span> but $5 and $10, $ x$ and $y$</p>',
    );
    expect(r.sections[1]).toMatchObject({
      kind: 'math',
      className: 'el-div',
      html: '<div class="math math-block">x^2</div>',
    });
    expect(r.features.math).toBe(true);
    expect(html('`$a$`')).toBe('<p dir="auto"><code>$a$</code></p>');
    expect(html('> [!note] T\n> $$\n> x\n> $$')).toContain('<div class="math math-block">x</div>');
    expect(render('text\n$$\nx\n$$').sections.map((x) => x.kind)).toEqual(['p', 'math']);
    expect(html('$$x$$ inline')).toBe('<p dir="auto"><span class="math math-block">x</span> inline</p>');
  });
});

describe('comments (§5.2.13)', () => {
  it('hides inline, multi-line, block, HTML comments; keeps text after the closing marker', () => {
    expect(html('a %%x%% b\n\nc %%x\ny%% d')).toBe('<p dir="auto">a  b</p>\n<p dir="auto">c  d</p>');
    expect(html('%%\nhidden\n\nstill\n%% after\n\nnext')).toBe('<p dir="auto">after</p>\n<p dir="auto">next</p>');
    expect(html('<!-- c -->\n\nvisible')).toBe('<p dir="auto">visible</p>');
  });
  it('unclosed block comment hides the rest; code and escapes stay literal', () => {
    expect(render('a\n\n%%\nrest\n\nmore').sections).toHaveLength(1);
    expect(html('`%%x%%`\n\n```\n%%\n```')).toBe('<p dir="auto"><code>%%x%%</code></p>\n<pre><code>%%</code></pre>');
    expect(html('\\%%x\\%%')).toBe('<p dir="auto">%%x%%</p>');
  });
});

describe('callouts (§5.2.14)', () => {
  it('renders type, alias icon, fold state, metadata, default title', () => {
    const r = render('> [!FAQ]- Why *so*?\n> body');
    expect(r.sections[0]).toMatchObject({ kind: 'callout', className: 'el-div' });
    expect(r.sections[0]!.html).toBe(
      '<div class="callout is-collapsible is-collapsed" data-callout="faq" data-callout-fold="-"><div class="callout-title" dir="auto"><div class="callout-icon" data-icon="circle-help"></div><div class="callout-title-inner">Why <em>so</em>?</div><div class="callout-fold" data-icon="chevron-down"></div></div><div class="callout-content">\n<p dir="auto">body</p>\n</div></div>',
    );
    expect(html('> [!tldr]')).toContain('<div class="callout-title-inner">Tldr</div></div></div>');
    expect(html('> [!x|wide]+ T')).toContain('data-callout="x" data-callout-fold="+" data-callout-metadata="wide"');
    expect(html('> [!weird] T')).toContain('data-icon="pencil"');
  });
  it('nests callouts and keeps block content', () => {
    const h = html('> [!note] Outer\n> > [!warning] Inner\n> > - item\n> ```js\n> x\n> ```');
    expect(h.match(/class="callout"/g)).toHaveLength(2);
    expect(h).toContain('<li data-line="2" dir="auto">');
    expect(h).toContain('<pre class="language-js">');
    expect(html('> plain quote')).toContain('<blockquote>');
  });
});

describe('links, wikilinks, embeds, images (§5.2.10, §5.2.11)', () => {
  it('classifies links', () => {
    const h = html(
      '[e](https://x.y) <https://a.b> www.example.net example.com [a](#Some%20Head) [o](other.md) [u](obsidian://open) [[N#H|al]] [[N#H]] [[#H#Sub]] [[#^id]]',
    );
    expect(h).toContain('<a href="https://x.y" class="external-link" rel="noopener nofollow" target="_blank">e</a>');
    expect(h).toContain('<a href="http://www.example.net" class="external-link"');
    expect(h).not.toContain('href="http://example.com"');
    expect(h).toContain('<a href="#Some%20Head" class="internal-link" data-href="#Some Head">a</a>');
    expect(h).toContain('<span class="internal-link is-unresolved is-disabled" data-href="other.md">o</span>');
    expect(h).toContain('<span class="external-link is-disabled" data-href="obsidian://open">u</span>');
    expect(h).toContain('<span class="internal-link is-unresolved is-disabled" data-href="N#H">al</span>');
    expect(h).toContain('data-href="N#H">N &gt; H</span>');
    expect(h).toContain('<a href="#H#Sub" class="internal-link" data-href="#H#Sub">H &gt; Sub</a>');
    expect(h).toContain('data-href="#^id">^id</a>');
    expect(html('[x](javascript:alert(1))')).not.toContain('href');
  });
  it('images with sizes, local asset URLs and remote blocking', () => {
    expect(html('![a|100x20](img%20x.png)')).toBe(
      '<p dir="auto"><img src="itzli-asset://local/%2Fdoc%2Fimg%20x.png" alt="a" width="100" height="20" data-src="img x.png" loading="lazy"></p>',
    );
    expect(html('![50](/abs/i.png)')).toContain('src="itzli-asset://local/%2Fabs%2Fi.png" alt="" width="50"');
    expect(html('![r|30](https://x.y/i.png)', { loadRemoteImages: false })).toBe(
      '<p dir="auto"><img alt="r" width="30" class="is-remote-blocked" data-src="https://x.y/i.png" loading="lazy"></p>',
    );
    expect(html('<img src="https://x.y/i.png">', { loadRemoteImages: false })).toBe(
      '<img data-src="https://x.y/i.png" class="is-remote-blocked" loading="lazy">',
    );
    expect(html('![r](https://x.y/i.png)')).toContain('<img src="https://x.y/i.png" alt="r"');
  });
  it('filters responsive image candidates on img and picture source without discarding local alternatives', () => {
    const doc = [
      '<picture><source srcset="https://example.test/large.webp 2x, local.webp 1x"><img src="https://example.test/fallback.png" alt="mixed"></picture>',
      '<img srcset="local.png, //example.test/large.png 2x" alt="local">',
      '<img srcset="https://example.test/only.png 2x" alt="remote">',
      '<picture><source srcset="//example.test/only.webp"><img alt="remote picture"></picture>',
    ].join('\n\n');
    const rendered = html(doc, { loadRemoteImages: false });
    expect(rendered).toContain(
      '<source srcset="itzli-asset://local/%2Fdoc%2Flocal.webp 1x"><img alt="mixed" loading="lazy">',
    );
    expect(rendered).toContain('<img srcset="itzli-asset://local/%2Fdoc%2Flocal.png" alt="local"');
    expect(rendered).toContain('data-src="https://example.test/only.png" class="is-remote-blocked"');
    expect(rendered).toContain('data-src="//example.test/only.webp" class="is-remote-blocked"');
    expect(rendered).not.toContain('example.test/large');
    expect(html(doc)).toContain(
      'srcset="https://example.test/large.webp 2x, itzli-asset://local/%2Fdoc%2Flocal.webp 1x"',
    );
  });
  it('keeps commas inside srcset URLs', () => {
    const rendered = html('<img srcset="data:image/png;base64,AAAA 1x, large,variant.png 2x">');
    expect(rendered).toContain(
      'srcset="data:image/png;base64,AAAA 1x, itzli-asset://local/%2Fdoc%2Flarge%2Cvariant.png 2x"',
    );
  });
  it('embeds: image/audio/video/unsupported, \\| in tables', () => {
    const h = html('![[a.png|300]] ![[s.mp3]] ![[v.webm]] ![[Note#H]] ![[x.pdf]]');
    expect(h).toContain(
      '<span class="internal-embed media-embed image-embed" data-embed-src="a.png"><img src="itzli-asset://local/%2Fdoc%2Fa.png" alt="a.png" width="300" data-src="a.png" loading="lazy"></span>',
    );
    expect(h).toContain(
      '<span class="internal-embed media-embed audio-embed" data-embed-src="s.mp3"><audio controls="" src=',
    );
    expect(h).toContain('video-embed');
    expect(h).toContain('<span class="internal-embed file-embed mod-unsupported" data-embed-src="Note#H"></span>');
    expect(h).toContain('data-embed-src="x.pdf"');
    const t = html('| a | b |\n|---|---|\n| [[N\\|al]] | ![[i.png\\|40]] |');
    expect(t).toContain('data-href="N">al</span>');
    expect(t).toContain('width="40"');
  });
});

describe('footnotes and block ids (§5.2.12, §5.2.19)', () => {
  it('numbers by first reference, named, inline, multi-line, repeated refs', () => {
    const r = render('b[^b] a[^a] i^[inl] again[^b]\n\n[^a]: A\n[^b]: B\n  more');
    expect(r.sections[0]!.html).toContain(
      '<sup class="footnote-ref" id="fnref-1" data-footnote-id="1"><a href="#fn-1" class="footnote-link">[1]</a></sup>',
    );
    expect(r.sections[0]!.html).toContain('id="fnref-1-2"');
    expect(r.footnotes).toEqual({
      '1': '<p dir="auto">B<br>\nmore</p>',
      '2': '<p dir="auto">A</p>',
      '3': '<p dir="auto">inl</p>',
    });
    expect(r.footnotesHtml).toContain('<section class="footnotes"><hr class="footnotes-sep">');
    expect(r.footnotesHtml).toContain('<li id="fn-1" class="footnote-item" data-line="3">');
    expect(r.footnotesHtml).toContain('<a href="#fnref-1-2" class="footnote-backref footnote-link">↩︎</a>');
    expect(r.sections).toHaveLength(1);
    expect(render('x').footnotesHtml).toBeNull();
  });
  it('maps footnote labels matching Object prototype names to definition lines', () => {
    const r = render('a[^toString] b[^__proto__]\n\n[^toString]: A\n[^__proto__]: B');
    expect(r.footnotesHtml).toContain('id="fn-1" class="footnote-item" data-line="2"');
    expect(r.footnotesHtml).toContain('id="fn-2" class="footnote-item" data-line="3"');
  });
  it('takes popover text from the footer while counting the body once and keeping backlinks in the footer', () => {
    const r = render('Here[^a] and again[^a].\n\n[^a]: A **formatted** word.');
    expect(r.footnotesHtml?.match(/class="footnote-backref footnote-link"/g)).toHaveLength(2);
    expect(r.footnotes).toEqual({ '1': '<p dir="auto">A <strong>formatted</strong> word.</p>' });
    expect(r.stats).toEqual(countWords('Here[1] and again[1].\nA formatted word.'));
  });
  it('isolates raw HTML in footnote popovers and preserves neighboring definitions', () => {
    const r = render('a[^a] b[^b]\n\n[^a]: <div onclick="doSomething()">raw\n\n[^b]: **next**');
    expect(r.footnotes).toEqual({ '1': '<div>raw\n</div>', '2': '<p dir="auto"><strong>next</strong></p>' });
    expect(r.footnotesHtml).not.toContain('onclick');
  });
  it('block ids at paragraph end, in list items and on their own line', () => {
    const r = render('para ^p1\n\n- item ^li1\n\n> quote\n\n^q1');
    expect(r.sections.map((s) => s.blockId)).toEqual(['p1', undefined, 'q1']);
    expect(r.sections[0]!.html).toBe('<p dir="auto">para</p>');
    expect(r.sections[1]!.html).toContain('data-block-id="li1"');
    expect(r.sections[1]!.html).not.toContain('^li1');
  });
});

describe('HTML and sanitization (§4.3, §5.2.18)', () => {
  it('removes dangerous markup, keeps allowed tags, no markdown inside HTML blocks', () => {
    const h = html(
      '<script>alert(1)</script>\n\n<div onclick="x()" class="c">**no**\n\nstill</div>\n\n<u>u</u> <kbd>k</kbd> <a href="javascript:x">j</a> <style>p{}</style>',
    );
    expect(h).not.toMatch(/script|onclick|javascript|<style/);
    expect(h).toContain('<div class="c">**no**\n\nstill</div>');
    expect(h).toContain('<u>u</u> <kbd>k</kbd>');
  });
  it('iframes: https only, sandboxed, removed when disabled', () => {
    expect(html('<iframe src="https://y.t/e" srcdoc="x"></iframe>')).toBe(
      '<iframe src="https://y.t/e" sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"></iframe>',
    );
    expect(html('x <iframe src="http://y.t"></iframe>')).not.toContain('iframe');
    expect(html('x <iframe src="https://y.t"></iframe>', { allowIframes: false })).not.toContain('iframe');
  });
  it('keeps heading ids that collide with document properties; rewrites raw HTML media paths', () => {
    expect(html('# Links')).toContain('id="links"');
    expect(html('<img src="a b.png">')).toContain('src="itzli-asset://local/%2Fdoc%2Fa%20b.png"');
  });
  it('stays isolated when raw HTML closes foreign tags', () => {
    const r = render('a </div></p> b\n\nnext');
    expect(r.sections).toHaveLength(2);
    expect(r.sections[1]!.html).toBe('<p dir="auto">next</p>');
  });
});

describe('corpus and performance', () => {
  for (const f of Object.keys(corpus).filter((n) => n.endsWith('.md'))) {
    it(`fixture ${f}`, () => {
      const r = render(corpus[f] ?? '');
      const actual =
        r.sections.map((s) => `<!-- ${s.className} ${s.lineStart}-${s.lineEnd} -->\n${s.html}`).join('\n') +
        (r.footnotesHtml ? `\n${r.footnotesHtml}` : '');
      expect(actual.trim()).toBe((corpus[f.replace(/\.md$/, '.html')] ?? '').trim());
    });
  }
  it('showcase renders every element with stats', () => {
    const r = render(showcase);
    expect(r.frontmatter?.cssclasses).toEqual(['showcase-doc']);
    expect(r.features).toEqual({ math: true, mermaid: true, code: true, tasks: true, embeds: true });
    expect(r.headings.length).toBeGreaterThan(15);
    expect(r.stats.words).toBeGreaterThan(300);
    const all = r.sections.map((s) => s.html).join('');
    expect(all).not.toContain('must not render');
    expect(all).not.toContain('alert(');
  });
  it('renders ~1 MB quickly', () => {
    const chunk = showcase.split('\n---\n').slice(1).join('\n');
    const big = chunk.repeat(Math.ceil(1_000_000 / chunk.length));
    const t0 = performance.now();
    const r = render(big);
    const ms = performance.now() - t0;
    expect(r.sections.length).toBeGreaterThan(1000);
    // SPEC §6 budget is 1.5 s in Chromium; jsdom's DOM is several times slower, hence the looser bound here.
    expect(ms).toBeLessThan(6000);
  });
});
