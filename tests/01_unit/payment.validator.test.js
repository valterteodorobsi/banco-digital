/**
 * tests/01_unit/payment.validator.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 4 — Pirâmide de Testes: Nível UNIT
 *
 * Testa a lógica de validação de dados de pagamento.
 * Sem HTTP, sem banco — só lógica pura.
 */

'use strict';

// ── Funções de validação (poderiam estar em um shared/validators.js) ──────────
// Extraídas como funções puras para serem testáveis isoladamente

function validatePaymentInput({ accountId, amount, description }) {
  const errors = [];

  if (!accountId || typeof accountId !== 'string' || accountId.trim() === '') {
    errors.push({ field: 'accountId', message: 'accountId é obrigatório' });
  }

  if (amount === undefined || amount === null) {
    errors.push({ field: 'amount', message: 'amount é obrigatório' });
  } else if (typeof amount !== 'number') {
    errors.push({ field: 'amount', message: 'amount deve ser número' });
  } else if (amount <= 0) {
    errors.push({ field: 'amount', message: 'amount deve ser positivo' });
  } else if (amount > 1000000) {
    errors.push({ field: 'amount', message: 'amount não pode exceder R$ 1.000.000' });
  }

  if (description !== undefined && typeof description !== 'string') {
    errors.push({ field: 'description', message: 'description deve ser string' });
  }

  return { valid: errors.length === 0, errors };
}

function formatCurrency(amount) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(amount);
}

function calculateFee(amount, feeRate = 0.02) {
  return Math.round(amount * feeRate * 100) / 100;
}

function isBusinessHour(date = new Date()) {
  const hour = date.getHours();
  const day  = date.getDay(); // 0=Dom, 6=Sáb
  return day >= 1 && day <= 5 && hour >= 8 && hour < 18;
}

// ── Testes ────────────────────────────────────────────────────────────────────

describe('🔺 UNIT — Validação de Inputs de Pagamento', () => {

  describe('validatePaymentInput', () => {
    test('deve aceitar input válido', () => {
      const result = validatePaymentInput({ accountId: 'acc-123', amount: 100 });
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    test('deve rejeitar sem accountId', () => {
      const result = validatePaymentInput({ amount: 100 });
      expect(result.valid).toBe(false);
      expect(result.errors[0].field).toBe('accountId');
    });

    test('deve rejeitar accountId vazio', () => {
      const result = validatePaymentInput({ accountId: '   ', amount: 100 });
      expect(result.valid).toBe(false);
    });

    test('deve rejeitar amount zero', () => {
      const result = validatePaymentInput({ accountId: 'acc-1', amount: 0 });
      expect(result.valid).toBe(false);
      expect(result.errors[0].field).toBe('amount');
    });

    test('deve rejeitar amount negativo', () => {
      const result = validatePaymentInput({ accountId: 'acc-1', amount: -50 });
      expect(result.valid).toBe(false);
    });

    test('deve rejeitar amount acima do limite máximo', () => {
      const result = validatePaymentInput({ accountId: 'acc-1', amount: 1000001 });
      expect(result.valid).toBe(false);
      expect(result.errors[0].message).toContain('1.000.000');
    });

    test('deve aceitar amount exatamente no limite máximo', () => {
      const result = validatePaymentInput({ accountId: 'acc-1', amount: 1000000 });
      expect(result.valid).toBe(true);
    });

    test('deve retornar múltiplos erros quando múltiplos campos inválidos', () => {
      const result = validatePaymentInput({ accountId: '', amount: -1 });
      expect(result.errors.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('calculateFee', () => {
    test('deve calcular taxa de 2% corretamente', () => {
      expect(calculateFee(100)).toBe(2);
      expect(calculateFee(50)).toBe(1);
    });

    test('deve arredondar corretamente', () => {
      expect(calculateFee(33.33)).toBe(0.67); // 33.33 * 0.02 = 0.6666 → 0.67
    });

    test('deve suportar taxa customizada', () => {
      expect(calculateFee(100, 0.05)).toBe(5);
    });
  });

  describe('isBusinessHour', () => {
    test('deve retornar true para segunda 10h', () => {
      const date = new Date('2026-08-24T10:00:00'); // segunda-feira
      expect(isBusinessHour(date)).toBe(true);
    });

    test('deve retornar false para sábado', () => {
      const date = new Date('2026-08-22T10:00:00'); // sábado
      expect(isBusinessHour(date)).toBe(false);
    });

    test('deve retornar false fora do horário comercial', () => {
      const date = new Date('2026-08-24T07:59:00'); // antes das 8h
      expect(isBusinessHour(date)).toBe(false);
    });

    test('deve retornar false às 18h (boundary)', () => {
      const date = new Date('2026-08-24T18:00:00');
      expect(isBusinessHour(date)).toBe(false);
    });
  });
});
