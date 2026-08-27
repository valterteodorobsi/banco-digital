/**
 * services/payment-service/index.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Payment Service — processa pagamentos chamando o Banco Externo.
 *
 * ENDPOINTS:
 *   POST   /payments         → Inicia um pagamento
 *   GET    /payments/:id     → Busca pagamento por ID
 *   GET    /payments         → Lista pagamentos
 *   POST   /payments/:id/retry  → Retry manual de pagamento falho
 *   GET    /health
 *
 * PADRÕES DEMONSTRADOS:
 *   - Idempotência (Idempotency-Key header)
 *   - Circuit Breaker (falhas consecutivas bloqueiam o banco externo)
 *   - Saga: publica eventos para Account confirmar débito ou liberar reserva
 *   - Observabilidade: propaga Correlation ID para o banco externo
 *   - Virtualização: usa EXTERNAL_BANK_URL configurável (aponta para WireMock)
 */

'use strict';

const express = require('express');
const http    = require('http');
const { v4: uuidv4 } = require('uuid');
const { createDb }   = require('../../shared/db');
const { createLogger } = require('../../shared/logger');
const { correlationMiddleware, propagationHeaders } = require('../../shared/middleware/correlation');

const PORT = process.env.PAYMENT_PORT || 3002;
const EXTERNAL_BANK_URL = process.env.EXTERNAL_BANK_URL || 'http://localhost:4000';

// ── Circuit Breaker ───────────────────────────────────────────────────────────
// CONCEITO (Slide 12): Se o banco externo falhar N vezes seguidas,
//   abrimos o circuito e paramos de chamá-lo por um período.
function createCircuitBreaker(options = {}) {
  const THRESHOLD  = options.threshold  || 3;  // falhas antes de abrir
  const RESET_MS   = options.resetMs    || 5000; // tempo aberto antes de tentar de novo

  let failures = 0;
  let state    = 'CLOSED'; // CLOSED → OPEN → HALF-OPEN → CLOSED
  let openedAt = null;

  return {
    get state() { return state; },

    /** Chama a função protegida pelo circuit breaker */
    async execute(fn) {
      if (state === 'OPEN') {
        if (Date.now() - openedAt > RESET_MS) {
          state = 'HALF-OPEN';
          if (process.env.NODE_ENV !== 'test') {
            console.log('[CircuitBreaker] → HALF-OPEN: testando recuperação');
          }
        } else {
          throw Object.assign(new Error('Circuit breaker OPEN'), { code: 'CIRCUIT_OPEN' });
        }
      }

      try {
        const result = await fn();
        if (state === 'HALF-OPEN') {
          state    = 'CLOSED';
          failures = 0;
          if (process.env.NODE_ENV !== 'test') {
            console.log('[CircuitBreaker] → CLOSED: serviço recuperado');
          }
        } else {
          failures = 0;
        }
        return result;
      } catch (err) {
        failures++;
        if (failures >= THRESHOLD) {
          state    = 'OPEN';
          openedAt = Date.now();
          if (process.env.NODE_ENV !== 'test') {
            console.error(`[CircuitBreaker] → OPEN após ${failures} falhas`);
          }
        }
        throw err;
      }
    },

    reset() { failures = 0; state = 'CLOSED'; openedAt = null; },
    getStats() { return { state, failures, threshold: THRESHOLD }; },
  };
}

// ── HTTP helper (sem axios para não precisar de deps externas nos testes simples) ──
function httpPost(url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const urlObj  = new URL(url);
    const payload = JSON.stringify(body);
    const timeout = parseInt(process.env.EXTERNAL_BANK_TIMEOUT_MS || '3000');

    const req = http.request({
      hostname: urlObj.hostname,
      port:     urlObj.port || 80,
      path:     urlObj.pathname,
      method:   'POST',
      headers:  {
        'Content-Type':   'application/json',
        'Content-Length': Buffer.byteLength(payload),
        ...headers,
      },
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data), headers: res.headers });
        } catch {
          resolve({ status: res.statusCode, body: data, headers: res.headers });
        }
      });
    });

    req.setTimeout(timeout, () => {
      req.destroy();
      reject(Object.assign(new Error(`Timeout after ${timeout}ms`), { code: 'ETIMEDOUT' }));
    });

    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function createApp(deps = {}) {
  const db             = deps.db             || createDb('payment-service');
  const logger         = deps.logger         || createLogger('payment-service');
  const bus            = deps.bus            || null;
  const externalBankUrl = deps.externalBankUrl || EXTERNAL_BANK_URL;
  const circuitBreaker = deps.circuitBreaker  || createCircuitBreaker();

  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  app.use((req, res, next) => {
    logger.info('REQUEST', { method: req.method, path: req.path, correlationId: req.correlationId });
    next();
  });

  app.get('/health', (req, res) => {
    res.json({
      status: 'UP',
      service: 'payment-service',
      circuitBreaker: circuitBreaker.getStats(),
      timestamp: new Date().toISOString(),
    });
  });

  // ── POST /payments ────────────────────────────────────────────────────────
  app.post('/payments', async (req, res) => {
    const { accountId, amount, description, sagaId } = req.body;
    const idempotencyKey = req.headers['idempotency-key'];

    // ── Validação ───────────────────────────────────────────────────────────
    if (!accountId || !amount) {
      return res.status(400).json({ error: 'accountId e amount são obrigatórios' });
    }
    if (typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'amount deve ser número positivo' });
    }

    // ── Idempotência ────────────────────────────────────────────────────────
    // CONCEITO (Slide 13): Se o mesmo Idempotency-Key chegar duas vezes,
    //   retornamos o resultado original sem criar um novo pagamento.
    if (idempotencyKey) {
      const existing = db.findOne('payments', p => p.idempotencyKey === idempotencyKey);
      if (existing) {
        logger.info('IDEMPOTENT_PAYMENT', { idempotencyKey, paymentId: existing.id });
        return res.status(200).json({ ...existing, _idempotent: true });
      }
    }

    // ── Criar registro inicial ───────────────────────────────────────────────
    const payment = db.set('payments', uuidv4(), {
      accountId,
      amount,
      description: description || 'Pagamento',
      status: 'PENDING',
      sagaId: sagaId || uuidv4(),
      idempotencyKey: idempotencyKey || null,
      correlationId: req.correlationId,
      attempts: 0,
      externalTransactionId: null,
      errorMessage: null,
    });

    logger.info('PAYMENT_CREATED', { paymentId: payment.id, amount, accountId, correlationId: req.correlationId });

    // ── Processar assíncrono (não bloqueia a resposta) ───────────────────────
    setImmediate(() => processPayment(payment.id, req.correlationId, req.traceId));

    res.status(201).json({ ...payment, message: 'Pagamento em processamento' });
  });

  // ── Lógica de processamento ───────────────────────────────────────────────
  async function processPayment(paymentId, correlationId, traceId) {
    const payment = db.get('payments', paymentId);
    if (!payment) return;

    db.update('payments', paymentId, { status: 'PROCESSING', attempts: payment.attempts + 1 });

    try {
      // Chama banco externo com circuit breaker
      const bankResponse = await circuitBreaker.execute(() =>
        httpPost(`${externalBankUrl}/payments`, {
          amount: payment.amount,
          reference: payment.id,
          description: payment.description,
        }, {
          'X-Correlation-ID': correlationId,
          'X-Trace-ID': traceId,
          'X-Idempotency-Key': payment.idempotencyKey || payment.id,
        })
      );

      logger.info('BANK_RESPONSE', { paymentId, status: bankResponse.status, correlationId });

      if (bankResponse.status === 200 && bankResponse.body.status === 'APPROVED') {
        db.update('payments', paymentId, {
          status: 'APPROVED',
          externalTransactionId: bankResponse.body.transactionId,
        });

        if (bus) {
          await bus.publish('PaymentApproved', {
            paymentId,
            accountId: payment.accountId,
            amount: payment.amount,
            sagaId: payment.sagaId,
            externalTransactionId: bankResponse.body.transactionId,
          }, { 'x-correlation-id': correlationId, 'x-trace-id': traceId });
        }

      } else if (bankResponse.status === 402 || (bankResponse.body && bankResponse.body.status === 'DECLINED')) {
        db.update('payments', paymentId, { status: 'DECLINED', errorMessage: 'Declined by bank' });

        if (bus) {
          await bus.publish('PaymentDeclined', {
            paymentId,
            accountId: payment.accountId,
            amount: payment.amount,
            sagaId: payment.sagaId,
            reason: 'DECLINED_BY_BANK',
          }, { 'x-correlation-id': correlationId });
        }

      } else {
        throw new Error(`Resposta inesperada do banco: ${bankResponse.status}`);
      }

    } catch (err) {
      const isChaos = err.code === 'CIRCUIT_OPEN' || err.code === 'ETIMEDOUT';
      logger.error('PAYMENT_FAILED', {
        paymentId,
        error: err.message || err.code || 'Erro desconhecido ao chamar o banco externo',
        code: err.code || 'UNKNOWN_ERROR',
        correlationId,
      });

      db.update('payments', paymentId, {
        status: isChaos ? 'PENDING_RETRY' : 'FAILED',
        errorMessage: err.message,
      });

      if (bus) {
        await bus.publish('PaymentFailed', {
          paymentId,
          accountId: payment.accountId,
          amount: payment.amount,
          sagaId: payment.sagaId,
          reason: err.code || 'UNKNOWN_ERROR',
        }, { 'x-correlation-id': correlationId });
      }
    }
  }

  // ── GET /payments/:id ─────────────────────────────────────────────────────
  app.get('/payments/:id', (req, res) => {
    const payment = db.get('payments', req.params.id);
    if (!payment) return res.status(404).json({ error: 'Pagamento não encontrado' });
    res.json(payment);
  });

  // ── GET /payments ─────────────────────────────────────────────────────────
  app.get('/payments', (req, res) => {
    const { accountId, status } = req.query;
    let payments = db.list('payments');
    if (accountId) payments = payments.filter(p => p.accountId === accountId);
    if (status)    payments = payments.filter(p => p.status === status);
    res.json({ payments, total: payments.length });
  });

  // ── Circuit Breaker stats ─────────────────────────────────────────────────
  app.get('/circuit-breaker', (req, res) => {
    res.json(circuitBreaker.getStats());
  });

  app.use((err, req, res, next) => {
    logger.error('UNHANDLED_ERROR', { message: err.message });
    res.status(500).json({ error: 'Erro interno' });
  });

  // Expõe internos para testes
  app._circuitBreaker = circuitBreaker;
  app._processPayment = processPayment;
  app._db = db;

  return app;
}

if (require.main === module) {
  const { globalBus } = require('../../shared/event-bus');
  const app = createApp({ bus: globalBus });
  app.listen(PORT, () => console.log(`[payment-service] porta ${PORT} | banco externo: ${EXTERNAL_BANK_URL}`));
}

module.exports = { createApp, createCircuitBreaker };
