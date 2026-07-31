import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  DS_LOCAL_PACKAGE_PATHS,
  DS_PACKAGE_NAMES,
  DS_SOURCE_SCHEMA_VERSION
} from '../scripts/ds-source/constants.mjs';
import { fingerprintDsSource } from '../scripts/ds-source/identity.mjs';
import { resolveDsRoot } from './ds-root.mjs';

const packageEntries = () =>
  DS_PACKAGE_NAMES.map((packageName) => [
    packageName,
    DS_LOCAL_PACKAGE_PATHS[packageName]
  ]);

const readPackageVersion = (root) => {
  try {
    return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version ?? 'unknown';
  } catch {
    return 'unknown';
  }
};

export const createLocalDsGeneration = (kobaRoot) => {
  const dsRoot = resolveDsRoot(kobaRoot);
  const packages = Object.fromEntries(
    packageEntries().map(([packageName, relativePath]) => {
      const root = resolve(dsRoot, relativePath);
      return [
        packageName,
        {
          name: packageName,
          root,
          version: readPackageVersion(root),
          source: 'local'
        }
      ];
    })
  );

  return {
    schemaVersion: DS_SOURCE_SCHEMA_VERSION,
    kind: 'local',
    id: 'local',
    label: 'Checkout local',
    fingerprint: fingerprintDsSource({
      kind: 'local',
      packages: Object.fromEntries(
        Object.entries(packages).map(([name, packageMetadata]) => [
          name,
          packageMetadata.version
        ])
      )
    }),
    packages,
    catalog: {
      docsJsonPath: join(
        packages['@gol-smiles/tangerina-web-core'].root,
        'dist/docs.json'
      ),
      storiesDir: join(dsRoot, 'packages/components/src/components')
    }
  };
};

const validateGeneration = (candidate, sourcePath) => {
  if (
    !candidate ||
    candidate.schemaVersion !== DS_SOURCE_SCHEMA_VERSION ||
    !candidate.packages ||
    !candidate.catalog
  ) {
    throw new Error(`Descritor de geração inválido em ${sourcePath}`);
  }

  for (const packageName of DS_PACKAGE_NAMES) {
    const packageMetadata = candidate.packages[packageName];
    if (!packageMetadata?.root || !existsSync(packageMetadata.root)) {
      throw new Error(
        `Pacote ${packageName} ausente na geração ${candidate.fingerprint ?? sourcePath}`
      );
    }
  }

  if (!candidate.catalog.docsJsonPath) {
    throw new Error(`Manifesto não informado na geração ${candidate.fingerprint ?? sourcePath}`);
  }

  return candidate;
};

export const resolveDsGeneration = (kobaRoot) => {
  const descriptorPath = process.env.KOBA_DS_GENERATION;
  if (!descriptorPath) {
    return createLocalDsGeneration(kobaRoot);
  }

  const absolutePath = resolve(descriptorPath);
  let candidate;
  try {
    candidate = JSON.parse(readFileSync(absolutePath, 'utf8'));
  } catch (error) {
    throw new Error(
      `Não foi possível ler KOBA_DS_GENERATION em ${absolutePath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return validateGeneration(candidate, absolutePath);
};

export const toViteDsConfig = (generation) => {
  const webCoreRoot = generation.packages['@gol-smiles/tangerina-web-core'].root;
  const aliases = [
    {
      find: /^@gol-smiles\/tangerina-web-core\/components$/,
      replacement: join(webCoreRoot, 'dist/components/index.js')
    },
    {
      find: /^@gol-smiles\/tangerina-web-core\/components\/(.+)$/,
      replacement: `${join(webCoreRoot, 'dist/components')}/$1`
    },
    {
      find: /^@gol-smiles\/tangerina-web-core\/loader$/,
      replacement: join(webCoreRoot, 'loader/index.js')
    },
    {
      find: /^@gol-smiles\/tangerina-web-core\/register$/,
      replacement: join(webCoreRoot, 'register.js')
    },
    {
      find: /^@gol-smiles\/tangerina-web-core\/dist\/(.+)$/,
      replacement: `${join(webCoreRoot, 'dist')}/$1`
    },
    ...DS_PACKAGE_NAMES.map((packageName) => ({
      find: new RegExp(`^${packageName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
      replacement: generation.packages[packageName].root
    }))
  ];
  const allow = [
    ...new Set(
      Object.values(generation.packages).map((packageMetadata) =>
        dirname(join(packageMetadata.root, 'package.json'))
      )
    )
  ];

  return {
    aliases,
    allow,
    fingerprint: generation.fingerprint,
    catalog: {
      ...generation.catalog,
      generation
    }
  };
};
