import { defineConfig } from 'vitest/config'
import { remoteDecorators } from './decorators.ts'

export default defineConfig({ plugins: [remoteDecorators] })
