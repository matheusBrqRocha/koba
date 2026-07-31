import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.html']);
const COMPONENT_CATEGORIES = new Map([
  ['Content', 'Content'],
  ['Action', 'Action'],
  ['Container', 'Container'],
  ['Navigation', 'Navigation'],
  ['Inputs', 'Inputs'],
  ['Status', 'Status'],
  ['Feedback', 'Feedback']
]);
const COMPOSITION_CATEGORIES = new Map([
  ['Form', 'Formulário'],
  ['Flow', 'Fluxos'],
  ['Details', 'Detalhes'],
  ['Loading', 'Loading'],
  ['Carousel', 'Carousel'],
  ['EmptyState', 'Empty State']
]);

const toPortablePath = (path) => path.split(sep).join('/');

const listSourceFiles = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolutePath = join(directory, entry.name);
    if (entry.isDirectory()) {
      return listSourceFiles(absolutePath);
    }
    return SOURCE_EXTENSIONS.has(extname(entry.name)) ? [absolutePath] : [];
  });

const deriveCategory = (relativePath) => {
  const componentMatch = relativePath.match(/ComponentsTabWrapper\/components\/([^/]+)Section\//);
  if (componentMatch) {
    return COMPONENT_CATEGORIES.get(componentMatch[1]) ?? componentMatch[1];
  }

  const compositionMatch = relativePath.match(/CompositionsTabWrapper\/components\/([^/]+)Section\//);
  if (compositionMatch) {
    return COMPOSITION_CATEGORIES.get(compositionMatch[1]) ?? compositionMatch[1];
  }

  return 'Sem categoria';
};

export const buildSampleInventory = (sampleRoot) => {
  const sourceRoot = join(sampleRoot, 'src');
  if (!existsSync(sourceRoot)) {
    throw new Error(`Diretório do Sample Web não encontrado: ${sourceRoot}`);
  }

  const files = listSourceFiles(sourceRoot).sort();
  const digest = createHash('sha256');
  const entriesByTag = new Map();

  files.forEach((absolutePath) => {
    const source = readFileSync(absolutePath, 'utf-8');
    const relativePath = toPortablePath(relative(sampleRoot, absolutePath));
    const category = deriveCategory(relativePath);
    digest.update(relativePath);
    digest.update('\0');
    digest.update(source);
    digest.update('\0');

    const tags = new Set(Array.from(source.matchAll(/<(tgr-[a-z0-9-]+)(?=[\s/>])/g), (match) => match[1]));
    tags.forEach((tag) => {
      const entry = entriesByTag.get(tag) ?? {
        tag,
        categories: new Set(),
        sourceFiles: new Set()
      };
      entry.categories.add(category);
      entry.sourceFiles.add(relativePath);
      entriesByTag.set(tag, entry);
    });
  });

  const entries = Array.from(entriesByTag.values())
    .sort((left, right) => left.tag.localeCompare(right.tag))
    .map((entry) => {
      const categories = Array.from(entry.categories);
      const meaningfulCategories =
        categories.length > 1 ? categories.filter((category) => category !== 'Sem categoria') : categories;
      return {
        tag: entry.tag,
        categories: meaningfulCategories.sort((left, right) => left.localeCompare(right, 'pt-BR')),
        sourceFiles: Array.from(entry.sourceFiles).sort()
      };
    });

  return {
    schemaVersion: 1,
    source: 'golsmiles-web-tangerina-ds-sample',
    sourceDigest: digest.digest('hex'),
    entries
  };
};

export const writeSampleInventory = ({ sampleRoot, outputPath }) => {
  const snapshot = buildSampleInventory(sampleRoot);
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  return snapshot;
};

const readArgument = (name) => {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
};

const isExecutedDirectly =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isExecutedDirectly) {
  const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const sampleRoot = resolve(readArgument('--sample-root') ?? join(repositoryRoot, '..', 'golsmiles-web-tangerina-ds-sample'));
  const outputPath = resolve(
    readArgument('--output') ??
      join(repositoryRoot, 'packages/root-config/src/inventory/sample-web-inventory.generated.json')
  );

  try {
    const snapshot = writeSampleInventory({ sampleRoot, outputPath });
    console.log(`Inventário gerado: ${snapshot.entries.length} tags em ${outputPath}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
