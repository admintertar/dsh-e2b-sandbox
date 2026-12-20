import type { CodeIssue } from './types.js'

export class CodeFault extends Error {
  constructor(readonly issue: CodeIssue) { super(issue.message + ' ' + issue.hint) }
}

export function codeIssue(error: unknown): CodeIssue {
  if (error instanceof CodeFault) return error.issue
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 4000)
  if (/401|403|unauthori[sz]ed|forbidden|permission denied/iu.test(message)) {
    return { kind: 'permission', message, hint: 'Check the current Host credential and sandbox permissions, then retry.' }
  }
  if (/kernel.*(not found|unsupported|unavailable)|unsupported.*language|language.*(not found|not supported)|No such kernel/iu.test(message)) {
    return { kind: 'language', message, hint: 'Choose a verified language or select a template with the required language kernel. Shell commands remain available.' }
  }
  if (/404|502|503|ECONNREFUSED|jupyter|code interpreter.*(missing|unavailable)|not a code interpreter/iu.test(message)) {
    return { kind: 'environment', message, hint: 'Select a code-interpreter-compatible template such as code-interpreter-v1, or use e2b_run_command.' }
  }
  return { kind: 'connection', message, hint: 'Check the selected sandbox and connection, refresh contexts, then retry. Existing contexts are retained.' }
}

export function fault(kind: CodeIssue['kind'], message: string, hint: string): never {
  throw new CodeFault({ kind, message, hint })
}
