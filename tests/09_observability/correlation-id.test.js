/**
 * tests/09_observability/correlation-id.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 13 — Observabilidade para QA
 *
 * CONCEITO:
 *   O Correlation ID é o "fio de Ariadne" dos microsserviços.
 *   Uma requisição que passa por 5 serviços deve ter o MESMO correlation ID
 *   em todos os logs → permite rastrear toda a jornada.
 *
 *   Sem correlation ID, investigar um incidente em microsserviços é
 *   como procurar uma agulha num palheiro de logs.
 *
 * O QUE TESTAMOS:
 *   1. Gateway injeta X-Correlation-ID em requests sem esse header
 *   2. X-Correlation-ID é propagado nos headers de resposta
 *   3. Cada serviço retorna o correlation ID nos headers
 *   4. Events publicados no EventBus carregam o correlation ID
 *
 * EXECUTAR:
 *   npm run test:observability
 */

'use strict';

const request = require('supertest');
const { createApp: createAccountApp }      = require('../../services/account-service/index');
const { createApp: createNotificationApp } = require('../../services/notification-service/index');
const { createDb }       = require('../../shared/db');
const { createEventBus } = require('../../shared/event-bus');

describe('🔍 OBSERVABILIDADE — Correlation ID e Rastreabilidade', () => {
  let accountApp;
  let accountDb;
  let bus;

  beforeEach(() => {
    bus = createEventBus();
    accountDb = createDb('observability-test');
    accountApp = createAccountApp({ db: accountDb, bus });
  });

  afterEach(() => {
    accountDb.reset();
    bus.reset();
  });

  // ── Propagação de Correlation ID ────────────────────────────────────────────
  describe('Propagação de X-Correlation-ID', () => {
    test('serviço deve retornar X-Correlation-ID passado pelo cliente', async () => {
      const correlationId = 'corr-test-propagation-001';

      const res = await request(accountApp)
        .post('/accounts')
        .set('X-Correlation-ID', correlationId)
        .send({ ownerId: 'u1', ownerName: 'Teste' });

      expect(res.headers['x-correlation-id']).toBe(correlationId);
    });

    test('serviço deve gerar X-Correlation-ID quando não fornecido', async () => {
      const res = await request(accountApp)
        .post('/accounts')
        .send({ ownerId: 'u2', ownerName: 'Auto ID' });

      expect(res.headers['x-correlation-id']).toBeTruthy();
      expect(res.headers['x-correlation-id']).toMatch(/corr-/);
    });

    test('serviço deve retornar X-Trace-ID nos headers de resposta', async () => {
      const res = await request(accountApp)
        .get('/health');

      // Mesmo health check deve ter trace ID
      expect(res.headers['x-trace-id']).toBeTruthy();
    });

    test('serviço deve retornar X-Span-ID único por request', async () => {
      const [res1, res2] = await Promise.all([
        request(accountApp).get('/health'),
        request(accountApp).get('/health'),
      ]);

      // Cada request tem um span diferente (mas podem ter o mesmo trace)
      expect(res1.headers['x-span-id']).toBeTruthy();
      expect(res2.headers['x-span-id']).toBeTruthy();
      expect(res1.headers['x-span-id']).not.toBe(res2.headers['x-span-id']);
    });
  });

  // ── Propagação nos Eventos ──────────────────────────────────────────────────
  describe('Propagação do Correlation ID em Eventos Kafka', () => {
    test('evento publicado deve carregar o correlation ID da request original', async () => {
      const correlationId = 'corr-event-trace-001';

      await request(accountApp)
        .post('/accounts')
        .set('X-Correlation-ID', correlationId)
        .send({ ownerId: 'u3', ownerName: 'Event Trace' });

      await new Promise(r => setTimeout(r, 100));

      // O evento publicado deve ter o correlation ID
      const events = bus.getPublished('AccountCreated');
      expect(events).toHaveLength(1);
      expect(events[0].headers['x-correlation-id']).toBe(correlationId);
    });

    test('deve ser possível rastrear toda a jornada pelo correlation ID', async () => {
      const correlationId = 'corr-journey-001';
      const notifDb = createDb('notif-observ');
      const notifApp = createNotificationApp({ db: notifDb, bus });

      // 1. Request entra com correlation ID
      const createRes = await request(accountApp)
        .post('/accounts')
        .set('X-Correlation-ID', correlationId)
        .send({ ownerId: 'u4', ownerName: 'Journey' });

      // 2. Account retorna com mesmo correlation ID
      expect(createRes.headers['x-correlation-id']).toBe(correlationId);
      const accountId = createRes.body.id;

      await new Promise(r => setTimeout(r, 100));

      // 3. Notification Service recebeu o evento COM O MESMO correlation ID
      const notifs = await request(notifApp).get(`/notifications?accountId=${accountId}`);
      expect(notifs.body.notifications[0].correlationId).toBe(correlationId);

      // 4. Rastreamos a jornada completa: Request → Account → EventBus → Notification
      // Todos têm o mesmo correlation ID = fácil de filtrar nos logs!
      notifDb.reset();
    });
  });

  // ── Cenário de Investigação de Incidente ────────────────────────────────────
  // SLIDE 13: Exercício — Pedidos presos em PROCESSING
  describe('🔬 Investigação de Incidente', () => {
    test('simula Kafka lag e verifica que eventos são detectados', async () => {
      const received = [];
      bus.subscribe('AccountCreated', 'investigator', async (payload) => {
        received.push({ ...payload, receivedAt: Date.now() });
      });

      // Simula lag de 200ms no Kafka
      bus.setLag(200);
      const publishedAt = Date.now();

      await request(accountApp)
        .post('/accounts')
        .send({ ownerId: 'u5', ownerName: 'Lag Test' });

      await new Promise(r => setTimeout(r, 500));
      bus.clearLag();

      expect(received).toHaveLength(1);
      const lag = received[0].receivedAt - publishedAt;
      // Lag deve ser pelo menos 200ms (simulate Kafka consumer lag)
      expect(lag).toBeGreaterThanOrEqual(150);

      // Em produção: isso apareceria como "consumer lag" no Grafana/CloudWatch
      console.log(`[Observabilidade] Consumer lag simulado: ${lag}ms`);
    });

    test('deve identificar eventos não consumidos (DLQ)', async () => {
      // Simula consumer com falha (DB cheio, timeout, etc.)
      bus.subscribe('TestIncident', 'broken-consumer', async () => {
        throw new Error('DB pool esgotado'); // ← isso vai para a DLQ
      });

      await bus.publish('TestIncident', { orderId: 'order-stuck-001' });
      await new Promise(r => setTimeout(r, 500));

      const dlq = bus.getDLQ();
      expect(dlq).toHaveLength(1);

      // Em produção: métrica "kafka.dlq.messages" aumenta
      // QA alerta: "Pedidos presos em PROCESSING" → consumer com erro → DB pool?
      console.log('[Incidente] Mensagem na DLQ:', dlq[0]);
    });
  });
});
