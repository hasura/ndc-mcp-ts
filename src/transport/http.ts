
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { StreamableHttpConfig } from '../config.js';
import { resolveEnvVariables } from '../config.js';

/**
 * Create an MCP client using streamable HTTP transport
 */
export async function createHttpClient(config: StreamableHttpConfig): Promise<Client> {
  // Resolve environment variables in headers
  const headers = resolveEnvVariables(config.headers);

  console.log(`[HTTP Transport] Connecting to ${config.url}`);
  console.log(`[HTTP Transport] Headers configured: ${Object.keys(headers).join(', ')}`);

  // Create the streamable HTTP transport with headers
  // The transport will use the base URL for both GET (SSE) and POST (messages) requests
  const transport = new StreamableHTTPClientTransport(new URL(config.url), {
    requestInit: { headers },
  });

  // Add error handler to transport
  transport.onerror = (error) => {
    console.error(`[HTTP Transport] Transport error:`, error);
  };

  // Create and initialize the client
  const client = new Client(
    {
      name: 'ndc-mcp-connector',
      version: '0.1.0',
    },
    {
      capabilities: {},
    }
  );

  console.log(`[HTTP Transport] Attempting to connect...`);

  // Connect with timeout
  try {
    await Promise.race([
      client.connect(transport),
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error(`Timeout during MCP client initialization (${config.timeoutSeconds}s)`)),
          config.timeoutSeconds * 1000
        )
      ),
    ]);
    console.log(`[HTTP Transport] Successfully connected to ${config.url}`);
  } catch (error) {
    console.error(`[HTTP Transport] Failed to connect to ${config.url}:`, error);
    throw error;
  }

  return client;
}

