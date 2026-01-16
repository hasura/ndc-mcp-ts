import type { McpClient } from './state.js';
import type { McpServerConfig } from './config.js';
import { createMcpClient } from './transport/index.js';
import { scheduleTokenRefresh, getCachedToken } from './oauth.js';
import type { OAuthToken } from './oauth.js';

/**
 * Reconnect an MCP client with a fresh OAuth token
 */
async function reconnectClient(
  serverName: string,
  config: McpServerConfig,
  mcpClient: McpClient
): Promise<void> {
  console.log(`[Refresh] ========================================`);
  console.log(`[Refresh] Reconnecting client for server: ${serverName}`);
  console.log(`[Refresh] ========================================`);

  try {
    // Log current token info
    const oldToken = getCachedToken(serverName);
    if (oldToken) {
      const oldMasked = oldToken.accessToken.substring(0, 10) + '...' + oldToken.accessToken.substring(oldToken.accessToken.length - 10);
      console.log(`[Refresh] Current token (masked): ${oldMasked}`);
      console.log(`[Refresh] Current token expires: ${new Date(oldToken.expiresAt).toISOString()}`);
    }

    // Close the old client
    console.log(`[Refresh] Closing old client connection...`);
    await mcpClient.client.close();
    console.log(`[Refresh] ✅ Closed old client for ${serverName}`);

    // Create a new client with fresh token
    console.log(`[Refresh] Creating new client with fresh token...`);
    const newClient = await createMcpClient(config, serverName);
    console.log(`[Refresh] ✅ Created new client for ${serverName}`);

    // Update the client reference
    console.log(`[Refresh] Updating client reference in state...`);
    mcpClient.client = newClient;
    console.log(`[Refresh] ✅ Client reference updated`);

    // Re-fetch resources
    try {
      const resourcesResult = await newClient.listResources();
      mcpClient.resources.clear();
      for (const resource of resourcesResult.resources || []) {
        mcpClient.resources.set(resource.name || resource.uri, resource);
      }
      console.log(`[Refresh] Refreshed ${mcpClient.resources.size} resources for ${serverName}`);
    } catch (error) {
      console.warn(`[Refresh] Failed to refresh resources for ${serverName}:`, error);
    }

    // Re-fetch tools
    try {
      const toolsResult = await newClient.listTools();
      mcpClient.tools.clear();
      for (const tool of toolsResult.tools || []) {
        mcpClient.tools.set(tool.name, tool);
      }
      console.log(`[Refresh] Refreshed ${mcpClient.tools.size} tools for ${serverName}`);
    } catch (error) {
      console.warn(`[Refresh] Failed to refresh tools for ${serverName}:`, error);
    }

    console.log(`[Refresh] ========================================`);
    console.log(`[Refresh] ✅ Successfully reconnected client for ${serverName}`);
    console.log(`[Refresh] ========================================`);
  } catch (error) {
    console.error(`[Refresh] ========================================`);
    console.error(`[Refresh] ❌ Failed to reconnect client for ${serverName}:`, error);
    console.error(`[Refresh] ========================================`);
    throw error;
  }
}

/**
 * Setup automatic token refresh for an MCP client with OAuth
 */
export function setupTokenRefresh(mcpClient: McpClient): void {
  const { config, serverName } = mcpClient;

  // Only setup refresh for HTTP/SSE transports with OAuth
  if (config.type !== 'http' && config.type !== 'sse') {
    return;
  }

  if (!config.oauth) {
    return;
  }

  console.log(`[Refresh] Setting up automatic token refresh for ${serverName}`);

  const cacheKey = serverName;

  // Define the refresh callback
  const onRefresh = async (_token: OAuthToken) => {
    console.log(`[Refresh] Token refreshed for ${serverName}, reconnecting client...`);
    await reconnectClient(serverName, config, mcpClient);
  };

  // Schedule the token refresh
  const timerId = scheduleTokenRefresh(cacheKey, config.oauth, onRefresh);

  // Store the timer ID so it can be cleared later
  mcpClient.refreshTimerId = timerId;

  console.log(`[Refresh] Automatic token refresh enabled for ${serverName}`);
}

/**
 * Stop automatic token refresh for an MCP client
 */
export function stopTokenRefresh(mcpClient: McpClient): void {
  if (mcpClient.refreshTimerId) {
    clearInterval(mcpClient.refreshTimerId);
    mcpClient.refreshTimerId = undefined;
    console.log(`[Refresh] Stopped automatic token refresh for ${mcpClient.serverName}`);
  }
}

/**
 * Get token expiration info for debugging
 */
export function getTokenExpirationInfo(serverName: string): string | null {
  const token = getCachedToken(serverName);
  
  if (!token) {
    return null;
  }

  const now = Date.now();
  const timeUntilExpiry = token.expiresAt - now;
  const expiresInMinutes = Math.floor(timeUntilExpiry / 60000);
  const expiresInSeconds = Math.floor((timeUntilExpiry % 60000) / 1000);

  if (timeUntilExpiry <= 0) {
    return `Token expired ${Math.abs(expiresInMinutes)} minutes ago`;
  }

  return `Token expires in ${expiresInMinutes}m ${expiresInSeconds}s`;
}

