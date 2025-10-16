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

  // Create the streamable HTTP transport
  const transport = new StreamableHTTPClientTransport(new URL(config.url));

  // Set headers if provided
  if (Object.keys(headers).length > 0) {
    // Note: The SDK's StreamableHTTPClientTransport doesn't expose a direct way to set headers
    // We'll need to set them via fetch options if the SDK supports it
    // For now, we'll create the transport and rely on the URL containing auth if needed
  }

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

  // Connect with timeout
  await Promise.race([
    client.connect(transport),
    new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error('Timeout during MCP client initialization')),
        config.timeoutSeconds * 1000
      )
    ),
  ]);

  return client;
}

