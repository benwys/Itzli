import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js';
import 'mathjax-full/js/input/tex/bbox/BboxConfiguration.js';
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js';
import 'mathjax-full/js/input/tex/braket/BraketConfiguration.js';
import 'mathjax-full/js/input/tex/cancel/CancelConfiguration.js';
import 'mathjax-full/js/input/tex/color/ColorConfiguration.js';
import 'mathjax-full/js/input/tex/mathtools/MathtoolsConfiguration.js';
import 'mathjax-full/js/input/tex/mhchem/MhchemConfiguration.js';
import 'mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js';
import 'mathjax-full/js/input/tex/unicode/UnicodeConfiguration.js';
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { SVG } from 'mathjax-full/js/output/svg.js';

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const tex = new TeX({
  // Bundle these extensions in the MathJax chunk so formulas work offline.
  packages: [
    'base',
    'ams',
    'newcommand',
    'bbox',
    'boldsymbol',
    'braket',
    'cancel',
    'color',
    'mathtools',
    'mhchem',
    'unicode',
  ],
  formatError: (_jax: unknown, error: Error) => {
    throw error;
  },
});
const mathDocument = mathjax.document('', { InputJax: tex, OutputJax: new SVG({ fontCache: 'none' }) });

export function mathSvg(source: string, display: boolean): string {
  const output = mathDocument.convert(source, { display });
  const svg = adaptor.tags(output, 'svg')[0];
  if (!svg) throw new Error('Empty MathJax output');
  return adaptor.outerHTML(svg);
}
