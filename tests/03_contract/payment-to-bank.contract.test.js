/**
 * tests/03_contract/payment-to-bank.contract.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 6-7 — Consumer-Driven Contract Testing
 *
 * CONCEITO:
 *   O CONSUMER (Payment Service) define o que espera do PROVIDER (Banco Externo).
 *   O contrato é verificado ANTES de ir a produção, sem precisar do provider real.
 *
 * FLUXO (simula Pact):
 *   1. Consumer define contrato (o que ele precisa da resposta)
 *   2. Rodamos o stub com a resposta do provider
 *   3. Verificamos se o consumer consegue consumir a resposta
 *   4. Se o provider mudar um campo, o contrato FALHA → detectado no CI/CD
 *
 * EXERCÍCIO (Slide 7):
 *   O provider muda "status" → "paymentStatus"
 *   O contrato deve FALHAR → detectado aqui, não em produção!
 *
 * EXECUTAR:
 *   npm run test:contract
 */

'use strict';

// ── Contrato definido pelo Consumer ───────────────────────────────────────────
// O que o Payment Service PRECISA da resposta do banco externo

const CONTRACT = {
  // Campos OBRIGATÓRIOS que o consumer usa
  requiredFields: ['transactionId', 'status'],

  // Valores esperados para o campo "status"
  validStatuses: ['APPROVED', 'DECLINED'],

  // Tipos esperados
  fieldTypes: {
    transactionId: 'string',
    status:        'string',
  },
};

// ── Função que o consumer usa para processar a resposta ────────────────────────
// Simula o que o payment-service faz com a resposta do banco
function processExternalBankResponse(response) {
  const { body } = response;

  // Consumer depende do campo "status" para tomar decisão
  if (!body || !body.status) {
    throw new Error('Campo "status" obrigatório não encontrado na resposta do banco externo');
  }

  if (!CONTRACT.validStatuses.includes(body.status)) {
    throw new Error(`Status inválido: "${body.status}". Esperado: ${CONTRACT.validStatuses.join(' ou ')}`);
  }

  if (!body.transactionId) {
    throw new Error('Campo "transactionId" obrigatório ausente');
  }

  return {
    approved: body.status === 'APPROVED',
    transactionId: body.transactionId,
  };
}

// ── Verificador de contrato genérico ────────────────────────────────────────────
function verifyContract(providerResponse, contract) {
  const violations = [];

  // Verifica campos obrigatórios
  for (const field of contract.requiredFields) {
    if (providerResponse[field] === undefined || providerResponse[field] === null) {
      violations.push(`Campo obrigatório ausente: "${field}"`);
    }
  }

  // Verifica tipos
  for (const [field, expectedType] of Object.entries(contract.fieldTypes)) {
    if (providerResponse[field] !== undefined) {
      const actualType = typeof providerResponse[field];
      if (actualType !== expectedType) {
        violations.push(`Campo "${field}": esperado ${expectedType}, recebido ${actualType}`);
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}

// ── TESTES ────────────────────────────────────────────────────────────────────

describe('📝 CONTRACT — Payment Service → Banco Externo', () => {

  describe('Contrato Síncrono: POST /payments', () => {

    // ── Resposta que o Provider DEVERIA retornar ────────────────────────────
    const providerResponseApproved = {
      transactionId: 'ext-txn-123',
      status: 'APPROVED',
      message: 'Transaction approved',
      timestamp: '2026-08-25T00:00:00Z',
    };

    const providerResponseDeclined = {
      transactionId: 'ext-txn-456',
      status: 'DECLINED',
      reason: 'INSUFFICIENT_FUNDS',
    };

    // ── Resposta com BREAKING CHANGE ────────────────────────────────────────
    // EXERCÍCIO (Slide 7): o provider mudou "status" → "paymentStatus"
    const providerResponseBroken = {
      transactionId: 'ext-txn-789',
      paymentStatus: 'APPROVED',  // ← CAMPO ERRADO! Consumer espera "status"
      message: 'Breaking contract change',
    };

    // ────────────────────────────────────────────────────────────────────────
    // CENÁRIO 1: Provider retorna resposta válida → Consumer processa OK
    test('consumer deve processar resposta APPROVED corretamente', () => {
      const result = processExternalBankResponse({
        status: 200,
        body: providerResponseApproved,
      });

      expect(result.approved).toBe(true);
      expect(result.transactionId).toBe('ext-txn-123');
    });

    test('consumer deve processar resposta DECLINED corretamente', () => {
      const result = processExternalBankResponse({
        status: 402,
        body: providerResponseDeclined,
      });

      expect(result.approved).toBe(false);
      expect(result.transactionId).toBe('ext-txn-456');
    });

    // ────────────────────────────────────────────────────────────────────────
    // CENÁRIO 2: Provider muda o contrato → BREAKING CHANGE detectado!
    // 🎯 Este é o exercício do Slide 7
    test('🚨 BREAKING CHANGE: deve FALHAR quando provider muda "status" para "paymentStatus"', () => {
      // Este teste DEVE lançar erro — é isso que queremos demonstrar!
      expect(() => {
        processExternalBankResponse({
          status: 200,
          body: providerResponseBroken, // ← provider mudou o campo!
        });
      }).toThrow('Campo "status" obrigatório não encontrado');
    });

    // ────────────────────────────────────────────────────────────────────────
    // CENÁRIO 3: Verificação estrutural do contrato
    test('contrato deve ser válido para resposta APPROVED', () => {
      const check = verifyContract(providerResponseApproved, CONTRACT);
      expect(check.valid).toBe(true);
      expect(check.violations).toHaveLength(0);
    });

    test('contrato deve detectar violação quando "status" está ausente', () => {
      const brokenResponse = { transactionId: 'txn-1', paymentStatus: 'APPROVED' };
      const check = verifyContract(brokenResponse, CONTRACT);
      expect(check.valid).toBe(false);
      expect(check.violations).toContain('Campo obrigatório ausente: "status"');
    });

    test('contrato deve detectar violação de tipo', () => {
      const wrongTypeResponse = {
        transactionId: 12345,  // ← número, deveria ser string
        status: 'APPROVED',
      };
      const check = verifyContract(wrongTypeResponse, CONTRACT);
      expect(check.valid).toBe(false);
      expect(check.violations[0]).toContain('transactionId');
    });

    test('contrato deve ser inválido quando transactionId está ausente', () => {
      const check = verifyContract({ status: 'APPROVED' }, CONTRACT);
      expect(check.valid).toBe(false);
      expect(check.violations.some(v => v.includes('transactionId'))).toBe(true);
    });
  });

  // ── Contrato Assíncrono: Evento PaymentApproved ──────────────────────────────
  // CONCEITO (Slide 6): Consumer-driven contracts para eventos Kafka também!
  describe('Contrato Assíncrono: Evento PaymentApproved (Kafka)', () => {

    const EVENT_CONTRACT = {
      topic: 'PaymentApproved',
      version: '1.0',
      requiredFields: ['paymentId', 'accountId', 'amount', 'sagaId'],
      fieldTypes: {
        paymentId: 'string',
        accountId: 'string',
        amount:    'number',
        sagaId:    'string',
      },
    };

    function verifyEventContract(event, contract) {
      return verifyContract(event, contract);
    }

    test('evento PaymentApproved válido deve passar no contrato', () => {
      const event = {
        paymentId: 'pay-001',
        accountId: 'acc-001',
        amount:    150.00,
        sagaId:    'saga-001',
        externalTransactionId: 'ext-001',
      };
      const check = verifyEventContract(event, EVENT_CONTRACT);
      expect(check.valid).toBe(true);
    });

    test('evento sem amount deve violar o contrato', () => {
      const event = { paymentId: 'p1', accountId: 'a1', sagaId: 's1' };
      const check = verifyEventContract(event, EVENT_CONTRACT);
      expect(check.valid).toBe(false);
      expect(check.violations.some(v => v.includes('amount'))).toBe(true);
    });

    test('evento com amount como string deve violar contrato de tipo', () => {
      const event = { paymentId: 'p1', accountId: 'a1', amount: '150', sagaId: 's1' };
      const check = verifyEventContract(event, EVENT_CONTRACT);
      expect(check.valid).toBe(false);
    });
  });
});
