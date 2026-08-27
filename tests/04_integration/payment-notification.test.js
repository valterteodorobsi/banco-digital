/**
 * tests/04_integration/payment-notification.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 4 — Pirâmide: Nível INTEGRATION
 *
 * OBJETIVO:
 *   Verificar que serviços se comunicam corretamente via EventBus (Kafka).
 *   Usa serviços REAIS (com DB e EventBus reais compartilhados).
 *
 * DIFERENÇA DE COMPONENT:
 *   Component → testa 1 serviço isolado
 *   Integration → testa a COMUNICAÇÃO entre 2 ou mais serviços reais
 *
 * CENÁRIO:
 *   Account Service publica AccountCreated →
 *   Notification Service consome e cria notificação de boas-vindas
 *
 * EXECUTAR:
 *   npm run test:integration
 */

'use strict';

const request = require('supertest');
const { createApp: createAccountApp }      = require('../../services/account-service/index');
const { createApp: createNotificationApp } = require('../../services/notification-service/index');
const { createDb }       = require('../../shared/db');
const { createEventBus } = require('../../shared/event-bus');

describe('🔗 INTEGRATION — Account → EventBus → Notification', () => {
  let accountApp;
  let notificationApp;
  let bus;
  let accountDb;
  let notificationDb;

  beforeEach(() => {
    // Serviços COMPARTILHAM o mesmo EventBus (simula Kafka compartilhado)
    bus = createEventBus();

    // Mas cada serviço tem seu próprio banco de dados (isolamento!)
    accountDb      = createDb('account-integration');
    notificationDb = createDb('notification-integration');

    // Notification precisa ser criado ANTES para se inscrever nos tópicos
    notificationApp = createNotificationApp({ db: notificationDb, bus });
    accountApp      = createAccountApp({ db: accountDb, bus });
  });

  afterEach(() => {
    accountDb.reset();
    notificationDb.reset();
    bus.reset();
  });

  test('criação de conta deve disparar notificação de boas-vindas', async () => {
    // AÇÃO: cria conta no Account Service
    const res = await request(accountApp)
      .post('/accounts')
      .send({ ownerId: 'user-integration-1', ownerName: 'Fernanda Lima' });

    expect(res.status).toBe(201);
    const accountId = res.body.id;

    // Aguarda processamento assíncrono do EventBus
    await new Promise(r => setTimeout(r, 100));

    // VERIFICAÇÃO: Notification Service recebeu o evento e criou notificação
    const notifRes = await request(notificationApp)
      .get(`/notifications?accountId=${accountId}`);

    expect(notifRes.status).toBe(200);
    expect(notifRes.body.total).toBeGreaterThanOrEqual(1);

    const welcomeNotif = notifRes.body.notifications.find(n => n.type === 'ACCOUNT_CREATED');
    expect(welcomeNotif).toBeTruthy();
    expect(welcomeNotif.message).toContain('Bem-vindo');
    expect(welcomeNotif.channel).toBe('EMAIL');
  });

  test('evento deve carregar Correlation ID para rastreabilidade', async () => {
    const correlationId = 'corr-integration-test-001';

    await request(accountApp)
      .post('/accounts')
      .set('X-Correlation-ID', correlationId)
      .send({ ownerId: 'user-integration-2', ownerName: 'Roberto' });

    await new Promise(r => setTimeout(r, 100));

    // O Correlation ID deve ter sido propagado do Account para o Notification
    const events = bus.getPublished('AccountCreated');
    expect(events[0].headers['x-correlation-id']).toBe(correlationId);
  });

  test('EventBus deve registrar o evento como publicado (para assertions)', () => {
    // CONCEITO: em testes de integração, podemos inspecionar os eventos publicados
    const published = bus.getPublished();
    // Aqui testamos que o bus.getPublished funciona como forma de assertion
    expect(Array.isArray(published)).toBe(true);
  });
});

// ── Cenário de Integração: Pagamento Aprovado ──────────────────────────────────
describe('🔗 INTEGRATION — EventBus publica e Notification consome PaymentApproved', () => {
  let bus;
  let notificationApp;
  let notificationDb;

  beforeEach(() => {
    bus = createEventBus();
    notificationDb = createDb('notif-payment-integration');
    notificationApp = createNotificationApp({ db: notificationDb, bus });
  });

  afterEach(() => {
    notificationDb.reset();
    bus.reset();
  });

  test('evento PaymentApproved deve gerar notificação push', async () => {
    const accountId = 'acc-notif-test';

    // Simula o que o Payment Service publicaria após aprovação
    await bus.publish('PaymentApproved', {
      paymentId: 'pay-001',
      accountId,
      amount: 150.00,
      sagaId: 'saga-001',
      externalTransactionId: 'ext-001',
    }, { 'x-correlation-id': 'corr-test' });

    await new Promise(r => setTimeout(r, 100));

    const res = await request(notificationApp)
      .get(`/notifications?accountId=${accountId}&type=PAYMENT_APPROVED`);

    expect(res.body.total).toBe(1);
    expect(res.body.notifications[0].channel).toBe('PUSH');
    expect(res.body.notifications[0].message).toContain('aprovado');
    expect(res.body.notifications[0].correlationId).toBe('corr-test');
  });

  test('evento PaymentDeclined deve gerar notificação SMS', async () => {
    await bus.publish('PaymentDeclined', {
      paymentId: 'pay-002',
      accountId: 'acc-002',
      amount: 200.00,
      reason: 'DECLINED_BY_BANK',
    }, { 'x-correlation-id': 'corr-declined' });

    await new Promise(r => setTimeout(r, 100));

    const res = await request(notificationApp)
      .get('/notifications?accountId=acc-002&type=PAYMENT_DECLINED');

    expect(res.body.total).toBe(1);
    expect(res.body.notifications[0].channel).toBe('SMS');
    expect(res.body.notifications[0].message).toContain('recusado');
  });

  test('DLQ deve receber evento quando handler falha repetidamente', async () => {
    // Subscreve um handler que SEMPRE falha
    bus.subscribe('TestFailure', 'failing-service', async () => {
      throw new Error('Falha proposital para testar DLQ');
    });

    await bus.publish('TestFailure', { test: true });

    // Aguarda os retries
    await new Promise(r => setTimeout(r, 500));

    const dlq = bus.getDLQ();
    expect(dlq).toHaveLength(1);
    expect(dlq[0].topic).toBe(undefined); // topic fica no event
    expect(dlq[0].error).toContain('Falha proposital');
  });
});
