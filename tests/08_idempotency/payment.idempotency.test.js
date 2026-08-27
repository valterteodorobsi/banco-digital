/**
 * tests/08_idempotency/payment.idempotency.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 13 — Idempotência
 *
 * CONCEITO:
 *   Uma operação idempotente produz o MESMO resultado quando executada
 *   N vezes com os mesmos parâmetros. Sem efeitos colaterais extras.
 *
 *   CRUCIAL em microsserviços porque:
 *   - Redes falham → cliente faz retry → pode processar 2x!
 *   - Kafka pode entregar duplicado (at-least-once delivery)
 *   - API Gateway pode fazer retry em timeout
 *
 * MECANISMO:
 *   Cliente envia Idempotency-Key: <uuid-unico> no header.
 *   Servidor guarda o resultado com essa key.
 *   Segunda chamada com a mesma key → retorna o resultado salvo.
 *   → 1 único pagamento, não importa quantas vezes o cliente tente.
 *
 * EXECUTAR:
 *   npm run test:idempotency
 */

'use strict';

const request = require('supertest');
const { createApp: createAccountApp }  = require('../../services/account-service/index');
const { createApp: createPaymentApp }  = require('../../services/payment-service/index');
const { createDb }       = require('../../shared/db');
const { createEventBus } = require('../../shared/event-bus');
const { v4: uuidv4 }     = require('uuid');

describe('🔑 IDEMPOTÊNCIA — Garantindo Operações Seguras de Retry', () => {

  // ── Idempotência em Reserva de Saldo ────────────────────────────────────────
  describe('Account Service — Reserva de Saldo', () => {
    let accountApp;
    let accountDb;
    let accountId;

    beforeEach(async () => {
      accountDb = createDb('idem-account');
      const bus = createEventBus();
      accountApp = createAccountApp({ db: accountDb, bus });

      const createRes = await request(accountApp)
        .post('/accounts')
        .send({ ownerId: 'idem-user', ownerName: 'Idempotent User', initialBalance: 1000 });
      accountId = createRes.body.id;
    });

    afterEach(() => accountDb.reset());

    test('reserva duplicada com mesmo Idempotency-Key deve retornar o mesmo resultado', async () => {
      const key = `idem-reserve-${uuidv4()}`;

      const res1 = await request(accountApp)
        .post(`/accounts/${accountId}/reserve`)
        .set('Idempotency-Key', key)
        .send({ amount: 150 });

      const res2 = await request(accountApp)
        .post(`/accounts/${accountId}/reserve`)
        .set('Idempotency-Key', key)
        .send({ amount: 150 });

      // Ambas retornam sucesso
      expect(res1.status).toBe(201);
      expect(res2.status).toBe(200);

      // Mesmo ID de reserva
      expect(res2.body.id).toBe(res1.body.id);
      expect(res2.body._idempotent).toBe(true);

      // Saldo reservado apenas UMA vez!
      const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
      expect(balance.body.reservedBalance).toBe(150); // não 300!
    });

    test('3 chamadas com mesmo key → saldo reservado 1 única vez', async () => {
      const key = `idem-triple-${uuidv4()}`;

      await Promise.all([
        request(accountApp).post(`/accounts/${accountId}/reserve`).set('Idempotency-Key', key).send({ amount: 200 }),
        request(accountApp).post(`/accounts/${accountId}/reserve`).set('Idempotency-Key', key).send({ amount: 200 }),
        request(accountApp).post(`/accounts/${accountId}/reserve`).set('Idempotency-Key', key).send({ amount: 200 }),
      ]);

      const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
      expect(balance.body.reservedBalance).toBe(200); // apenas 200, não 600!
    });

    test('chaves diferentes → reservas diferentes (não idempotente entre keys)', async () => {
      const key1 = `idem-diff-${uuidv4()}`;
      const key2 = `idem-diff-${uuidv4()}`;

      const res1 = await request(accountApp)
        .post(`/accounts/${accountId}/reserve`)
        .set('Idempotency-Key', key1)
        .send({ amount: 100 });

      const res2 = await request(accountApp)
        .post(`/accounts/${accountId}/reserve`)
        .set('Idempotency-Key', key2)
        .send({ amount: 100 });

      expect(res1.body.id).not.toBe(res2.body.id); // reservas diferentes!

      const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
      expect(balance.body.reservedBalance).toBe(200); // 100 + 100 (2 reservas legítimas)
    });
  });

  // ── Idempotência em Criação de Pagamento ─────────────────────────────────────
  describe('Payment Service — Criação de Pagamento', () => {
    let paymentApp;
    let paymentDb;

    beforeEach(() => {
      paymentDb = createDb('idem-payment');
      const bus = createEventBus();
      paymentApp = createPaymentApp({ db: paymentDb, bus, externalBankUrl: 'http://localhost:19998' });
    });

    afterEach(() => paymentDb.reset());

    test('POST /payments com mesmo Idempotency-Key → retorna pagamento original', async () => {
      const key  = `pay-idem-${uuidv4()}`;
      const body = { accountId: 'acc-001', amount: 500, description: 'Compra' };

      const res1 = await request(paymentApp)
        .post('/payments')
        .set('Idempotency-Key', key)
        .send(body);

      const res2 = await request(paymentApp)
        .post('/payments')
        .set('Idempotency-Key', key)
        .send(body);

      expect(res1.status).toBe(201);
      expect(res2.status).toBe(200);
      expect(res2.body._idempotent).toBe(true);
      expect(res2.body.id).toBe(res1.body.id);

      // Apenas 1 pagamento criado no banco
      const all = paymentDb.list('payments');
      expect(all).toHaveLength(1);
    });

    test('simula retry em rede: 5 chamadas simultâneas com mesmo key → 1 pagamento', async () => {
      const key  = `network-retry-${uuidv4()}`;
      const body = { accountId: 'acc-002', amount: 750 };

      // Simula 5 retries de rede ao mesmo tempo
      const responses = await Promise.all(
        Array(5).fill(null).map(() =>
          request(paymentApp).post('/payments').set('Idempotency-Key', key).send(body)
        )
      );

      const statuses = responses.map(r => r.status);
      const ids      = responses.map(r => r.body.id);

      // Todos retornam sucesso
      statuses.forEach(s => expect([200, 201]).toContain(s));

      // Todos têm o mesmo ID de pagamento
      const uniqueIds = [...new Set(ids)];
      expect(uniqueIds).toHaveLength(1);

      // Apenas 1 pagamento no banco
      expect(paymentDb.list('payments')).toHaveLength(1);
    });

    test('sem Idempotency-Key → cada chamada cria um pagamento diferente', async () => {
      // Sem key → não há idempotência → cada retry cria um novo pagamento (perigoso!)
      await request(paymentApp).post('/payments').send({ accountId: 'acc-003', amount: 100 });
      await request(paymentApp).post('/payments').send({ accountId: 'acc-003', amount: 100 });
      await request(paymentApp).post('/payments').send({ accountId: 'acc-003', amount: 100 });

      // 3 pagamentos criados → problema!
      const all = paymentDb.list('payments').filter(p => p.accountId === 'acc-003');
      expect(all).toHaveLength(3);

      // Este é o RISCO de não usar Idempotency-Key em microsserviços!
      // Ao fazer retry, você pode pagar 3x.
    });
  });

  // ── Idempotência em Liberação de Reserva (Compensação) ─────────────────────
  describe('Account Service — Release Idempotente (Saga Compensation)', () => {
    let accountApp;
    let accountDb;
    let accountId;
    let reservationId;

    beforeEach(async () => {
      accountDb = createDb('idem-release');
      accountApp = createAccountApp({ db: accountDb, bus: createEventBus() });

      const create = await request(accountApp)
        .post('/accounts')
        .send({ ownerId: 'release-user', ownerName: 'Release Test', initialBalance: 500 });
      accountId = create.body.id;

      const reserve = await request(accountApp)
        .post(`/accounts/${accountId}/reserve`)
        .send({ amount: 200 });
      reservationId = reserve.body.id;
    });

    afterEach(() => accountDb.reset());

    test('liberar a mesma reserva 2x deve ser idempotente', async () => {
      const res1 = await request(accountApp)
        .post(`/accounts/${accountId}/release`)
        .send({ reservationId });

      const res2 = await request(accountApp)
        .post(`/accounts/${accountId}/release`)
        .send({ reservationId });

      // Ambas retornam sucesso
      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(res2.body._idempotent).toBe(true);

      // Saldo liberado apenas UMA vez (não dobrou!)
      const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
      expect(balance.body.reservedBalance).toBe(0);
      expect(balance.body.availableBalance).toBe(500); // voltou ao original
    });
  });
});
