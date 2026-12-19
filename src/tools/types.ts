import type { defineTool } from '@deepseek-ai/dsh-tools'

export type ToolRegistrar = (tool: ReturnType<typeof defineTool>) => void
