import type { OAuthConfig } from './config.js';
import { resolveEnvValue } from './config.js';

/**
 * Represents an OAuth token with expiration information
 */
export interface OAuthToken {
  accessToken: string;
  expiresAt: number; // Unix timestamp in milliseconds
  tokenType: string;
}

/**
 * Cache for OAuth tokens keyed by a unique identifier (e.g., server name)
 */
const tokenCache = new Map<string, OAuthToken>();

/**
 * Fetch an OAuth token from the token endpoint using client credentials grant
 */
export async function fetchOAuthToken(config: OAuthConfig): Promise<OAuthToken> {
  const tokenUrl = resolveEnvValue(config.tokenUrl);
  const clientId = resolveEnvValue(config.clientId);
  const clientSecret = resolveEnvValue(config.clientSecret);
  const grantType = resolveEnvValue(config.grantType);

  console.log(`[OAuth] Fetching token from ${tokenUrl}`);

  try {
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: grantType,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `OAuth token request failed with status ${response.status}: ${errorText}`
      );
    }

    const data = await response.json() as {
      access_token?: string;
      expires_in?: number;
      token_type?: string;
    };

    if (!data.access_token) {
      throw new Error('OAuth response missing access_token field');
    }

    // Calculate expiration time (default to 3600 seconds if not provided)
    const expiresIn = data.expires_in || 3600;
    const expiresAt = Date.now() + expiresIn * 1000;

    const token: OAuthToken = {
      accessToken: data.access_token,
      expiresAt,
      tokenType: data.token_type || 'Bearer',
    };

    console.log(`[OAuth] Token fetched successfully, expires in ${expiresIn} seconds`);

    return token;
  } catch (error) {
    console.error(`[OAuth] Failed to fetch token:`, error);
    throw error;
  }
}

/**
 * Get a valid OAuth token, fetching a new one if necessary
 * @param cacheKey Unique identifier for caching (e.g., server name)
 * @param config OAuth configuration
 * @returns A valid OAuth token
 */
export async function getOAuthToken(
  cacheKey: string,
  config: OAuthConfig
): Promise<OAuthToken> {
  const cached = tokenCache.get(cacheKey);

  // Check if cached token is still valid (with 60 second buffer)
  if (cached && cached.expiresAt > Date.now() + 60000) {
    console.log(`[OAuth] Using cached token for ${cacheKey}`);
    return cached;
  }

  // Fetch new token
  console.log(`[OAuth] Fetching new token for ${cacheKey}`);
  const token = await fetchOAuthToken(config);

  // Cache the token
  tokenCache.set(cacheKey, token);

  return token;
}

/**
 * Clear cached token for a specific key
 */
export function clearCachedToken(cacheKey: string): void {
  tokenCache.delete(cacheKey);
  console.log(`[OAuth] Cleared cached token for ${cacheKey}`);
}

/**
 * Clear all cached tokens
 */
export function clearAllCachedTokens(): void {
  tokenCache.clear();
  console.log(`[OAuth] Cleared all cached tokens`);
}

/**
 * Get the cached token for a specific key (without fetching a new one)
 */
export function getCachedToken(cacheKey: string): OAuthToken | undefined {
  return tokenCache.get(cacheKey);
}

/**
 * Schedule automatic token refresh
 * @param cacheKey Unique identifier for caching
 * @param config OAuth configuration
 * @param onRefresh Callback to execute when token is refreshed
 * @returns Timer ID that can be used to cancel the refresh
 */
export function scheduleTokenRefresh(
  cacheKey: string,
  config: OAuthConfig,
  onRefresh: (token: OAuthToken) => Promise<void>
): NodeJS.Timeout {
  let checkCount = 0;

  const checkAndRefresh = async () => {
    checkCount++;
    const timestamp = new Date().toISOString();

    try {
      const cached = tokenCache.get(cacheKey);

      if (!cached) {
        console.log(`[OAuth][${timestamp}] Check #${checkCount}: No cached token found for ${cacheKey}, fetching new token`);
        const token = await fetchOAuthToken(config);
        tokenCache.set(cacheKey, token);
        await onRefresh(token);
        return;
      }

      // Calculate time until expiration
      const timeUntilExpiry = cached.expiresAt - Date.now();
      const refreshThreshold = 5 * 60 * 1000; // 5 minutes before expiration
      const minutesRemaining = Math.floor(timeUntilExpiry / 60000);
      const secondsRemaining = Math.floor((timeUntilExpiry % 60000) / 1000);

      if (timeUntilExpiry <= refreshThreshold) {
        console.log(`[OAuth][${timestamp}] ========================================`);
        console.log(`[OAuth][${timestamp}] Check #${checkCount}: Token for ${cacheKey} expiring soon (${Math.floor(timeUntilExpiry / 1000)}s remaining), refreshing...`);
        console.log(`[OAuth][${timestamp}] Old token expires at: ${new Date(cached.expiresAt).toISOString()}`);

        const token = await fetchOAuthToken(config);
        tokenCache.set(cacheKey, token);

        console.log(`[OAuth][${timestamp}] New token expires at: ${new Date(token.expiresAt).toISOString()}`);
        console.log(`[OAuth][${timestamp}] Token cached, triggering client reconnection...`);

        await onRefresh(token);

        console.log(`[OAuth][${timestamp}] ✅ Token refreshed successfully for ${cacheKey}`);
        console.log(`[OAuth][${timestamp}] ========================================`);
      } else {
        console.log(`[OAuth][${timestamp}] Check #${checkCount}: Token for ${cacheKey} still valid (${minutesRemaining}m ${secondsRemaining}s / ${Math.floor(timeUntilExpiry / 1000)}s remaining)`);
      }
    } catch (error) {
      console.error(`[OAuth][${timestamp}] Check #${checkCount}: Failed to refresh token for ${cacheKey}:`, error);
      // Don't throw - let the timer continue and try again next interval
    }
  };

  // Check immediately
  checkAndRefresh();

  // Then check every 2 minutes
  const timerId = setInterval(checkAndRefresh, 2 * 60 * 1000);

  console.log(`[OAuth] Scheduled token refresh for ${cacheKey} (checking every 2 minutes)`);

  return timerId;
}

