/**
 * tests/02_component/payment.api.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 5 — API Testing na Prática
 *
 * Testa o Payment Service em isolamento:
 *   - Status codes (201, 200, 400, 404)
 *   - Schema da resposta
 *   - Idempotência
 *   - Circuit Breaker
 */

'use strict';

const request = require('supertest');
const { createApp, createCircuitBreaker } = require('../../services/payment-service/index');
const { createDb } = require('../../shared/db');
const { createEventBus } = require('../../shared/event-bus');

describe('🔺 COMPONENT — Payment Service API', () => {
  let app;
  let db;
  let bus;

  beforeEach(() => {
    db  = createDb('test-payment');
    bus = createEventBus();
    // externalBankUrl aponta para nowhere — processPayment é assíncrono,
    // então só testamos a criação aqui
    app = createApp({ db, bus, externalBankUrl: 'http://localhost:19999' });
  });

  afterEach(() => {
    db.reset();
    bus.reset();
  });

  describe('POST /payments', () => {
    test('deve criar pagamento e retornar 201 com status PENDING', async () => {
      const res = await request(app)
        .post('/payments')
        .send({ accountId: 'acc-001', amount: 100, description: 'Compra online' });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        id:        expect.any(String),
        accountId: 'acc-001',
        amount:    100,
        status:    'PENDING',
      });
    });

    test('deve retornar 400 sem accountId', async () => {
      const res = await request(app).post('/payments').send({ amount: 100 });
      expect(res.status).toBe(400);
      expect(res.body.error).toBeTruthy();
    });

    test('deve retornar 400 para amount zero', async () => {
      const res = await request(app).post('/payments').send({ accountId: 'acc-1', amount: 0 });
      expect(res.status).toBe(400);
    });

    test('deve retornar 400 para amount negativo', async () => {
      const res = await request(app).post('/payments').send({ accountId: 'acc-1', amount: -50 });
      expect(res.status).toBe(400);
    });

    // ── IDEMPOTÊNCIA ────────────────────────────────────────────────────────
    // CONCEITO (Slide 13): mesma Idempotency-Key = mesmo resultado
    test('deve ser idempotente — mesma key retorna pagamento original', async () => {
      const key = 'unique-payment-key-001';
      const body = { accountId: 'acc-001', amount: 250 };

      const res1 = await request(app)
        .post('/payments')
        .set('Idempotency-Key', key)
        .send(body);

      const res2 = await request(app)
        .post('/payments')
        .set('Idempotency-Key', key)
        .send(body);

      expect(res1.status).toBe(201);
      expect(res2.status).toBe(200);
      expect(res2.body._idempotent).toBe(true);
      expect(res2.body.id).toBe(res1.body.id);    // Mesmo pagamento!

      // Só 1 pagamento criado no banco
      expect(db.list('payments')).toHaveLength(1);
    });

    test('propaga Correlation ID nos headers de resposta', async () => {
      const res = await request(app)
        .post('/payments')
        .set('X-Correlation-ID', 'corr-test-payment')
        .send({ accountId: 'acc-1', amount: 50 });

      expect(res.headers['x-correlation-id']).toBe('corr-test-payment');
    });
  });

  describe('GET /payments/:id', () => {
    test('deve retornar pagamento existente', async () => {
      const create = await request(app)
        .post('/payments')
        .send({ accountId: 'acc-1', amount: 100 });

      const res = await request(app).get(`/payments/${create.body.id}`);
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(create.body.id);
    });

    test('deve retornar 404 para pagamento inexistente', async () => {
      const res = await request(app).get('/payments/nao-existe');
      expect(res.status).toBe(404);
    });
  });

  describe('GET /payments (lista)', () => {
    test('deve filtrar por accountId', async () => {
      await request(app).post('/payments').send({ accountId: 'acc-A', amount: 10 });
      await request(app).post('/payments').send({ accountId: 'acc-B', amount: 20 });
      await request(app).post('/payments').send({ accountId: 'acc-A', amount: 30 });

      const res = await request(app).get('/payments?accountId=acc-A');
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(res.body.payments.every(p => p.accountId === 'acc-A')).toBe(true);
    });
  });

  describe('Circuit Breaker stats', () => {
    test('GET /circuit-breaker deve retornar estado do circuit breaker', async () => {
      const res = await request(app).get('/circuit-breaker');
      expect(res.status).toBe(200);
      expect(res.body.state).toBe('CLOSED');
      expect(res.body.failures).toBe(0);
    });
  });
});
