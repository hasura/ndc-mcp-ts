import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { StdioConfig } from '../config.js';
import { resolveEnvVariables, loadEnvFile } from '../config.js';

/**
 * Create an MCP client using stdio transport
 */
export async function createStdioClient(config: StdioConfig): Promise<Client> {
  // Resolve environment variables
  const env = resolveEnvVariables(config.env);

  // Load additional environment variables from file if specified
  if (config.envFile) {
    const fileEnv = await loadEnvFile(config.envFile);
    Object.assign(env, fileEnv);
  }

  // Create the stdio transport
  // Filter out undefined values from process.env
  const envVars: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      envVars[key] = value;
    }
  }
  // Add resolved environment variables
  Object.assign(envVars, env);

  const transport = new StdioClientTransport({
    command: config.command,
    args: config.args,
    env: envVars,
  });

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
      setTimeout(() => reject(new Error('Timeout during MCP client initialization')), 10000)
    ),
  ]);

  return client;
}
