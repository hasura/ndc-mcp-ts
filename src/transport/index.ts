import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { McpServerConfig } from '../config.js';
import { createStdioClient } from './stdio.js';
import { createHttpClient } from './http.js';
import { createSseClient } from './sse.js';

/**
 * Create an MCP client based on the server configuration
 */
export async function createMcpClient(
  config: McpServerConfig,
  serverName?: string
): Promise<Client> {
  switch (config.type) {
    case 'stdio':
      return createStdioClient(config);
    case 'http':
      return createHttpClient(config, serverName);
    case 'sse':
      return createSseClient(config, serverName);
    default:
      // TypeScript exhaustiveness check
      const _exhaustive: never = config;
      throw new Error(`Unknown transport type: ${(_exhaustive as any).type}`);
  }
}

export { createStdioClient, createHttpClient, createSseClient };

