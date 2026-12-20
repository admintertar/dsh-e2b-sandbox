export const MAX_COMMAND_RESULT_CHARS = 100_000
const MIXED_COMMAND_STDERR_CHARS = 25_000

/** Preserves either stream's capacity while reserving room for a mixed-output stderr tail. */
export class CommandResultBuffer {
  private stdoutText = ''
  private stderrText = ''
  private wasTruncated = false

  appendStdout(text: string): void {
    if (this.stderrText.length > MIXED_COMMAND_STDERR_CHARS) {
      this.stderrText = this.stderrText.slice(-MIXED_COMMAND_STDERR_CHARS)
      this.wasTruncated = true
    }
    const remaining = MAX_COMMAND_RESULT_CHARS - this.stderrText.length - this.stdoutText.length
    if (remaining <= 0) {
      if (text) this.wasTruncated = true
      return
    }
    this.stdoutText += text.slice(0, remaining)
    if (text.length > remaining) this.wasTruncated = true
  }

  appendStderr(text: string): void {
    const stderrLimit = this.stdoutText ? MIXED_COMMAND_STDERR_CHARS : MAX_COMMAND_RESULT_CHARS
    const suffix = text.slice(-stderrLimit)
    const combined = (this.stderrText + suffix).slice(-stderrLimit)
    if (text.length > stderrLimit || combined.length < this.stderrText.length + text.length) this.wasTruncated = true
    this.stderrText = combined
    const stdoutLimit = MAX_COMMAND_RESULT_CHARS - this.stderrText.length
    if (this.stdoutText.length > stdoutLimit) {
      this.stdoutText = this.stdoutText.slice(0, stdoutLimit)
      this.wasTruncated = true
    }
  }

  truncateSdkOutput(handle: {
    _stdout?: string
    _stderr?: string
    result?: { stdout: string; stderr: string }
  }): void {
    if (typeof handle._stdout !== 'string' || typeof handle._stderr !== 'string') {
      throw new Error('Unsupported E2B 2.51 command output handle')
    }
    const stderrLimit = handle._stdout ? MIXED_COMMAND_STDERR_CHARS : MAX_COMMAND_RESULT_CHARS
    const stderr = handle._stderr.slice(-stderrLimit)
    const stdoutLimit = MAX_COMMAND_RESULT_CHARS - stderr.length
    if (handle._stdout.length > stdoutLimit) {
      handle._stdout = handle._stdout.slice(0, stdoutLimit)
      this.wasTruncated = true
    }
    if (handle._stderr.length > stderrLimit) {
      handle._stderr = stderr
      this.wasTruncated = true
    }
    if (handle.result) {
      const resultStderr = handle.result.stderr.slice(-stderrLimit)
      const resultStdoutLimit = MAX_COMMAND_RESULT_CHARS - resultStderr.length
      if (handle.result.stdout.length > resultStdoutLimit) {
        handle.result.stdout = handle.result.stdout.slice(0, resultStdoutLimit)
        this.wasTruncated = true
      }
      if (handle.result.stderr.length > stderrLimit) {
        handle.result.stderr = resultStderr
        this.wasTruncated = true
      }
    }
  }

  result(exitCode: number) {
    return { exitCode, stdout: this.stdoutText, stderr: this.stderrText, truncated: this.wasTruncated }
  }
}
