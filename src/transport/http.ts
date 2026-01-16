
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
      const maskedToken = token.accessToken.substring(0, 10) + '...' + token.accessToken.substring(token.accessToken.length - 10);
      headers['Authorization'] = `${token.tokenType} ${token.accessToken}`;
      console.log(`[HTTP Transport] OAuth token added to headers`);
      console.log(`[HTTP Transport] Token (masked): ${maskedToken}`);
      console.log(`[HTTP Transport] Token expires at: ${new Date(token.expiresAt).toISOString()}`);
      const timeUntilExpiry = token.expiresAt - Date.now();
      console.log(`[HTTP Transport] Token valid for: ${Math.floor(timeUntilExpiry / 60000)}m ${Math.floor((timeUntilExpiry % 60000) / 1000)}s`);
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
    console.error(`[HTTP Transport] Transport error for ${url}:`, error);
    if (error instanceof Error) {
      console.error(`[HTTP Transport] Error message:`, error.message);
      console.error(`[HTTP Transport] Error stack:`, error.stack);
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

  console.log(`[HTTP Transport] Attempting to connect to ${url}...`);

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
    console.log(`[HTTP Transport] ✅ Successfully connected to ${url}`);
  } catch (error) {
    console.error(`[HTTP Transport] ❌ Failed to connect to ${url}`);
    console.error(`[HTTP Transport] Error:`, error);
    if (error instanceof Error) {
      console.error(`[HTTP Transport] Error message:`, error.message);
      console.error(`[HTTP Transport] Error stack:`, error.stack);
    }
    // Try to extract more details from the error
    if (typeof error === 'object' && error !== null) {
      console.error(`[HTTP Transport] Error details:`, JSON.stringify(error, null, 2));
    }
    throw error;
  }

  // Wrap the callTool method to add detailed logging
  const originalCallTool = client.callTool.bind(client);
  client.callTool = async (params: any) => {
    console.log(`[HTTP Transport] Calling tool: ${params.name}`);
    console.log(`[HTTP Transport] Tool arguments:`, JSON.stringify(params.arguments, null, 2));
    console.log(`[HTTP Transport] Tool _meta:`, params._meta ? JSON.stringify(params._meta, null, 2) : 'undefined');
    console.log(`[HTTP Transport] Target URL: ${url}`);

    try {
      const result = await originalCallTool(params);
      console.log(`[HTTP Transport] ✅ Tool call successful: ${params.name}`);
      console.log(`[HTTP Transport] Result isError:`, result.isError);
      console.log(`[HTTP Transport] Result content items:`, Array.isArray(result.content) ? result.content.length : 0);
      return result;
    } catch (error) {
      console.error(`[HTTP Transport] ❌ Tool call failed: ${params.name}`);
      console.error(`[HTTP Transport] Error:`, error);

      if (error instanceof Error) {
        console.error(`[HTTP Transport] Error name:`, error.name);
        console.error(`[HTTP Transport] Error message:`, error.message);
        console.error(`[HTTP Transport] Error stack:`, error.stack);
      }

      // Try to extract HTTP error details
      if (typeof error === 'object' && error !== null) {
        const errorObj = error as any;
        if (errorObj.response) {
          console.error(`[HTTP Transport] HTTP Response status:`, errorObj.response.status);
          console.error(`[HTTP Transport] HTTP Response statusText:`, errorObj.response.statusText);
          console.error(`[HTTP Transport] HTTP Response data:`, errorObj.response.data);
        }
        if (errorObj.request) {
          console.error(`[HTTP Transport] HTTP Request:`, errorObj.request);
        }
        console.error(`[HTTP Transport] Full error object:`, JSON.stringify(error, Object.getOwnPropertyNames(error), 2));
      }

      throw error;
    }
  };

  return client;
}

