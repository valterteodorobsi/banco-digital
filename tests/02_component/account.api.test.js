/**
 * tests/02_component/account.api.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 4-5 — Pirâmide: Nível COMPONENT / API
 *
 * OBJETIVO:
 *   Testar o Account Service em isolamento, sem dependências reais.
 *   Valida: status codes, schemas, campos, autenticação, erros.
 *
 * FERRAMENTAS:
 *   supertest → faz chamadas HTTP direto no Express sem abrir porta de rede.
 *
 * DIFERENÇA DE UNIT:
 *   Unit → lógica pura (função → resultado)
 *   Component → comportamento HTTP do serviço inteiro (endpoint → resposta)
 *
 * EXECUTAR:
 *   npm run test:component
 */

'use strict';

const request = require('supertest');
const { createApp } = require('../../services/account-service/index');
const { createDb }  = require('../../shared/db');
const { createEventBus } = require('../../shared/event-bus');

describe('🔺 COMPONENT — Account Service API', () => {
  let app;
  let db;
  let bus;

  // Cria um app fresco com DB e EventBus limpos antes de cada teste
  // CONCEITO: isolamento de estado entre testes
  beforeEach(() => {
    db  = createDb('test-account');
    bus = createEventBus();
    app = createApp({ db, bus });
  });

  afterEach(() => {
    db.reset();
    bus.reset();
  });

  // ── Health Check ────────────────────────────────────────────────────────────
  describe('GET /health', () => {
    test('deve retornar 200 com status UP', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('UP');
      expect(res.body.service).toBe('account-service');
    });
  });

  // ── POST /accounts ──────────────────────────────────────────────────────────
  describe('POST /accounts', () => {
    test('deve criar conta com campos corretos', async () => {
      const res = await request(app)
        .post('/accounts')
        .send({ ownerId: 'user-001', ownerName: 'João Silva', initialBalance: 1000 });

      expect(res.status).toBe(201);
      // ── Schema Validation ─────────────────────────────────────────────────
      expect(res.body).toMatchObject({
        id:            expect.any(String),
        ownerId:       'user-001',
        ownerName:     'João Silva',
        balance:       1000,
        reservedBalance: 0,
        status:        'ACTIVE',
      });
      expect(res.body.id).toBeTruthy();
    });

    test('deve retornar 400 quando falta ownerId', async () => {
      const res = await request(app)
        .post('/accounts')
        .send({ ownerName: 'João' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBeTruthy();
    });

    test('deve retornar 400 para initialBalance negativo', async () => {
      const res = await request(app)
        .post('/accounts')
        .send({ ownerId: 'u1', ownerName: 'Test', initialBalance: -100 });

      expect(res.status).toBe(400);
    });

    test('deve retornar 409 ao criar conta duplicada para o mesmo owner', async () => {
      await request(app).post('/accounts').send({ ownerId: 'u1', ownerName: 'Test' });
      const res = await request(app).post('/accounts').send({ ownerId: 'u1', ownerName: 'Test2' });

      expect(res.status).toBe(409);
      expect(res.body.error).toContain('já existe');
    });

    test('deve propagar Correlation ID na resposta', async () => {
      const res = await request(app)
        .post('/accounts')
        .set('X-Correlation-ID', 'test-corr-123')
        .send({ ownerId: 'u2', ownerName: 'Maria' });

      expect(res.headers['x-correlation-id']).toBe('test-corr-123');
    });

    test('deve publicar evento AccountCreated no EventBus', async () => {
      await request(app)
        .post('/accounts')
        .send({ ownerId: 'u3', ownerName: 'Carlos' });

      // CONCEITO (Integration): verificar que o serviço publica eventos corretos
      const events = bus.getPublished('AccountCreated');
      expect(events).toHaveLength(1);
      expect(events[0].payload.ownerId).toBe('u3');
    });
  });

  // ── GET /accounts/:id ────────────────────────────────────────────────────────
  describe('GET /accounts/:id', () => {
    test('deve retornar conta existente', async () => {
      const create = await request(app)
        .post('/accounts')
        .send({ ownerId: 'u4', ownerName: 'Ana' });

      const res = await request(app).get(`/accounts/${create.body.id}`);
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(create.body.id);
    });

    test('deve retornar 404 para conta inexistente', async () => {
      const res = await request(app).get('/accounts/nao-existe-id');
      expect(res.status).toBe(404);
      expect(res.body.error).toBeTruthy();
    });
  });

  // ── POST /accounts/:id/reserve ────────────────────────────────────────────────
  describe('POST /accounts/:id/reserve (Saga Step 1)', () => {
    let accountId;

    beforeEach(async () => {
      const res = await request(app)
        .post('/accounts')
        .send({ ownerId: 'u5', ownerName: 'Pedro', initialBalance: 500 });
      accountId = res.body.id;
    });

    test('deve reservar saldo disponível com sucesso', async () => {
      const res = await request(app)
        .post(`/accounts/${accountId}/reserve`)
        .send({ amount: 200, reason: 'PAYMENT' });

      expect(res.status).toBe(201);
      expect(res.body.status).toBe('RESERVED');
      expect(res.body.amount).toBe(200);
    });

    test('deve retornar 422 para saldo insuficiente', async () => {
      const res = await request(app)
        .post(`/accounts/${accountId}/reserve`)
        .send({ amount: 600 }); // mais do que os 500 disponíveis

      expect(res.status).toBe(422);
      expect(res.body.error).toContain('Saldo insuficiente');
      expect(res.body.available).toBe(500);
      expect(res.body.requested).toBe(600);
    });

    test('deve ser idempotente com mesmo Idempotency-Key', async () => {
      const key = 'idem-key-saga-001';

      const res1 = await request(app)
        .post(`/accounts/${accountId}/reserve`)
        .set('Idempotency-Key', key)
        .send({ amount: 100 });

      const res2 = await request(app)
        .post(`/accounts/${accountId}/reserve`)
        .set('Idempotency-Key', key)
        .send({ amount: 100 }); // mesma chamada

      expect(res1.status).toBe(201);
      expect(res2.status).toBe(200);
      expect(res2.body._idempotent).toBe(true);
      expect(res2.body.id).toBe(res1.body.id); // mesmo ID

      // O saldo só foi reservado UMA VEZ
      const balanceRes = await request(app).get(`/accounts/${accountId}/balance`);
      expect(balanceRes.body.reservedBalance).toBe(100); // não 200
    });
  });

  // ── POST /accounts/:id/release (Compensação Saga) ──────────────────────────
  describe('POST /accounts/:id/release (Saga Compensation)', () => {
    test('deve liberar reserva e restaurar saldo disponível', async () => {
      const createRes = await request(app)
        .post('/accounts')
        .send({ ownerId: 'u6', ownerName: 'Lucia', initialBalance: 1000 });
      const accountId = createRes.body.id;

      const reserveRes = await request(app)
        .post(`/accounts/${accountId}/reserve`)
        .send({ amount: 300 });
      const reservationId = reserveRes.body.id;

      // Libera a reserva (transação compensatória)
      const releaseRes = await request(app)
        .post(`/accounts/${accountId}/release`)
        .send({ reservationId });

      expect(releaseRes.status).toBe(200);

      // Verifica que o saldo voltou ao disponível
      const balance = await request(app).get(`/accounts/${accountId}/balance`);
      expect(balance.body.reservedBalance).toBe(0);
      expect(balance.body.availableBalance).toBe(1000);
    });
  });
});
