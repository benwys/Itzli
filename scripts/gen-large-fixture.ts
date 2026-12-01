import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('../tests/fixtures/generated/large.md', import.meta.url));
const targetBytes = 1024 * 1024;
const paragraph =
  'These field notes sample a longer document with distinct sections, cross-references, quoted material, ' +
  'and everyday Markdown. They are intended for measuring how quickly the reader lays out the page and ' +
  'restores the visible section after an edit.\n\n';

const chunks = ['# Large Markdown fixture\n\n'];
let remaining = targetBytes - Buffer.byteLength(chunks[0]);

for (let section = 1; ; section++) {
  const block = `## Observation ${section}

${paragraph}### Reading notes

${paragraph}> Each section can be navigated from the document outline.
> Review the following list before leaving this section.

- [x] Record a concise title
- [ ] Check the document in reading view
- [ ] Verify the scroll position

| Step | Result |
| ---- | ------ |
| load | ready |
| edit | pending |

~~~text
observation ${section}
~~~

`;
  const size = Buffer.byteLength(block);
  if (size > remaining) break;
  chunks.push(block);
  remaining -= size;
}

const ending = 'Closing notes for this document. ';
if (remaining > 0) chunks.push(ending.repeat(Math.ceil(remaining / ending.length)).slice(0, remaining - 1), '\n');

mkdirSync(dirname(path), { recursive: true });
writeFileSync(path, chunks.join(''), 'utf8');
console.log(`Wrote ${relative(process.cwd(), path)} (${targetBytes} bytes)`);
