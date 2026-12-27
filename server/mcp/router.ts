import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { Store } from '../db/store.js';
import type { AuthService } from '../services/auth.js';
import type { CommerceService } from '../services/commerce.js';
import { createTwiggyMcpServer } from './server.js';

interface McpSessionEntry {
  userId: string;
  transport: StreamableHTTPServerTransport;
  closeServer: () => Promise<void>;
}

export function createMcpRouter(
  store: Store,
  authService: AuthService,
  commerce: CommerceService,
): Router {
  const router = Router();
  const sessions = new Map<string, McpSessionEntry>();

  router.all('/', async (req, res) => {
    const authUser = await authService.authenticateBearer(req.headers.authorization);
    if (!authUser) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="Twiggy MCP"');
      res.status(401).json({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message: 'Unauthorized: Authorization: Bearer <token> is required.',
        },
        id: null,
      });
      return;
    }

    // Normalize Accept header so strict spec clients AND basic JSON-RPC POST clients both succeed
    if (req.method === 'POST') {
      const accept = req.headers.accept ?? '';
      if (!accept.includes('application/json') || !accept.includes('text/event-stream')) {
        req.headers.accept = 'application/json, text/event-stream';
      }
    } else if (req.method === 'GET') {
      const accept = req.headers.accept ?? '';
      if (!accept.includes('text/event-stream')) {
        req.headers.accept = 'text/event-stream';
      }
    }

    const sessionIdHeader = req.headers['mcp-session-id'];
    const sessionId = Array.isArray(sessionIdHeader) ? sessionIdHeader[0] : sessionIdHeader;

    try {
      if (sessionId) {
        const entry = sessions.get(sessionId);
        if (!entry) {
          res.status(404).json({
            jsonrpc: '2.0',
            error: { code: -32001, message: 'Session not found' },
            id: null,
          });
          return;
        }
        if (entry.userId !== authUser.id) {
          res.status(403).json({
            jsonrpc: '2.0',
            error: { code: -32003, message: 'Forbidden: session belongs to another user' },
            id: null,
          });
          return;
        }
        await entry.transport.handleRequest(req, res, req.body);
        return;
      }

      if (req.method === 'POST' && isInitializeRequest(req.body)) {
        const mcpServer = createTwiggyMcpServer(store, commerce, authUser.id);
        let generatedSessionId: string | undefined;
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          enableJsonResponse: true,
          onsessioninitialized: (sid) => {
            generatedSessionId = sid;
            sessions.set(sid, {
              userId: authUser.id,
              transport,
              closeServer: () => mcpServer.close(),
            });
          },
          onsessionclosed: (sid) => {
            const entry = sessions.get(sid);
            sessions.delete(sid);
            if (entry) void entry.closeServer();
          },
        });
        transport.onclose = () => {
          if (generatedSessionId) {
            sessions.delete(generatedSessionId);
          }
          void mcpServer.close();
        };
        await mcpServer.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      }

      if (req.method === 'POST') {
        // Stateless one-shot fallback for direct JSON-RPC calls without mcp-session-id
        const mcpServer = createTwiggyMcpServer(store, commerce, authUser.id);
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          enableJsonResponse: true,
        });
        await mcpServer.connect(transport);
        res.on('close', () => {
          void transport.close();
          void mcpServer.close();
        });
        await transport.handleRequest(req, res, req.body);
        return;
      }

      res.status(400).json({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Bad Request: mcp-session-id header required' },
        id: null,
      });
    } catch (err) {
      console.error('MCP transport error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : 'Internal server error',
          },
          id: null,
        });
      }
    }
  });

  return router;
}
