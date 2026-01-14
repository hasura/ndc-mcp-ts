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

