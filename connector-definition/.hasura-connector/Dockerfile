FROM ghcr.io/hasura/ndc-mcp-ts:v0.1.0

# Base image provides a non-root 'node' user (UID 1000) with pre-configured
# writable directories for package managers and a /etc/connector config directory.
# Switch to 'root' for system installations, then back to 'node' for user operations.

# Copy configuration file
COPY --chown=node:node configuration.json /etc/connector

# =============================================================================
# USER EXTENSION SECTION - UNCOMMENT AND MODIFY AS NEEDED
# =============================================================================

# -----------------------------------------------------------------------------
# Option 1: Node.js Runtime (for npm-based MCP servers)
# The base image already includes Node.js and npm
# Install additional Node.js MCP servers (uncomment and modify as needed)
# -----------------------------------------------------------------------------
# USER root
# RUN npm install -g @modelcontextprotocol/server-filesystem
# RUN npm install -g @modelcontextprotocol/server-sequential-thinking
# RUN npm install -g @modelcontextprotocol/server-everything
# USER node

# -----------------------------------------------------------------------------
# Option 2: Python Runtime (for pip-based MCP servers)
# Uncomment the following lines to install Python and pip
# -----------------------------------------------------------------------------
# USER root
# RUN apt-get update && apt-get install -y \
#     python3 \
#     python3-pip \
#     python3-venv \
#     git \
#     && rm -rf /var/lib/apt/lists/*
# USER node

# Create Python virtual environment (recommended)
# RUN python3 -m venv /home/node/.venv
# ENV PATH="/home/node/.venv/bin:$PATH"

# Install Python MCP servers (uncomment and modify as needed)
# RUN pip install mcp-server-git
# RUN pip install mcp-server-sqlite

# -----------------------------------------------------------------------------
# Configuration Setup
# Uncomment to copy your configuration files
# -----------------------------------------------------------------------------
# COPY --chown=node:node configuration/ /etc/connector/

# =============================================================================
# END USER EXTENSION SECTION
# =============================================================================
