---
title: Itzli showcase
tags:
  - demo
  - nested/tag
aliases: [Showcase, Pokaz]
cssclasses:
  - showcase-doc
rating: 4.5
published: true
created: 2026-12-01
updated: 2026-12-01T18:30:00
source: https://help.obsidian.md
empty:
---

Paragraph with a single line break here
and the next line continues (Obsidian shows a line break by default).
Two trailing spaces  
also break the line.

# Heading 1
## Heading 2
### Heading 3
#### Heading 4
##### Heading 5
###### Heading 6

Setext heading
--------------

## Inline formatting

**Bold**, __bold__, *italic*, _italic_, ***bold italic***, ~~strikethrough~~, ==highlight==, ==🔴red highlight==, ==🟢green highlight==, `inline code`, ``code with ` backtick``, <u>underline</u>, <kbd>Ctrl</kbd>+<kbd>E</kbd>, H<sub>2</sub>O, x<sup>2</sup>.

Escaped: \*not italic\*, \#not-a-tag, \==not highlight\==, 1\. not a list, \$not math\$, \%\%not a comment\%\%.

Tags: #demo #nested/tag #tag_with-dashes #zażółć but #1984 is not a tag. Mid#word is not a tag.

Comment: visible %%hidden inline comment%% visible again.

%%
Block comment — must not render.

Even across blank lines.
%%

Text after block comment.

## Lists

- Item one
- Item two
    - Nested item
        - Deeper item
- Item three
* Star bullet
+ Plus bullet

3. Third
4. Fourth
    1. Nested ordered
5. Fifth

1) Parenthesis style

- [ ] Open task
- [x] Done task
- [-] Cancelled (custom status)
- [?] Question (custom status)
- [ ] Parent task
    - [ ] Child task
1. [ ] Numbered task

## Blockquotes

> A blockquote
> spanning lines.
> > Nested quote.

## Callouts

> [!note]
> Default title from the type.

> [!tip] Custom **title**
> Callout with *markdown* and a list:
> - one
> - two

> [!faq]- Collapsed by default
> Hidden until expanded.

> [!warning]+ Expanded foldable
> Visible, but foldable.

> [!abstract] Summary
> abstract/summary/tldr

> [!info] Info
> [!todo] is next.

> [!todo] Todo
> Things.

> [!success] Success
> Done.

> [!question] Question
> Why?

> [!failure] Failure
> Failed.

> [!danger] Danger
> Careful.

> [!bug] Bug
> Squashed.

> [!example] Example
> Sample.

> [!quote] Quote
> Words.

> [!custom-type] Unknown type renders like a note

> [!info|wide] Title only callout with metadata

> [!note] Outer
> > [!warning] Inner nested callout
> > Nested content with `code`.

## Code

```ts
export function greet(name: string): string {
  // a comment
  return `Hello, ${name}!`;
}
```

```python
def fib(n: int) -> int:
    return n if n < 2 else fib(n - 1) + fib(n - 2)
```

~~~bash
echo "tilde fence" | grep tilde
~~~

````md
```js
nested fence
```
````

    indented code block

```unknownlang
plain text for an unknown language
```

## Table

| Left | Center | Right |
| :--- | :----: | ----: |
| a | **b** | 1 |
| [[Note\|alias]] | `c \| d` | 2.50 |
| ![[sample.png\|40]] | ==mark== | 3 |

## Links

External: [Obsidian help](https://help.obsidian.md), autolink <https://example.com>, bare https://example.org and www.example.net, email <mailto:someone@example.com>.

Anchors: [to Lists](#Lists), [encoded](#Inline%20formatting), [slug style](#inline-formatting), [[#Code]], [[#Code|code section]], [[#^quote-block]].

Disabled: [[Other note]], [[Other note|with alias]], [[Other note#Section]], [local file](other.md), [pdf](./doc.pdf), [obsidian uri](obsidian://open?vault=x).

## Images and embeds

![Sample image](assets/sample.png)

![Resized|80](assets/sample.png) ![Both|80x30](assets/sample.png) ![120](assets/sample.png)

![[sample.png|100]] ![[assets/sub dir.png]] ![[missing.png]]

![[Some note]] ![[document.pdf]] ![[clip.mp4]] ![[song.mp3]]

## Footnotes

A footnote reference[^1], a named one[^named], and an inline one^[Inline footnote **content**.].

[^1]: First footnote.
[^named]: Named footnote
  with a second line.

## Math

Inline $E = mc^2$ and $\sum_{i=1}^{n} i = \frac{n(n+1)}{2}$, but $5 and $10 are prices.

$$
\begin{aligned}
\nabla \cdot \mathbf{E} &= \frac{\rho}{\varepsilon_0} \\
\nabla \times \mathbf{B} &= \mu_0 \mathbf{J}
\end{aligned}
$$

## Mermaid

```mermaid
graph LR
  A[Open file] --> B{Markdown?}
  B -- yes --> C[Render]
  B -- no --> D[Show source]
```

## HTML

<details>
<summary>Click to expand</summary>

Hidden **markdown** is not rendered inside HTML blocks.
</details>

<div class="custom">A div with a class</div>

<script>alert('must be removed')</script>

## Block IDs

A paragraph with a block id. ^para-id

> A quote that can be linked.

^quote-block

---
***
___

Final paragraph.
