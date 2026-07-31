export const DS_SOURCE_SCHEMA_VERSION = 1;

export const DS_PACKAGE_NAMES = Object.freeze([
  '@gol-smiles/tangerina-web-core',
  '@gol-smiles/tangerina-react',
  '@gol-smiles/tangerina-angular',
  '@gol-smiles/tangerina-fonts',
  '@gol-smiles/tangerina-token'
]);

export const DS_PACKAGE_KEYS = DS_PACKAGE_NAMES;

export const DS_LOCAL_PACKAGE_PATHS = Object.freeze({
  '@gol-smiles/tangerina-web-core': 'packages/components',
  '@gol-smiles/tangerina-react': 'packages/components-react',
  '@gol-smiles/tangerina-angular': 'packages/components-angular/dist',
  '@gol-smiles/tangerina-fonts': 'packages/fonts',
  '@gol-smiles/tangerina-token': 'packages/tokens'
});
