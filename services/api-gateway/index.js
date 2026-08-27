/**
 * services/api-gateway/index.js
 * ─────────────────────────────────────────────────────────────────────────────
 * API Gateway — entrada única do sistema.
 *
 * RESPONSABILIDADES:
 *   - Autenticação (Bearer token simulado)
 *   - Injeção de Correlation ID
 *   - Roteamento para serviços internos
 *   - Rate Limiting (simulado)
 *   - Canary Release flag (Testing in Production — Slide 17)
 *
 * CANARY RELEASE (Slide 17):
 *   Se o header X-Canary-User=true ou a conta está no canary group,
 *   roteia para a versão "v2" do serviço (simulada).
 */

'use strict';

const express = require('express');
const http    = require('http');
const { v4: uuidv4 } = require('uuid');
const { createLogger, newCorrelationId, newTraceId } = require('../../shared/logger');
const { correlationMiddleware } = require('../../shared/middleware/correlation');

const PORT = process.env.GATEWAY_PORT || 3000;

// URLs dos serviços internos (configurável via env)
const SERVICES = {
  account:      process.env.ACCOUNT_URL      || 'http://localhost:3001',
  payment:      process.env.PAYMENT_URL      || 'http://localhost:3002',
  risk:         process.env.RISK_URL         || 'http://localhost:3003',
  notification: process.env.NOTIFICATION_URL || 'http://localhost:3004',
  fraud:        process.env.FRAUD_URL        || 'http://localhost:3005',
};

// Rate limiter simples (in-memory)
function createRateLimiter(maxRequests = 10, windowMs = 60000) {
  const buckets = new Map();

  return function rateLimitMiddleware(req, res, next) {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const bucket = buckets.get(key) || { count: 0, resetAt: now + windowMs };

    if (now > bucket.resetAt) {
      bucket.count = 0;
      bucket.resetAt = now + windowMs;
    }

    bucket.count++;
    buckets.set(key, bucket);

    res.setHeader('X-RateLimit-Limit', maxRequests);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - bucket.count));

    if (bucket.count > maxRequests) {
      return res.status(429).json({
        error: 'Too Many Requests',
        retryAfter: Math.ceil((bucket.resetAt - now) / 1000),
      });
    }
    next();
  };
}

// Auth middleware simples
function authMiddleware(req, res, next) {
  const publicPaths = ['/health', '/metrics'];
  if (publicPaths.some(p => req.path.startsWith(p))) return next();

  const auth = req.headers['authorization'];
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization header necessário' });
  }

  // Tokens válidos simulados (em produção: validar JWT)
  const validTokens = {
    'token-admin-001': { userId: 'admin', role: 'admin' },
    'token-user-001':  { userId: 'user1', role: 'user' },
    'token-user-002':  { userId: 'user2', role: 'user' },
    'token-canary-001': { userId: 'canary1', role: 'user', canary: true },
  };

  const token = auth.replace('Bearer ', '');
  const user  = validTokens[token];

  if (!user) {
    return res.status(401).json({ error: 'Token inválido' });
  }

  req.user  = user;
  req.token = token;
  next();
}

// Proxy simples para serviços internos
function proxyTo(serviceUrl, pathRewrite = {}) {
  return async (req, res) => {
    let targetPath = req.path;
    for (const [from, to] of Object.entries(pathRewrite)) {
      targetPath = targetPath.replace(from, to);
    }

    const url = new URL(serviceUrl + targetPath);
    if (req.url.includes('?')) {
      url.search = req.url.split('?')[1];
    }

    const payload = ['POST', 'PUT', 'PATCH'].includes(req.method)
      ? JSON.stringify(req.body)
      : null;

    const options = {
      hostname: url.hostname,
      port:     url.port || 80,
      path:     url.pathname + url.search,
      method:   req.method,
      headers: {
        'Content-Type': 'application/json',
        'X-Correlation-ID': req.correlationId,
        'X-Trace-ID':       req.traceId,
        'X-Source-Service': 'api-gateway',
        'X-User-ID':        req.user?.userId || 'anonymous',
        ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
        // Propaga headers relevantes do cliente
        ...(req.headers['idempotency-key'] ? { 'Idempotency-Key': req.headers['idempotency-key'] } : {}),
        // Canary flag
        ...(req.user?.canary || req.headers['x-canary-user'] ? { 'X-Canary-User': 'true' } : {}),
      },
    };

    const proxyReq = http.request(options, (proxyRes) => {
      res.status(proxyRes.statusCode);
      Object.entries(proxyRes.headers).forEach(([k, v]) => res.setHeader(k, v));
      // Garante propagação dos headers de observabilidade
      res.setHeader('X-Correlation-ID', req.correlationId);
      res.setHeader('X-Trace-ID', req.traceId);
      proxyRes.pipe(res);
    });

    proxyReq.on('error', (err) => {
      console.error(`[gateway] Erro ao chamar ${serviceUrl}: ${err.message}`);
      res.status(502).json({ error: 'Serviço indisponível', service: serviceUrl, correlationId: req.correlationId });
    });

    if (payload) proxyReq.write(payload);
    proxyReq.end();
  };
}

function createApp(deps = {}) {
  const logger   = deps.logger   || createLogger('api-gateway');
  const services = deps.services || SERVICES;

  const app = express();
  app.use(express.json());

  // Gera Correlation ID na borda do sistema
  app.use((req, res, next) => {
    req.headers['x-correlation-id'] = req.headers['x-correlation-id'] || newCorrelationId();
    req.headers['x-trace-id']       = req.headers['x-trace-id']       || newTraceId();
    next();
  });

  app.use(correlationMiddleware);
  app.use(createRateLimiter(100, 60000));

  // Logging de acesso
  app.use((req, res, next) => {
    logger.info('GATEWAY_REQUEST', {
      method: req.method,
      path: req.path,
      correlationId: req.correlationId,
      userAgent: req.headers['user-agent'],
    });
    next();
  });

  // ── Health & Metrics ──────────────────────────────────────────────────────
  app.get('/health', (req, res) => res.json({ status: 'UP', service: 'api-gateway' }));

  app.get('/metrics', (req, res) => {
    res.json({
      service: 'api-gateway',
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      timestamp: new Date().toISOString(),
    });
  });

  // ── Auth ──────────────────────────────────────────────────────────────────
  app.use(authMiddleware);

  // ── Rotas ─────────────────────────────────────────────────────────────────
  const proxy = (url, rewrite) => proxyTo(url, rewrite);

  app.use('/accounts', proxy(services.account));
  app.use('/payments', proxy(services.payment));
  app.use('/risk',     proxy(services.risk));
  app.use('/notifications', proxy(services.notification));
  app.use('/fraud',    proxy(services.fraud));

  // ── 404 ────────────────────────────────────────────────────────────────────
  app.use((req, res) => {
    res.status(404).json({ error: 'Rota não encontrada', path: req.path });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`[api-gateway] porta ${PORT}`);
    console.log('  Rotas: /accounts /payments /risk /notifications /fraud');
  });
}

module.exports = { createApp };
