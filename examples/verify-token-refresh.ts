/**
 * Example script to verify automatic token refresh is working
 * 
 * This script demonstrates how to monitor token refresh events
 * and verify that tokens are being refreshed automatically.
 * 
 * Usage:
 *   npx tsx examples/verify-token-refresh.ts
 */

import { getTokenExpirationInfo } from '../src/refresh.js';
import { getCachedToken } from '../src/oauth.js';

/**
 * Monitor token expiration for a specific server
 */
function monitorTokenExpiration(serverName: string, intervalSeconds: number = 30) {
  console.log(`\n=== Monitoring token expiration for server: ${serverName} ===\n`);

  const checkToken = () => {
    const expirationInfo = getTokenExpirationInfo(serverName);
    const token = getCachedToken(serverName);

    if (!token) {
      console.log(`[${new Date().toISOString()}] No token found for ${serverName}`);
      return;
    }

    const now = Date.now();
    const timeUntilExpiry = token.expiresAt - now;
    const minutes = Math.floor(timeUntilExpiry / 60000);
    const seconds = Math.floor((timeUntilExpiry % 60000) / 1000);

    console.log(`[${new Date().toISOString()}] ${serverName}:`);
    console.log(`  Token Type: ${token.tokenType}`);
    console.log(`  Expires At: ${new Date(token.expiresAt).toISOString()}`);
    console.log(`  Time Remaining: ${minutes}m ${seconds}s`);
    console.log(`  Status: ${expirationInfo}`);
    console.log('');
  };

  // Check immediately
  checkToken();

  // Then check at regular intervals
  const timerId = setInterval(checkToken, intervalSeconds * 1000);

  // Return cleanup function
  return () => {
    clearInterval(timerId);
    console.log(`\nStopped monitoring ${serverName}\n`);
  };
}

/**
 * Example: Monitor multiple servers
 */
function monitorMultipleServers(serverNames: string[], intervalSeconds: number = 30) {
  console.log('=== Starting Token Expiration Monitor ===');
  console.log(`Checking every ${intervalSeconds} seconds`);
  console.log(`Servers: ${serverNames.join(', ')}`);
  console.log('Press Ctrl+C to stop\n');

  const cleanupFunctions = serverNames.map(name => 
    monitorTokenExpiration(name, intervalSeconds)
  );

  // Handle graceful shutdown
  process.on('SIGINT', () => {
    console.log('\n\nShutting down...');
    cleanupFunctions.forEach(cleanup => cleanup());
    process.exit(0);
  });
}

/**
 * Example: Wait for token refresh event
 */
async function waitForTokenRefresh(
  serverName: string,
  checkIntervalSeconds: number = 10,
  timeoutMinutes: number = 60
): Promise<void> {
  console.log(`\n=== Waiting for token refresh for ${serverName} ===`);
  console.log(`Timeout: ${timeoutMinutes} minutes\n`);

  const startTime = Date.now();
  const timeout = timeoutMinutes * 60 * 1000;

  let lastExpiresAt: number | null = null;

  return new Promise((resolve, reject) => {
    const checkInterval = setInterval(() => {
      const token = getCachedToken(serverName);

      if (!token) {
        console.log(`[${new Date().toISOString()}] No token found yet...`);
        return;
      }

      // Check if token was refreshed (expiresAt changed)
      if (lastExpiresAt !== null && token.expiresAt !== lastExpiresAt) {
        console.log(`\n✅ Token refreshed!`);
        console.log(`  Old expiration: ${new Date(lastExpiresAt).toISOString()}`);
        console.log(`  New expiration: ${new Date(token.expiresAt).toISOString()}`);
        clearInterval(checkInterval);
        resolve();
        return;
      }

      lastExpiresAt = token.expiresAt;

      const elapsed = Date.now() - startTime;
      if (elapsed > timeout) {
        console.log(`\n❌ Timeout: No token refresh detected in ${timeoutMinutes} minutes`);
        clearInterval(checkInterval);
        reject(new Error('Timeout waiting for token refresh'));
        return;
      }

      const timeUntilExpiry = token.expiresAt - Date.now();
      const minutes = Math.floor(timeUntilExpiry / 60000);
      const seconds = Math.floor((timeUntilExpiry % 60000) / 1000);
      console.log(`[${new Date().toISOString()}] Waiting... (Token expires in ${minutes}m ${seconds}s)`);
    }, checkIntervalSeconds * 1000);
  });
}

// Example usage
if (import.meta.url === `file://${process.argv[1]}`) {
  const serverName = process.argv[2] || 'remote';
  const mode = process.argv[3] || 'monitor';

  if (mode === 'monitor') {
    // Monitor token expiration continuously
    monitorMultipleServers([serverName], 30);
  } else if (mode === 'wait') {
    // Wait for a token refresh event
    waitForTokenRefresh(serverName, 10, 60)
      .then(() => {
        console.log('\n✅ Token refresh verified!');
        process.exit(0);
      })
      .catch((error) => {
        console.error('\n❌ Error:', error.message);
        process.exit(1);
      });
  } else {
    console.log('Usage:');
    console.log('  npx tsx examples/verify-token-refresh.ts [serverName] [mode]');
    console.log('');
    console.log('Modes:');
    console.log('  monitor - Continuously monitor token expiration (default)');
    console.log('  wait    - Wait for a token refresh event');
    console.log('');
    console.log('Examples:');
    console.log('  npx tsx examples/verify-token-refresh.ts remote monitor');
    console.log('  npx tsx examples/verify-token-refresh.ts remote wait');
  }
}

export { monitorTokenExpiration, monitorMultipleServers, waitForTokenRefresh };

