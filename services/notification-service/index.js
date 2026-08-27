/**
 * services/notification-service/index.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Notification Service — recebe eventos Kafka e "envia" notificações.
 *
 * CONCEITO DO TREINAMENTO (Integration Tests — Slide 4):
 *   Este serviço NÃO expõe HTTP para criar notificações — só consome eventos.
 *   O teste de integração valida que:
 *     1. Payment publica PaymentApproved no EventBus
 *     2. Notification consome e cria a notificação
 *   Isso verifica a COMUNICAÇÃO entre serviços via eventos.
 */

'use strict';

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { createDb } = require('../../shared/db');
const { createLogger } = require('../../shared/logger');
const { correlationMiddleware } = require('../../shared/middleware/correlation');

const PORT = process.env.NOTIFICATION_PORT || 3004;

function createApp(deps = {}) {
  const db     = deps.db     || createDb('notification-service');
  const logger = deps.logger || createLogger('notification-service');
  const bus    = deps.bus    || null;

  // ── Inscreve nos tópicos Kafka ──────────────────────────────────────────────
  if (bus) {
    // PaymentApproved → notificação de sucesso
    bus.subscribe('PaymentApproved', 'notification-service', async (payload, headers) => {
      const notification = db.set('notifications', uuidv4(), {
        type: 'PAYMENT_APPROVED',
        accountId: payload.accountId,
        paymentId: payload.paymentId,
        amount: payload.amount,
        message: `✅ Pagamento de R$ ${payload.amount.toFixed(2)} aprovado com sucesso!`,
        channel: 'PUSH',
        status: 'SENT',
        correlationId: headers['x-correlation-id'],
      });
      logger.info('NOTIFICATION_SENT', { type: 'PAYMENT_APPROVED', notificationId: notification.id });
    });

    // PaymentDeclined → notificação de recusa
    bus.subscribe('PaymentDeclined', 'notification-service', async (payload, headers) => {
      const notification = db.set('notifications', uuidv4(), {
        type: 'PAYMENT_DECLINED',
        accountId: payload.accountId,
        paymentId: payload.paymentId,
        amount: payload.amount,
        message: `❌ Pagamento de R$ ${payload.amount.toFixed(2)} recusado. Verifique seu saldo.`,
        channel: 'SMS',
        status: 'SENT',
        correlationId: headers['x-correlation-id'],
      });
      logger.info('NOTIFICATION_SENT', { type: 'PAYMENT_DECLINED', notificationId: notification.id });
    });

    // PaymentFailed → alerta interno
    bus.subscribe('PaymentFailed', 'notification-service', async (payload, headers) => {
      db.set('notifications', uuidv4(), {
        type: 'PAYMENT_FAILED',
        accountId: payload.accountId,
        paymentId: payload.paymentId,
        amount: payload.amount,
        message: `⚠️ Falha no processamento: ${payload.reason}`,
        channel: 'EMAIL',
        status: 'SENT',
        correlationId: headers['x-correlation-id'],
      });
    });

    // AccountCreated → boas-vindas
    bus.subscribe('AccountCreated', 'notification-service', async (payload, headers) => {
      db.set('notifications', uuidv4(), {
        type: 'ACCOUNT_CREATED',
        accountId: payload.accountId,
        message: '🎉 Bem-vindo ao Banco Digital! Sua conta foi criada com sucesso.',
        channel: 'EMAIL',
        status: 'SENT',
        correlationId: headers['x-correlation-id'],
      });
    });
  }

  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  app.get('/health', (req, res) => {
    res.json({ status: 'UP', service: 'notification-service' });
  });

  // ── GET /notifications ────────────────────────────────────────────────────
  app.get('/notifications', (req, res) => {
    const { accountId, type } = req.query;
    let notifications = db.list('notifications');
    if (accountId) notifications = notifications.filter(n => n.accountId === accountId);
    if (type)      notifications = notifications.filter(n => n.type === type);
    res.json({ notifications, total: notifications.length });
  });

  // ── GET /notifications/:id ────────────────────────────────────────────────
  app.get('/notifications/:id', (req, res) => {
    const n = db.get('notifications', req.params.id);
    if (!n) return res.status(404).json({ error: 'Notificação não encontrada' });
    res.json(n);
  });

  app._db = db;
  return app;
}

if (require.main === module) {
  const { globalBus } = require('../../shared/event-bus');
  const app = createApp({ bus: globalBus });
  app.listen(PORT, () => console.log(`[notification-service] porta ${PORT}`));
}

module.exports = { createApp };
