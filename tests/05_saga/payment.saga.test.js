/**
 * tests/05_saga/payment.saga.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 10-11 — Testando Sagas e Transações Compensatórias
 *
 * CONCEITO:
 *   Uma Saga coordena transações locais em múltiplos serviços.
 *   Quando uma etapa falha, ações COMPENSATÓRIAS devem desfazer as anteriores.
 *
 * FLUXO DO BANCO DIGITAL:
 *   ┌─────────────────────────────────────────────────────────────┐
 *   │  SAGA: ProcessPayment                                       │
 *   │                                                             │
 *   │  Passo 1: Account.reserve(amount)    ← transação local     │
 *   │  Passo 2: Payment.process()          ← chama banco externo │
 *   │  Passo 3: Account.debit(amount)      ← confirma débito     │
 *   │                                                             │
 *   │  SE Passo 2 falhar:                                        │
 *   │    Compensação: Account.release(reservationId)  ← desfaz  │
 *   └─────────────────────────────────────────────────────────────┘
 *
 * EXERCÍCIO (Slide 11):
 *   Pagamento recusado pelo banco → estoque reservado deve ser liberado!
 *
 * EXECUTAR:
 *   npm run test:saga
 */

'use strict';

const request = require('supertest');
const { createApp: createAccountApp }  = require('../../services/account-service/index');
const { createDb }       = require('../../shared/db');
const { createEventBus } = require('../../shared/event-bus');

// ── Orchestrador da Saga (simula o que faria um Saga Orchestrator) ─────────────
class PaymentSagaOrchestrator {
  constructor({ accountApp, externalBank }) {
    this.accountApp   = accountApp;
    this.externalBank = externalBank;
    this.sagaLog      = [];
  }

  log(step, status, data = {}) {
    this.sagaLog.push({ step, status, data, timestamp: new Date().toISOString() });
  }

  async execute({ accountId, amount, idempotencyKey }) {
    const sagaId = `saga-${Date.now()}`;
    let reservationId = null;

    // ── PASSO 1: Reservar saldo ───────────────────────────────────────────────
    this.log('RESERVE', 'STARTED', { accountId, amount });
    const reserveRequest = request(this.accountApp)
      .post(`/accounts/${accountId}/reserve`);
    if (idempotencyKey) {
      reserveRequest.set('Idempotency-Key', `${idempotencyKey}-reserve`);
    }
    const reserveRes = await reserveRequest.send({ amount, reason: 'PAYMENT', sagaId });

    if (reserveRes.status !== 201) {
      this.log('RESERVE', 'FAILED', { status: reserveRes.status, error: reserveRes.body.error });
      return { success: false, step: 'RESERVE', reason: reserveRes.body.error };
    }

    reservationId = reserveRes.body.id;
    this.log('RESERVE', 'COMPLETED', { reservationId });

    // ── PASSO 2: Processar no banco externo ───────────────────────────────────
    this.log('PROCESS', 'STARTED', { amount, externalBank: this.externalBank });
    const bankResult = await this.externalBank({ amount, sagaId });

    if (!bankResult.approved) {
      // ── COMPENSAÇÃO: Liberar reserva ───────────────────────────────────────
      this.log('COMPENSATE', 'STARTED', { reservationId });
      const releaseRes = await request(this.accountApp)
        .post(`/accounts/${accountId}/release`)
        .send({ reservationId });

      this.log('COMPENSATE', releaseRes.status === 200 ? 'COMPLETED' : 'FAILED');
      return {
        success: false,
        step: 'PROCESS',
        reason: bankResult.reason,
        compensated: releaseRes.status === 200,
        steps: this.sagaLog,
      };
    }

    this.log('PROCESS', 'COMPLETED', { transactionId: bankResult.transactionId });

    // ── PASSO 3: Confirmar débito ─────────────────────────────────────────────
    this.log('DEBIT', 'STARTED', { accountId, amount, reservationId });
    const debitRequest = request(this.accountApp)
      .post(`/accounts/${accountId}/debit`);
    if (idempotencyKey) {
      debitRequest.set('Idempotency-Key', `${idempotencyKey}-debit`);
    }
    const debitRes = await debitRequest
      .send({ amount, reservationId, description: `Pagamento ${sagaId}` });

    if (debitRes.status !== 201) {
      this.log('DEBIT', 'FAILED');
      return { success: false, step: 'DEBIT', reason: debitRes.body.error };
    }

    this.log('DEBIT', 'COMPLETED', { transactionId: debitRes.body.id });

    return {
      success: true,
      sagaId,
      transactionId: bankResult.transactionId,
      reservationId,
      debitId: debitRes.body.id,
      steps: this.sagaLog,
    };
  }
}

// ── Funções de banco externo simuladas ───────────────────────────────────────
const bankApproves    = async ({ amount }) => ({ approved: true, transactionId: `ext-${Date.now()}` });
const bankDeclines    = async ({ amount }) => ({ approved: false, reason: 'INSUFFICIENT_FUNDS' });
const bankTimesOut    = async ({ amount }) => { throw new Error('Timeout'); };

// ── TESTES ────────────────────────────────────────────────────────────────────

describe('⚙ SAGA — Transações Distribuídas e Compensatórias', () => {
  let accountApp;
  let accountDb;
  let accountId;

  beforeEach(async () => {
    accountDb = createDb('saga-test');
    const bus = createEventBus();
    accountApp = createAccountApp({ db: accountDb, bus });

    // Cria conta com saldo inicial
    const createRes = await request(accountApp)
      .post('/accounts')
      .send({ ownerId: 'saga-user', ownerName: 'Saga Tester', initialBalance: 1000 });
    accountId = createRes.body.id;
  });

  afterEach(() => {
    accountDb.reset();
  });

  // ── CAMINHO FELIZ ────────────────────────────────────────────────────────────
  describe('Caminho Feliz — Pagamento Aprovado', () => {
    test('deve debitar saldo quando banco aprova', async () => {
      const saga = new PaymentSagaOrchestrator({
        accountApp,
        externalBank: bankApproves,
      });

      const result = await saga.execute({ accountId, amount: 300 });

      expect(result.success).toBe(true);
      expect(result.transactionId).toBeTruthy();

      // Verifica que saldo foi debitado
      const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
      expect(balance.body.balance).toBe(700);        // 1000 - 300
      expect(balance.body.reservedBalance).toBe(0);  // reserva confirmada → zerada
    });

    test('saga log deve registrar todos os passos em ordem', async () => {
      const saga = new PaymentSagaOrchestrator({ accountApp, externalBank: bankApproves });
      const result = await saga.execute({ accountId, amount: 100 });

      const steps = result.steps.map(s => `${s.step}:${s.status}`);
      expect(steps).toContain('RESERVE:STARTED');
      expect(steps).toContain('RESERVE:COMPLETED');
      expect(steps).toContain('PROCESS:STARTED');
      expect(steps).toContain('PROCESS:COMPLETED');
      expect(steps).toContain('DEBIT:STARTED');
      expect(steps).toContain('DEBIT:COMPLETED');
    });
  });

  // ── CAMINHO COMPENSATÓRIO ───────────────────────────────────────────────────
  // 🎯 EXERCÍCIO (Slide 11): Pagamento recusado → saldo deve ser LIBERADO
  describe('Caminho Compensatório — Pagamento Recusado', () => {
    test('deve LIBERAR reserva quando banco recusa o pagamento', async () => {
      const saga = new PaymentSagaOrchestrator({
        accountApp,
        externalBank: bankDeclines,
      });

      const result = await saga.execute({ accountId, amount: 300 });

      expect(result.success).toBe(false);
      expect(result.step).toBe('PROCESS');
      expect(result.reason).toBe('INSUFFICIENT_FUNDS');
      expect(result.compensated).toBe(true); // ← transação compensatória executada!

      // ⚠️ PONTO CRÍTICO: saldo deve estar DISPONÍVEL novamente
      const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
      expect(balance.body.balance).toBe(1000);       // saldo original inalterado
      expect(balance.body.reservedBalance).toBe(0);  // reserva liberada!
      expect(balance.body.availableBalance).toBe(1000);
    });

    test('saga log deve registrar compensação', async () => {
      const saga = new PaymentSagaOrchestrator({ accountApp, externalBank: bankDeclines });
      const result = await saga.execute({ accountId, amount: 100 });

      const steps = result.steps.map(s => s.step);
      expect(steps).toContain('COMPENSATE');
    });

    test('deve falhar na reserva quando saldo insuficiente', async () => {
      const saga = new PaymentSagaOrchestrator({ accountApp, externalBank: bankApproves });
      const result = await saga.execute({ accountId, amount: 9999 }); // acima do saldo

      expect(result.success).toBe(false);
      expect(result.step).toBe('RESERVE');
      expect(result.reason).toContain('insuficiente');

      // Nenhuma compensação necessária (reserva nunca aconteceu)
      const stepsTypes = result.steps ? result.steps.map(s => s.step) : [];
      expect(stepsTypes).not.toContain('COMPENSATE');
    });
  });

  // ── IDEMPOTÊNCIA NA SAGA ────────────────────────────────────────────────────
  describe('Idempotência — Saga executada duas vezes', () => {
    test('deve processar pagamento apenas uma vez com mesmo idempotencyKey', async () => {
      const key = 'saga-idem-001';
      const saga1 = new PaymentSagaOrchestrator({ accountApp, externalBank: bankApproves });
      const saga2 = new PaymentSagaOrchestrator({ accountApp, externalBank: bankApproves });

      const result1 = await saga1.execute({ accountId, amount: 100, idempotencyKey: key });
      const result2 = await saga2.execute({ accountId, amount: 100, idempotencyKey: key });

      // Ambas executam, mas idempotência garante que o débito é o mesmo
      expect(result1.success).toBe(true);
      // O saldo deve ter sido debitado apenas UMA vez
      const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
      expect(balance.body.balance).toBe(900); // 1000 - 100 (apenas 1 vez)
    });
  });

  // ── ESTADOS INTERMEDIÁRIOS ──────────────────────────────────────────────────
  describe('Estados intermediários — Consistência Eventual', () => {
    test('saldo deve estar reservado DURANTE o processamento', async () => {
      let balanceDuringProcess;

      const slowBank = async ({ amount }) => {
        // Verifica o saldo DURANTE o processamento
        const balance = await request(accountApp).get(`/accounts/${accountId}/balance`);
        balanceDuringProcess = balance.body;
        return { approved: true, transactionId: 'slow-txn' };
      };

      const saga = new PaymentSagaOrchestrator({ accountApp, externalBank: slowBank });
      await saga.execute({ accountId, amount: 200 });

      // Durante o processamento, o saldo estava RESERVADO (estado intermediário)
      expect(balanceDuringProcess.reservedBalance).toBe(200);
      expect(balanceDuringProcess.availableBalance).toBe(800);
    });
  });
});
