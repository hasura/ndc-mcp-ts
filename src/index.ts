#!/usr/bin/env node

import { start } from '@hasura/ndc-sdk-typescript';
import { McpConnector } from './connector.js';

const connector = new McpConnector();

start(connector);

