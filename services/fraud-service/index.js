/**
 * services/fraud-service/index.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Fraud Service — detecta padrões de fraude em tempo real.
 *
 * Escuta eventos de pagamento e analisa padrões suspeitos.
 * Pode "bloquear" uma conta se detectar fraude.
 */

'use strict';

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { createDb } = require('../../shared/db');
const { createLogger } = require('../../shared/logger');
const { correlationMiddleware } = require('../../shared/middleware/correlation');

const PORT = process.env.FRAUD_PORT || 3005;

const FRAUD_AMOUNT_THRESHOLD = 10000;
const FRAUD_VELOCITY_THRESHOLD = 5; // transações por conta em 60s

function detectFraud(payment, recentPayments) {
  const signals = [];

  // Sinal 1: valor muito alto
  if (payment.amount >= FRAUD_AMOUNT_THRESHOLD) {
    signals.push({ type: 'HIGH_AMOUNT', severity: 'HIGH', value: payment.amount });
  }

  // Sinal 2: muitas transações recentes (velocity check)
  if (recentPayments.length >= FRAUD_VELOCITY_THRESHOLD) {
    signals.push({ type: 'HIGH_VELOCITY', severity: 'MEDIUM', count: recentPayments.length });
  }

  // Sinal 3: valores fracionados suspeitos (churning)
  const isFractioned = recentPayments.some(p =>
    Math.abs(p.amount - payment.amount) < 1 && p.amount !== payment.amount
  );
  if (isFractioned) {
    signals.push({ type: 'FRACTIONED_AMOUNTS', severity: 'MEDIUM' });
  }

  const isFraud = signals.some(s => s.severity === 'HIGH') ||
                  signals.filter(s => s.severity === 'MEDIUM').length >= 2;

  return { isFraud, signals, riskLevel: isFraud ? 'HIGH' : signals.length > 0 ? 'MEDIUM' : 'LOW' };
}

function createApp(deps = {}) {
  const db     = deps.db     || createDb('fraud-service');
  const logger = deps.logger || createLogger('fraud-service');
  const bus    = deps.bus    || null;

  if (bus) {
    bus.subscribe('PaymentApproved', 'fraud-service', async (payload, headers) => {
      const recentPayments = db.find('fraud-checks', f =>
        f.accountId === payload.accountId &&
        (Date.now() - new Date(f._createdAt).getTime()) < 60000
      );

      const result = detectFraud(payload, recentPayments);

      const check = db.set('fraud-checks', uuidv4(), {
        paymentId: payload.paymentId,
        accountId: payload.accountId,
        amount: payload.amount,
        ...result,
        correlationId: headers['x-correlation-id'],
      });

      if (result.isFraud) {
        logger.warn('FRAUD_DETECTED', { paymentId: payload.paymentId, signals: result.signals });
        if (bus) {
          await bus.publish('FraudDetected', {
            paymentId: payload.paymentId,
            accountId: payload.accountId,
            signals: result.signals,
          }, headers);
        }
      }
    });
  }

  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  app.get('/health', (req, res) => res.json({ status: 'UP', service: 'fraud-service' }));

  app.post('/fraud/check', (req, res) => {
    const { payment, recentPayments = [] } = req.body;
    if (!payment || !payment.amount) {
      return res.status(400).json({ error: 'payment.amount é obrigatório' });
    }
    const result = detectFraud(payment, recentPayments);
    res.json(result);
  });

  app.get('/fraud/checks', (req, res) => {
    const { accountId } = req.query;
    let checks = db.list('fraud-checks');
    if (accountId) checks = checks.filter(c => c.accountId === accountId);
    res.json({ checks, total: checks.length });
  });

  app._detectFraud = detectFraud;
  app._db = db;
  return app;
}

if (require.main === module) {
  const { globalBus } = require('../../shared/event-bus');
  const app = createApp({ bus: globalBus });
  app.listen(PORT, () => console.log(`[fraud-service] porta ${PORT}`));
}

module.exports = { createApp, detectFraud };
