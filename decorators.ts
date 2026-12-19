import ts from 'typescript'

/** Lower the standard Remote decorator before Rolldown or Vitest hands it to Node. */
export const remoteDecorators = {
  name: 'e2b-remote-decorators',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    const fileName = id.split('?', 1)[0]
    if (!fileName.endsWith('panel-remote.ts') && !fileName.endsWith('files-remote.ts') && !fileName.endsWith('pty-remote.ts')) return
    const result = ts.transpileModule(code, {
      fileName,
      compilerOptions: {
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.ESNext,
        sourceMap: true,
      },
    })
    return {
      code: result.outputText.replace(/\n?\/\/# sourceMappingURL=.*$/u, '\n'),
      map: result.sourceMapText,
    }
  },
}
