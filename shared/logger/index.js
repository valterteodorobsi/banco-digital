/**
 * shared/logger/index.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Logger estruturado JSON com suporte a Correlation ID e Trace ID.
 *
 * CONCEITO DO TREINAMENTO (Slide: Observabilidade para QA):
 *   - Correlation ID: identificador único de uma requisição ponta a ponta
 *   - Trace ID: equivalente ao trace do OpenTelemetry / Jaeger
 *   - Span: unidade de trabalho dentro de um trace
 *
 * Em produção, substitui por: winston, pino, ou OpenTelemetry SDK.
 */

'use strict';

const { v4: uuidv4 } = require('uuid');

const LOG_LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const CURRENT_LEVEL = process.env.LOG_LEVEL || 'info';

function createLogger(serviceName) {
  function log(level, message, meta = {}) {
    if (LOG_LEVELS[level] < LOG_LEVELS[CURRENT_LEVEL]) return;

    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service: serviceName,
      message,
      ...meta,
    };

    // Em produção: enviar para ElasticSearch / CloudWatch / Loki
    if (process.env.NODE_ENV !== 'test') {
      console[level === 'error' ? 'error' : 'log'](JSON.stringify(entry));
    }

    return entry;
  }

  return {
    debug: (msg, meta) => log('debug', msg, meta),
    info:  (msg, meta) => log('info',  msg, meta),
    warn:  (msg, meta) => log('warn',  msg, meta),
    error: (msg, meta) => log('error', msg, meta),

    /** Cria um logger filho com contexto fixo (correlationId, traceId) */
    child(context) {
      const child = createLogger(serviceName);
      ['debug', 'info', 'warn', 'error'].forEach(level => {
        const original = child[level];
        child[level] = (msg, meta = {}) => original(msg, { ...context, ...meta });
      });
      return child;
    },
  };
}

/**
 * Gera um novo Correlation ID.
 * Deve ser criado no API Gateway e propagado via header X-Correlation-ID.
 */
function newCorrelationId() {
  return `corr-${uuidv4()}`;
}

/**
 * Gera um novo Trace ID.
 * Equivalente ao traceId do OpenTelemetry.
 */
function newTraceId() {
  return `trace-${uuidv4()}`;
}

module.exports = { createLogger, newCorrelationId, newTraceId };
