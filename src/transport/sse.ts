import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { SseConfig } from '../config.js';

/**
 * Create an MCP client using SSE transport
 * 
 * Note: SSE transport is deprecated in favor of streamable HTTP transport.
 * This function throws an error to guide users to use the HTTP transport instead.
 */
export async function createSseClient(_config: SseConfig): Promise<Client> {
  throw new Error(
    "SSE transport is deprecated. Please use 'http' transport type instead for streamable HTTP transport."
  );
}

