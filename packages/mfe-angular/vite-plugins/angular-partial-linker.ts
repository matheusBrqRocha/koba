import { createEs2015LinkerPlugin } from '@angular/compiler-cli/linker/babel';
import { ConsoleLogger, LogLevel, NodeJSFileSystem } from '@angular/compiler-cli';
import { transformAsync } from '@babel/core';
import type { Plugin } from 'vite';

const PARTIAL_DECLARATION_MARKER = 'ɵɵngDeclare';

export const angularPartialLinker = (): Plugin => ({
  name: 'koba-angular-partial-linker',
  enforce: 'pre',
  async transform(code, id) {
    if (!id.includes('fesm') || !code.includes(PARTIAL_DECLARATION_MARKER)) {
      return null;
    }
    const linkerPlugin = createEs2015LinkerPlugin({
      fileSystem: new NodeJSFileSystem(),
      logger: new ConsoleLogger(LogLevel.warn),
      linkerJitMode: false
    });
    const result = await transformAsync(code, {
      filename: id,
      plugins: [linkerPlugin],
      babelrc: false,
      configFile: false,
      compact: false,
      sourceMaps: true
    });
    if (!result?.code) {
      return null;
    }
    return { code: result.code, map: result.map };
  }
});
