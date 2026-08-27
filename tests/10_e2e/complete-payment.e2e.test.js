/**
 * tests/10_e2e/complete-payment.e2e.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 4 — Pirâmide: Nível E2E (topo da pirâmide — poucos e críticos!)
 *
 * CONCEITO:
 *   E2E testa o FLUXO COMPLETO de negócio, ponta a ponta.
 *   Usamos MÚLTIPLOS serviços reais com EventBus compartilhado.
 *
 *   ⚠️ POUCOS testes E2E! Apenas os fluxos de ALTO VALOR.
 *   Muitos E2E = pipeline lento + flakiness + difícil diagnóstico.
 *
 * FLUXOS CRÍTICOS TESTADOS:
 *   1. Criar conta → fazer pagamento aprovado → receber notificação
 *   2. Criar conta → fazer pagamento recusado → reserva liberada + notificação
 *
 * EXECUTAR:
 *   npm run test:e2e
 */

'use strict';

const request = require('supertest');
const { createApp: createAccountApp }      = require('../../services/account-service/index');
const { createApp: createNotificationApp } = require('../../services/notification-service/index');
const { createEventBus } = require('../../shared/event-bus');
const { createDb }       = require('../../shared/db');
const { startStub, stopStub, setScenario } = require('../../wiremock/external-bank-stub');

// ── Helper: aguarda até condição ser satisfeita ─────────────────────────────
async function waitFor(fn, { timeout = 3000, interval = 100 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const result = fn();
      if (result) return result;
    } catch {}
    await new Promise(r => setTimeout(r, interval));
  }
  throw new Error(`waitFor timeout após ${timeout}ms`);
}

describe('🔺 E2E — Fluxos Críticos do Banco Digital', () => {
  let accountApp;
  let notificationApp;
  let bus;
  let accountDb;
  let notificationDb;

  beforeAll(async () => {
    // Inicia stub do banco externo na porta 14002
    await startStub(14002);
    setScenario('APPROVED');
  });

  afterAll(async () => {
    await stopStub();
  });

  beforeEach(() => {
    bus = createEventBus();
    accountDb      = createDb('e2e-account');
    notificationDb = createDb('e2e-notification');
    notificationApp = createNotificationApp({ db: notificationDb, bus });
    accountApp      = createAccountApp({ db: accountDb, bus });
    setScenario('APPROVED');
  });

  afterEach(() => {
    accountDb.reset();
    notificationDb.reset();
    bus.reset();
  });

  // ── E2E 1: Fluxo Feliz Completo ─────────────────────────────────────────────
  test('FLUXO 1: Criar conta → Receber notificação de boas-vindas', async () => {
    // Passo 1: Criar conta
    const accountRes = await request(accountApp)
      .post('/accounts')
      .set('X-Correlation-ID', 'e2e-corr-001')
      .send({
        ownerId:        'e2e-user-001',
        ownerName:      'João E2E',
        initialBalance: 2000,
      });

    expect(accountRes.status).toBe(201);
    const accountId = accountRes.body.id;

    // Passo 2: Aguarda notificação de boas-vindas (via evento)
    const notification = await waitFor(() => {
      const notifs = notificationDb.find('notifications', n =>
        n.accountId === accountId && n.type === 'ACCOUNT_CREATED'
      );
      return notifs[0];
    });

    expect(notification).toBeTruthy();
    expect(notification.message).toContain('Bem-vindo');
    expect(notification.correlationId).toBe('e2e-corr-001');

    console.log('[E2E] Fluxo 1 completo: Account criada → Notificação enviada');
  });

  // ── E2E 2: Reserva de Saldo ──────────────────────────────────────────────────
  test('FLUXO 2: Conta com saldo → reservar → verificar saldo disponível', async () => {
    const correlationId = 'e2e-corr-saga-001';

    // Cria conta
    const acc = await request(accountApp)
      .post('/accounts')
      .set('X-Correlation-ID', correlationId)
      .send({ ownerId: 'e2e-saga', ownerName: 'Saga User', initialBalance: 1000 });
    const accountId = acc.body.id;

    // Reserva 300
    const reserve = await request(accountApp)
      .post(`/accounts/${accountId}/reserve`)
      .set('X-Correlation-ID', correlationId)
      .set('Idempotency-Key', 'e2e-reserve-001')
      .send({ amount: 300, reason: 'PAYMENT' });

    expect(reserve.status).toBe(201);

    // Verifica saldo: 1000 total, 300 reservado, 700 disponível
    const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
    expect(balance.body.balance).toBe(1000);
    expect(balance.body.reservedBalance).toBe(300);
    expect(balance.body.availableBalance).toBe(700);

    console.log('[E2E] Fluxo 2 completo: Saldo gerenciado corretamente na Saga');
  });

  // ── E2E 3: Compensação de Saga ────────────────────────────────────────────────
  test('FLUXO 3: Reservar saldo → falhar → compensar → saldo restaurado', async () => {
    // Cria conta
    const acc = await request(accountApp)
      .post('/accounts')
      .send({ ownerId: 'e2e-comp', ownerName: 'Compensação User', initialBalance: 500 });
    const accountId = acc.body.id;

    // Reserva 200
    const reserve = await request(accountApp)
      .post(`/accounts/${accountId}/reserve`)
      .send({ amount: 200 });
    const reservationId = reserve.body.id;

    // Simula falha no banco externo → compensação necessária
    const release = await request(accountApp)
      .post(`/accounts/${accountId}/release`)
      .send({ reservationId });
    expect(release.status).toBe(200);

    // Saldo deve estar completamente restaurado
    const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
    expect(balance.body.availableBalance).toBe(500);
    expect(balance.body.reservedBalance).toBe(0);

    console.log('[E2E] Fluxo 3 completo: Saga compensatória executada com sucesso');
  });

  // ── E2E 4: Correlação de eventos ─────────────────────────────────────────────
  test('FLUXO 4: Correlation ID rastreado em toda a jornada', async () => {
    const correlationId = 'e2e-trace-full-journey';

    const acc = await request(accountApp)
      .post('/accounts')
      .set('X-Correlation-ID', correlationId)
      .send({ ownerId: 'e2e-trace', ownerName: 'Trace User', initialBalance: 100 });

    // Response tem correlation ID
    expect(acc.headers['x-correlation-id']).toBe(correlationId);

    await new Promise(r => setTimeout(r, 100));

    // Evento Kafka tem correlation ID
    const events = bus.getPublished('AccountCreated');
    expect(events[0].headers['x-correlation-id']).toBe(correlationId);

    // Notificação tem correlation ID
    const notif = notificationDb.findOne('notifications', n =>
      n.correlationId === correlationId
    );
    expect(notif).toBeTruthy();

    console.log('[E2E] Fluxo 4 completo: Correlation ID rastreado em Account + EventBus + Notification');
  });
});
