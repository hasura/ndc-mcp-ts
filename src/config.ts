import { readFile } from 'fs/promises';
import { z } from 'zod';
import * as dotenv from 'dotenv';
import { resolve } from 'path';

export const CONFIG_FILE_NAME = 'configuration.json';

/**
 * Environment variable value that can be a literal string or reference to an env var
 */
export const EnvVariableValueSchema = z.union([
  z.string(),
  z.object({
    fromEnv: z.string(),
  }),
]);

export type EnvVariableValue = z.infer<typeof EnvVariableValueSchema>;

/**
 * Resolve an environment variable value to its actual string value
 */
export function resolveEnvValue(value: EnvVariableValue): string {
  if (typeof value === 'string') {
    return value;
  }
  const envValue = process.env[value.fromEnv];
  if (envValue === undefined) {
    throw new Error(`Environment variable ${value.fromEnv} not found`);
  }
  return envValue;
}

/**
 * Configuration for a stdio-based MCP server
 */
export const StdioConfigSchema = z.object({
  type: z.literal('stdio'),
  command: z.string(),
  args: z.array(z.string()).default([]),
  env: z.record(EnvVariableValueSchema).default({}),
  envFile: z.string().optional(),
});

export type StdioConfig = z.infer<typeof StdioConfigSchema>;

/**
 * OAuth configuration for token-based authentication
 */
export const OAuthConfigSchema = z.object({
  tokenUrl: EnvVariableValueSchema,
  clientId: EnvVariableValueSchema,
  clientSecret: EnvVariableValueSchema,
  grantType: EnvVariableValueSchema.default('client_credentials'),
});

export type OAuthConfig = z.infer<typeof OAuthConfigSchema>;

/**
 * Configuration for an SSE-based MCP server
 */
export const SseConfigSchema = z.object({
  type: z.literal('sse'),
  url: EnvVariableValueSchema,
  headers: z.record(EnvVariableValueSchema).default({}),
  timeoutSeconds: z.number().default(30),
  oauth: OAuthConfigSchema.optional(),
});

export type SseConfig = z.infer<typeof SseConfigSchema>;

/**
 * Configuration for a streamable HTTP-based MCP server
 */
export const StreamableHttpConfigSchema = z.object({
  type: z.literal('http'),
  url: EnvVariableValueSchema,
  headers: z.record(EnvVariableValueSchema).default({}),
  timeoutSeconds: z.number().default(30),
  oauth: OAuthConfigSchema.optional(),
});

export type StreamableHttpConfig = z.infer<typeof StreamableHttpConfigSchema>;

/**
 * Configuration for an MCP server (union of all transport types)
 */
export const McpServerConfigSchema = z.discriminatedUnion('type', [
  StdioConfigSchema,
  SseConfigSchema,
  StreamableHttpConfigSchema,
]);

export type McpServerConfig = z.infer<typeof McpServerConfigSchema>;

/**
 * MCP server name (used as a key in the servers map)
 */
export type McpServerName = string;

/**
 * Configuration for the NDC MCP connector
 */
export const ConnectorConfigSchema = z.object({
  servers: z.record(McpServerConfigSchema),
  /**
   * If true, all MCP tools will be exposed as read-only functions (queries).
   * If false (default), tools are classified based on naming conventions:
   * - Tools starting with get/list/find/search are functions (read-only)
   * - Other tools are procedures (mutations)
   */
  defaultReadOnlyToolCalls: z.boolean().default(false),
});

export type ConnectorConfig = z.infer<typeof ConnectorConfigSchema>;

/**
 * Load configuration from a file
 */
export async function loadConfigFromFile(configPath: string): Promise<ConnectorConfig> {
  try {
    // Load .env file from the root directory if it exists
    const envPath = resolve(process.cwd(), '.env');
    try {
      dotenv.config({ path: envPath });
      console.log(`[Config] Loaded environment variables from ${envPath}`);
    } catch (envError) {
      // .env file is optional, so we don't throw an error if it doesn't exist
      console.log(`[Config] No .env file found at ${envPath}, using existing environment variables`);
    }

    const content = await readFile(configPath, 'utf-8');
    const json = JSON.parse(content);
    return ConnectorConfigSchema.parse(json);
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Failed to load configuration from ${configPath}: ${error.message}`);
    }
    throw error;
  }
}

/**
 * Validate environment variables in the configuration
 */
export function validateEnvVariables(
  env: Record<string, EnvVariableValue>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  for (const [key, value] of Object.entries(env)) {
    try {
      resolveEnvValue(value);
    } catch (error) {
      if (error instanceof Error) {
        errors.push(`${key}: ${error.message}`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Load environment variables from a .env file
 */
export async function loadEnvFile(envFilePath: string): Promise<Record<string, string>> {
  try {
    const absolutePath = resolve(envFilePath);
    const result = dotenv.config({ path: absolutePath });

    if (result.error) {
      throw result.error;
    }

    return result.parsed || {};
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Failed to load environment file ${envFilePath}: ${error.message}`);
    }
    throw error;
  }
}

/**
 * Resolve all environment variables in a config object
 */
export function resolveEnvVariables(
  env: Record<string, EnvVariableValue>
): Record<string, string> {
  const resolved: Record<string, string> = {};

  for (const [key, value] of Object.entries(env)) {
    resolved[key] = resolveEnvValue(value);
  }

  return resolved;
}

