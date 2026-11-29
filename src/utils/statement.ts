/**
 * Captures the problem statement of the current page as a standalone HTML document,
 * so that tools receiving the task (e.g. CPH) can save it next to the source file.
 */

interface StatementRule {
  hosts: RegExp;
  selectors: string[];
}

const rules: StatementRule[] = [
  { hosts: /(^|\.)codeforces\.(com|ml|es)$|(^|\.)codeforc\.es$/, selectors: ['.problem-statement'] },
  { hosts: /(^|\.)atcoder\.jp$/, selectors: ['#task-statement .lang-en', '#task-statement'] },
  { hosts: /(^|\.)acmicpc\.net$/, selectors: ['#problem-body'] },
  { hosts: /(^|\.)cses\.fi$/, selectors: ['.content'] },
  { hosts: /(^|\.)luogu\.com(\.cn)?$/, selectors: ['.problem-card', 'article', 'main'] },
  { hosts: /(^|\.)yukicoder\.me$/, selectors: ['#content'] },
];

const genericSelectors = [
  '.problem-statement',
  '#problem-statement',
  '#problem_statement',
  '.problem-body',
  '#problem-body',
  '.problem-content',
  'article',
  'main',
];

function getSelectors(url: URL): string[] {
  const rule = rules.find(r => r.hosts.test(url.hostname));
  return rule !== undefined ? [...rule.selectors, ...genericSelectors] : genericSelectors;
}

function findElement(doc: Document, selectors: string[]): Element | null {
  for (const selector of selectors) {
    const elem = doc.querySelector(selector);
    if (elem !== null && elem.textContent.trim().length > 0) {
      return elem;
    }
  }

  return null;
}

function texNode(doc: Document, tex: string, display: boolean): Text {
  return doc.createTextNode(display ? `$$${tex}$$` : `$${tex}$`);
}

/** Replaces rendered MathJax/KaTeX output in a live DOM clone with its TeX source where possible. */
function restoreMath(root: Element): void {
  const doc = root.ownerDocument;

  root.querySelectorAll('script[type^="math/tex"]').forEach(script => {
    const display = script.getAttribute('type').includes('mode=display');
    script.replaceWith(texNode(doc, script.textContent, display));
  });

  root.querySelectorAll('.katex').forEach(katex => {
    const annotation = katex.querySelector('annotation[encoding="application/x-tex"]');
    if (annotation !== null) {
      const display = katex.parentElement?.classList.contains('katex-display') ?? false;
      katex.replaceWith(texNode(doc, annotation.textContent, display));
    }
  });

  root
    .querySelectorAll('.MathJax_Preview, .MathJax, .MathJax_Display, .MathJax_SVG, .MathJax_CHTML')
    .forEach(elem => elem.parentNode?.removeChild(elem));
}

function cleanup(root: Element, baseUrl: string): void {
  root.querySelectorAll('script, style, noscript, iframe, button').forEach(elem => elem.parentNode?.removeChild(elem));

  for (const [selector, attribute] of [
    ['img', 'src'],
    ['a', 'href'],
  ]) {
    root.querySelectorAll(`${selector}[${attribute}]`).forEach(elem => {
      try {
        elem.setAttribute(attribute, new URL(elem.getAttribute(attribute), baseUrl).href);
      } catch {
        // Leave the attribute as-is
      }
    });
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function fetchRawDocument(url: string): Promise<Document | null> {
  try {
    const response = await fetch(url, { credentials: 'include' });
    if (!response.ok) {
      return null;
    }

    const html = await response.text();
    return new DOMParser().parseFromString(html, 'text/html');
  } catch {
    return null;
  }
}

/**
 * Returns the problem statement of the page at `url` as an HTML document, or null if it cannot be found.
 * The raw page is re-fetched first because it still contains the TeX source of formulas;
 * the live DOM (which may be rendered by JavaScript) is used as a fallback.
 */
export async function extractStatement(url: string, title: string, liveDocument: Document): Promise<string | null> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return null;
  }

  const selectors = getSelectors(parsedUrl);

  let elem: Element | null = null;

  const rawDocument = await fetchRawDocument(url);
  if (rawDocument !== null) {
    const rawElem = findElement(rawDocument, selectors);
    if (rawElem !== null) {
      elem = rawElem.cloneNode(true) as Element;
    }
  }

  if (elem === null) {
    const liveElem = findElement(liveDocument, selectors);
    if (liveElem === null) {
      return null;
    }

    elem = liveElem.cloneNode(true) as Element;
    restoreMath(elem);
  }

  cleanup(elem, url);

  return [
    '<!DOCTYPE html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8">',
    `<title>${escapeHtml(title)}</title>`,
    '</head>',
    '<body>',
    `<h1>${escapeHtml(title)}</h1>`,
    `<p>Source: <a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>`,
    elem.outerHTML,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
