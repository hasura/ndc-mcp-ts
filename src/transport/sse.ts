import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import type { SseConfig } from '../config.js';
import { resolveEnvVariables, resolveEnvValue } from '../config.js';
import { getOAuthToken } from '../oauth.js';

/**
 * Create an MCP client using SSE transport
 */
export async function createSseClient(
  config: SseConfig,
  serverName?: string
): Promise<Client> {
  // Resolve the URL from environment variable if needed
  const url = resolveEnvValue(config.url);

  // Resolve environment variables in headers
  const headers = resolveEnvVariables(config.headers);

  // If OAuth is configured, fetch token and add to headers
  if (config.oauth) {
    const cacheKey = serverName || url;
    console.log(`[SSE Transport] OAuth configured, fetching token for ${cacheKey}`);

    try {
      const token = await getOAuthToken(cacheKey, config.oauth);
      headers['Authorization'] = `${token.tokenType} ${token.accessToken}`;
      console.log(`[SSE Transport] OAuth token added to headers`);
    } catch (error) {
      console.error(`[SSE Transport] Failed to fetch OAuth token:`, error);
      throw new Error(`Failed to fetch OAuth token: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  console.log(`[SSE Transport] Connecting to ${url}`);
  console.log(`[SSE Transport] Headers configured: ${Object.keys(headers).join(', ')}`);

  // Create the SSE transport with headers
  // SSE uses GET for receiving messages (SSE stream) and POST for sending messages
  const transport = new SSEClientTransport(new URL(url), {
    requestInit: { headers },
  });

  // Add error handler to transport
  transport.onerror = (error) => {
    console.error(`[SSE Transport] Transport error:`, error);
  };

  // Add message handler to log and sanitize raw messages
  const originalOnMessage = transport.onmessage;
  transport.onmessage = (message) => {
    console.log(`[SSE Transport] Raw message received:`, JSON.stringify(message, null, 2));

    // Sanitize tools/list response to fix common server-side schema issues
    if (message && typeof message === 'object' && 'result' in message) {
      const result = (message as any).result;
      if (result && result.tools && Array.isArray(result.tools)) {
        for (const tool of result.tools) {
          if (tool.inputSchema && tool.inputSchema.required) {
            // Fix: Convert string 'required' field to array
            if (typeof tool.inputSchema.required === 'string') {
              console.warn(`[SSE Transport] Fixing invalid 'required' field in tool '${tool.name}': "${tool.inputSchema.required}" -> ["${tool.inputSchema.required}"]`);
              tool.inputSchema.required = [tool.inputSchema.required];
            }
          }
        }
      }
    }

    if (originalOnMessage) {
      originalOnMessage(message);
    }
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

  console.log(`[SSE Transport] Attempting to connect...`);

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
    console.log(`[SSE Transport] Successfully connected to ${url}`);
  } catch (error) {
    console.error(`[SSE Transport] Failed to connect to ${url}:`, error);
    throw error;
  }

  return client;
}

