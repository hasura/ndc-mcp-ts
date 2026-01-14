
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { StreamableHttpConfig } from '../config.js';
import { resolveEnvVariables, resolveEnvValue } from '../config.js';
import { getOAuthToken } from '../oauth.js';

/**
 * Create an MCP client using streamable HTTP transport
 */
export async function createHttpClient(
  config: StreamableHttpConfig,
  serverName?: string
): Promise<Client> {
  // Resolve the URL from environment variable if needed
  const url = resolveEnvValue(config.url);

  // Resolve environment variables in headers
  const headers = resolveEnvVariables(config.headers);

  // If OAuth is configured, fetch token and add to headers
  if (config.oauth) {
    const cacheKey = serverName || url;
    console.log(`[HTTP Transport] OAuth configured, fetching token for ${cacheKey}`);

    try {
      const token = await getOAuthToken(cacheKey, config.oauth);
      headers['Authorization'] = `${token.tokenType} ${token.accessToken}`;
      console.log(`[HTTP Transport] OAuth token added to headers`);
    } catch (error) {
      console.error(`[HTTP Transport] Failed to fetch OAuth token:`, error);
      throw new Error(`Failed to fetch OAuth token: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log(`[HTTP Transport] Connecting to ${url}`);
  console.log(`[HTTP Transport] Headers configured: ${Object.keys(headers).join(', ')}`);

  // Create the streamable HTTP transport with headers
  // The transport will use the base URL for both GET (SSE) and POST (messages) requests
  const transport = new StreamableHTTPClientTransport(new URL(url), {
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
    console.log(`[HTTP Transport] Successfully connected to ${url}`);
  } catch (error) {
    console.error(`[HTTP Transport] Failed to connect to ${url}:`, error);
    throw error;
  }

  return client;
}

