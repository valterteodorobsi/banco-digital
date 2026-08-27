/**
 * services/account-service/index.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Account Service — gerencia contas bancárias e saldos.
 *
 * ENDPOINTS:
 *   POST   /accounts              → Cria conta
 *   GET    /accounts/:id          → Busca conta
 *   GET    /accounts/:id/balance  → Consulta saldo
 *   POST   /accounts/:id/reserve  → Reserva saldo (parte da Saga)
 *   POST   /accounts/:id/release  → Libera reserva (compensação)
 *   POST   /accounts/:id/debit    → Debita saldo confirmado
 *   GET    /health                → Health check
 *
 * SAGA PATTERN (Slide 10):
 *   reserve() → parte do caminho feliz da Saga
 *   release() → transação compensatória se pagamento falhar
 *
 * IDEMPOTÊNCIA (Slide 13):
 *   reserve e debit aceitam Idempotency-Key para evitar duplicatas
 */

'use strict';

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { createDb } = require('../../shared/db');
const { createLogger } = require('../../shared/logger');
const { correlationMiddleware } = require('../../shared/middleware/correlation');

const PORT = process.env.ACCOUNT_PORT || 3001;

function createApp(deps = {}) {
  const db     = deps.db     || createDb('account-service');
  const logger = deps.logger || createLogger('account-service');
  const bus    = deps.bus    || null;

  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  // ── Logging de todas as requests ──────────────────────────────────────────
  app.use((req, res, next) => {
    logger.info('REQUEST', {
      method: req.method,
      path: req.path,
      correlationId: req.correlationId,
      traceId: req.traceId,
    });
    next();
  });

  // ── Health Check ──────────────────────────────────────────────────────────
  app.get('/health', (req, res) => {
    res.json({ status: 'UP', service: 'account-service', timestamp: new Date().toISOString() });
  });

  // ── POST /accounts ────────────────────────────────────────────────────────
  app.post('/accounts', (req, res) => {
    const { ownerId, ownerName, initialBalance = 0, creditLimit = 1000 } = req.body;

    if (!ownerId || !ownerName) {
      return res.status(400).json({ error: 'ownerId e ownerName são obrigatórios' });
    }

    if (typeof initialBalance !== 'number' || initialBalance < 0) {
      return res.status(400).json({ error: 'initialBalance deve ser número não negativo' });
    }

    const existing = db.findOne('accounts', a => a.ownerId === ownerId);
    if (existing) {
      return res.status(409).json({ error: 'Conta já existe para este ownerId', accountId: existing.id });
    }

    const account = db.set('accounts', uuidv4(), {
      ownerId,
      ownerName,
      balance: initialBalance,
      reservedBalance: 0,
      creditLimit,
      status: 'ACTIVE',
      transactions: [],
    });

    logger.info('ACCOUNT_CREATED', { accountId: account.id, ownerId, correlationId: req.correlationId });

    if (bus) {
      bus.publish('AccountCreated', { accountId: account.id, ownerId }, {
        'x-correlation-id': req.correlationId,
        'x-trace-id': req.traceId,
      });
    }

    res.status(201).json(account);
  });

  // ── GET /accounts/:id ─────────────────────────────────────────────────────
  app.get('/accounts/:id', (req, res) => {
    const account = db.get('accounts', req.params.id);
    if (!account) return res.status(404).json({ error: 'Conta não encontrada' });
    res.json(account);
  });

  // ── GET /accounts/:id/balance ─────────────────────────────────────────────
  app.get('/accounts/:id/balance', (req, res) => {
    const account = db.get('accounts', req.params.id);
    if (!account) return res.status(404).json({ error: 'Conta não encontrada' });

    res.json({
      accountId: account.id,
      balance: account.balance,
      reservedBalance: account.reservedBalance,
      availableBalance: account.balance - account.reservedBalance,
      creditLimit: account.creditLimit,
    });
  });

  // ── POST /accounts/:id/reserve ────────────────────────────────────────────
  // SAGA: Step 1 — Reservar saldo antes de processar pagamento
  // IDEMPOTÊNCIA: aceita Idempotency-Key para evitar dupla reserva
  app.post('/accounts/:id/reserve', (req, res) => {
    const { amount, reason, sagaId } = req.body;
    const idempotencyKey = req.headers['idempotency-key'];

    if (!amount || typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'amount deve ser número positivo' });
    }

    // Idempotência: se já processou esta reserva com o mesmo key, retornar resultado anterior
    if (idempotencyKey) {
      const existing = db.findOne('reservations', r => r.idempotencyKey === idempotencyKey);
      if (existing) {
        logger.info('IDEMPOTENT_RESERVE', { idempotencyKey, existing: existing.id });
        return res.status(200).json({ ...existing, _idempotent: true });
      }
    }

    const account = db.get('accounts', req.params.id);
    if (!account) return res.status(404).json({ error: 'Conta não encontrada' });
    if (account.status !== 'ACTIVE') return res.status(422).json({ error: 'Conta inativa' });

    const available = account.balance - account.reservedBalance;
    if (amount > available) {
      return res.status(422).json({
        error: 'Saldo insuficiente',
        available,
        requested: amount,
      });
    }

    db.update('accounts', account.id, {
      reservedBalance: account.reservedBalance + amount,
    });

    const reservation = db.set('reservations', uuidv4(), {
      accountId: account.id,
      amount,
      reason: reason || 'PAYMENT',
      sagaId: sagaId || null,
      idempotencyKey: idempotencyKey || null,
      status: 'RESERVED',
    });

    logger.info('BALANCE_RESERVED', {
      accountId: account.id,
      amount,
      reservationId: reservation.id,
      correlationId: req.correlationId,
    });

    res.status(201).json(reservation);
  });

  // ── POST /accounts/:id/release ────────────────────────────────────────────
  // SAGA COMPENSATÓRIA: Libera reserva quando pagamento falha
  app.post('/accounts/:id/release', (req, res) => {
    const { reservationId } = req.body;

    const reservation = db.get('reservations', reservationId);
    if (!reservation) return res.status(404).json({ error: 'Reserva não encontrada' });
    if (reservation.accountId !== req.params.id) return res.status(400).json({ error: 'Reserva não pertence a esta conta' });
    if (reservation.status === 'RELEASED') {
      return res.status(200).json({ ...reservation, _idempotent: true });
    }

    const account = db.get('accounts', req.params.id);
    db.update('accounts', account.id, {
      reservedBalance: Math.max(0, account.reservedBalance - reservation.amount),
    });
    db.update('reservations', reservationId, { status: 'RELEASED' });

    logger.info('BALANCE_RELEASED', {
      accountId: account.id,
      reservationId,
      amount: reservation.amount,
      correlationId: req.correlationId,
    });

    if (bus) {
      bus.publish('BalanceReleased', {
        accountId: account.id,
        reservationId,
        amount: reservation.amount,
        sagaId: reservation.sagaId,
      }, { 'x-correlation-id': req.correlationId });
    }

    res.json({ ...db.get('reservations', reservationId), message: 'Reserva liberada com sucesso' });
  });

  // ── POST /accounts/:id/debit ──────────────────────────────────────────────
  // SAGA: Confirma o débito após pagamento aprovado
  app.post('/accounts/:id/debit', (req, res) => {
    const { amount, reservationId, description } = req.body;
    const idempotencyKey = req.headers['idempotency-key'];

    if (idempotencyKey) {
      const existing = db.findOne('transactions', t => t.idempotencyKey === idempotencyKey);
      if (existing) {
        return res.status(200).json({ ...existing, _idempotent: true });
      }
    }

    const account = db.get('accounts', req.params.id);
    if (!account) return res.status(404).json({ error: 'Conta não encontrada' });

    const reservation = reservationId ? db.get('reservations', reservationId) : null;

    db.update('accounts', account.id, {
      balance: account.balance - amount,
      reservedBalance: reservation
        ? Math.max(0, account.reservedBalance - amount)
        : account.reservedBalance,
    });

    if (reservation) {
      db.update('reservations', reservationId, { status: 'DEBITED' });
    }

    const transaction = db.set('transactions', uuidv4(), {
      accountId: account.id,
      type: 'DEBIT',
      amount,
      description: description || 'Pagamento',
      reservationId: reservationId || null,
      idempotencyKey: idempotencyKey || null,
    });

    if (bus) {
      bus.publish('AccountDebited', {
        accountId: account.id,
        amount,
        transactionId: transaction.id,
      }, { 'x-correlation-id': req.correlationId });
    }

    res.status(201).json(transaction);
  });

  // ── Error handler ─────────────────────────────────────────────────────────
  app.use((err, req, res, next) => {
    logger.error('UNHANDLED_ERROR', { message: err.message, stack: err.stack });
    res.status(500).json({ error: 'Erro interno do servidor' });
  });

  return app;
}

// ── Inicialização (produção) ───────────────────────────────────────────────
if (require.main === module) {
  const { globalBus } = require('../../shared/event-bus');
  const app = createApp({ bus: globalBus });
  app.listen(PORT, () => {
    console.log(`[account-service] rodando na porta ${PORT}`);
  });
}

module.exports = { createApp };
