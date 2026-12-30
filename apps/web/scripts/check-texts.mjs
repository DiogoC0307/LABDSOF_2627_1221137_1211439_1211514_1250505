import { parseTemplate } from '@angular/compiler';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

/**
 * Finds texts written directly in a page, which would stay in one language (SCRUM-199, ADR 0025): `npm run check:texts`.
 *
 * It reads the templates with the compiler of Angular, so code, classes and comments are never taken for text. A text
 * belongs in the `texts.ts` of its feature.
 */

// The same in both languages
const NAMES = new Set(['Escala', 'IPMA', 'www.ipma.pt', 'h', 'min', 'TAS']);
// Attributes and inputs that a person reads or hears
const SPOKEN = /^(aria-(label|description|roledescription|valuetext|placeholder)|alt|label|placeholder|title)$/;
const COMPARISONS = new Set(['===', '!==', '==', '!=']);

const source = join(import.meta.dirname, '..', 'src');
const found = readdirSync(source, { recursive: true })
  .filter((file) => /\.(html|ts)$/.test(file) && !file.endsWith('.spec.ts') && file !== 'index.html')
  .map((file) => join(source, file))
  .flatMap((path) => templatesOf(path).flatMap((template) => textsOf(path, template)));

if (found.length > 0) {
  console.error(`Texts written directly in a page. Put them in the texts.ts of the feature, in both languages:\n`);
  console.error(found.join('\n'));
  process.exitCode = 1;
}

/** The template in an .html file, or those of the components of a .ts file. */
function templatesOf(path) {
  const code = readFileSync(path, 'utf8');
  if (path.endsWith('.html')) {
    return [{ code, line: 1 }];
  }
  const file = ts.createSourceFile(path, code, ts.ScriptTarget.Latest);
  const templates = [];
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText(file) === 'template' && ts.isStringLiteralLike(node.initializer)) {
      const { line } = file.getLineAndCharacterOfPosition(node.initializer.getStart(file));
      templates.push({ code: node.initializer.text, line: line + 1 });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return templates;
}

function textsOf(path, { code, line }) {
  const texts = [];
  const add = (text, span) => {
    const words = text.replace(/\s+/g, ' ').trim();
    if (/\p{L}/u.test(words) && !words.split(/[\s()]+/).every((word) => !/\p{L}/u.test(word) || NAMES.has(word))) {
      texts.push(`${relative(process.cwd(), path)}:${line + span.start.line}  ${words}`);
    }
  };
  const { nodes, errors } = parseTemplate(code, path);
  if (errors?.length) {
    throw new Error(`${path}: ${errors[0]}`);
  }
  walk(nodes, add);
  return texts;
}

// Every node of the template, whatever its kind (elements, @if, @for, ng-template)
function walk(node, add) {
  if (Array.isArray(node)) {
    node.forEach((each) => walk(each, add));
    return;
  }
  const kind = node?.constructor?.name?.replace(/\$\d+$/, '');
  if (kind === 'Text') {
    add(node.value, node.sourceSpan);
  } else if (kind === 'BoundText') {
    literals(node.value.ast, (text) => add(text, node.sourceSpan));
  } else if (node?.sourceSpan && node.name !== 'mat-icon') {
    // The text of a mat-icon is the name of its drawing
    attributes(node, add);
    ['children', 'branches', 'groups', 'cases', 'empty', 'placeholder', 'loading', 'error'].forEach((part) => {
      if (node[part]) {
        walk(node[part], add);
      }
    });
  }
}

function attributes(node, add) {
  for (const { name, value, sourceSpan } of [...(node.attributes ?? []), ...(node.inputs ?? [])]) {
    if (!SPOKEN.test(name)) {
      continue;
    }
    if (typeof value === 'string') {
      add(value, sourceSpan);
    } else {
      literals(value.ast ?? value, (text) => add(text, sourceSpan));
    }
  }
}

// The strings an expression can show: not those it compares with, or gives to a function
function literals(ast, add) {
  if (ast === null || typeof ast !== 'object') {
    return;
  }
  if (Array.isArray(ast)) {
    ast.forEach((each) => (typeof each === 'string' ? add(each) : literals(each, add)));
  } else if (typeof ast.value === 'string' && !('receiver' in ast)) {
    add(ast.value);
  } else if (typeof ast.text === 'string') {
    add(ast.text);
  } else if (!COMPARISONS.has(ast.operation)) {
    const parts = ['strings', 'expressions', 'elements', 'left', 'right', 'trueExp', 'falseExp', 'exp', 'expression'];
    parts.forEach((part) => literals(ast[part], add));
  }
}
