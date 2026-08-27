/**
 * shared/middleware/correlation.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Middleware Express que injeta e propaga Correlation ID e Trace ID.
 *
 * CONCEITO DO TREINAMENTO (Slide: Observabilidade):
 *   Cada requisição recebe um X-Correlation-ID único.
 *   Esse ID é propagado para TODOS os serviços downstream,
 *   permitindo rastrear toda a jornada de uma requisição nos logs.
 *
 * Em produção: usar AsyncLocalStorage (Node.js) ou OpenTelemetry context.
 */

'use strict';

const { v4: uuidv4 } = require('uuid');

function correlationMiddleware(req, res, next) {
  // Propaga se já existe (veio do API Gateway ou serviço upstream)
  const correlationId = req.headers['x-correlation-id'] || `corr-${uuidv4()}`;
  const traceId       = req.headers['x-trace-id']       || `trace-${uuidv4()}`;
  const spanId        = `span-${uuidv4().slice(0, 8)}`;

  // Injeta no request para uso nos handlers
  req.correlationId = correlationId;
  req.traceId       = traceId;
  req.spanId        = spanId;

  // Propaga nos headers de resposta (facilita debug)
  res.setHeader('X-Correlation-ID', correlationId);
  res.setHeader('X-Trace-ID',       traceId);
  res.setHeader('X-Span-ID',        spanId);

  next();
}

/**
 * Helper para criar headers de propagação ao chamar outros serviços.
 * Use em todos os axios.post/get downstream!
 *
 * @example
 * const headers = propagationHeaders(req);
 * await axios.post('http://payment-service/payments', body, { headers });
 */
function propagationHeaders(req) {
  return {
    'X-Correlation-ID': req.correlationId || req.headers['x-correlation-id'],
    'X-Trace-ID':       req.traceId       || req.headers['x-trace-id'],
    'X-Source-Service': req.headers['x-source-service'] || 'unknown',
  };
}

module.exports = { correlationMiddleware, propagationHeaders };
