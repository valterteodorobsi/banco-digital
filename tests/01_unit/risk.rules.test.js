/**
 * tests/01_unit/risk.rules.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 4 — Pirâmide de Testes: Nível UNIT
 *
 * OBJETIVO:
 *   Testar REGRAS DE NEGÓCIO puras, sem HTTP, banco, rede ou eventos.
 *   São os testes mais rápidos e com feedback mais imediato.
 *
 * POR QUE UNIT AQUI?
 *   As regras de risco (exceedsCreditLimit, suspiciousFrequency, etc.) são
 *   funções puras: mesmo input → mesmo output. Não precisam de infraestrutura.
 *   Ideal para o BASE da pirâmide.
 *
 * EXECUTAR:
 *   npm run test:unit
 */

'use strict';

const { analyzeRisk, riskRules } = require('../../services/risk-service/index');

describe('🔺 UNIT — Regras de Risco de Negócio', () => {

  // ── Regra: Limite de Crédito ───────────────────────────────────────────────
  describe('Regra: exceedsCreditLimit', () => {
    test('deve rejeitar quando valor excede o limite de crédito', () => {
      const result = riskRules.exceedsCreditLimit(1500, 1000);
      expect(result.triggered).toBe(true);
      expect(result.score).toBe(100);
      expect(result.reason).toBe('EXCEDE_LIMITE_CREDITO');
    });

    test('deve aprovar quando valor está dentro do limite', () => {
      const result = riskRules.exceedsCreditLimit(500, 1000);
      expect(result.triggered).toBe(false);
      expect(result.score).toBe(0);
    });

    test('deve aprovar quando valor é exatamente igual ao limite (boundary)', () => {
      const result = riskRules.exceedsCreditLimit(1000, 1000);
      expect(result.triggered).toBe(false); // 1000 <= 1000
    });

    test('deve rejeitar quando 1 centavo acima do limite (boundary)', () => {
      const result = riskRules.exceedsCreditLimit(1000.01, 1000);
      expect(result.triggered).toBe(true);
    });
  });

  // ── Regra: Valor Alto sem Histórico ─────────────────────────────────────────
  describe('Regra: highValueWithoutHistory', () => {
    test('deve sinalizar valor >= 5000 sem histórico suficiente', () => {
      const result = riskRules.highValueWithoutHistory(5000, { totalTransactions: 2 });
      expect(result.triggered).toBe(true);
      expect(result.score).toBe(40);
    });

    test('não deve sinalizar valor alto com histórico bom', () => {
      const result = riskRules.highValueWithoutHistory(5000, { totalTransactions: 10 });
      expect(result.triggered).toBe(false);
    });

    test('não deve sinalizar valor abaixo de 5000 sem histórico', () => {
      const result = riskRules.highValueWithoutHistory(4999, { totalTransactions: 0 });
      expect(result.triggered).toBe(false);
    });

    test('deve sinalizar quando sem nenhum histórico', () => {
      const result = riskRules.highValueWithoutHistory(6000, null);
      expect(result.triggered).toBe(true);
    });
  });

  // ── Regra: Frequência Suspeita ────────────────────────────────────────────
  describe('Regra: suspiciousFrequency', () => {
    test('deve sinalizar mais de 3 transações recentes', () => {
      const result = riskRules.suspiciousFrequency(4);
      expect(result.triggered).toBe(true);
      expect(result.score).toBe(35);
    });

    test('não deve sinalizar 3 ou menos transações', () => {
      expect(riskRules.suspiciousFrequency(3).triggered).toBe(false);
      expect(riskRules.suspiciousFrequency(0).triggered).toBe(false);
    });
  });

  // ── Regra: Horário Suspeito ────────────────────────────────────────────────
  describe('Regra: suspiciousHour', () => {
    test.each([0, 1, 2, 3, 4])('hora %i às 2h da manhã com valor alto deve sinalizar', (hour) => {
      const result = riskRules.suspiciousHour(1500, hour);
      expect(result.triggered).toBe(true);
      expect(result.score).toBe(25);
    });

    test('hora 5 não deve sinalizar (fora da janela)', () => {
      expect(riskRules.suspiciousHour(2000, 5).triggered).toBe(false);
    });

    test('valor baixo de madrugada não deve sinalizar', () => {
      expect(riskRules.suspiciousHour(500, 2).triggered).toBe(false);
    });
  });

  // ── analyzeRisk: decisão final ────────────────────────────────────────────
  describe('analyzeRisk — Decisão Consolidada', () => {
    test('deve retornar APPROVED para transação normal', () => {
      const result = analyzeRisk({
        amount: 100,
        creditLimit: 5000,
        accountHistory: { totalTransactions: 20 },
        recentTxCount: 1,
        hour: 14,
      });
      expect(result.decision).toBe('APPROVED');
      expect(result.score).toBe(0);
      expect(result.reasons).toHaveLength(0);
    });

    test('deve retornar REJECTED quando excede limite de crédito', () => {
      const result = analyzeRisk({
        amount: 15000,
        creditLimit: 1000,
      });
      expect(result.decision).toBe('REJECTED');
      expect(result.score).toBeGreaterThanOrEqual(100);
      expect(result.reasons).toContain('EXCEDE_LIMITE_CREDITO');
    });

    test('deve retornar REVIEW para score entre 30 e 99', () => {
      const result = analyzeRisk({
        amount: 6000,                              // → highValueWithoutHistory (score 40)
        creditLimit: 10000,
        accountHistory: { totalTransactions: 1 },
        recentTxCount: 1,
        hour: 14,
      });
      expect(result.decision).toBe('REVIEW');
      expect(result.score).toBeGreaterThanOrEqual(30);
      expect(result.score).toBeLessThan(100);
    });

    test('deve acumular scores de múltiplas regras', () => {
      const result = analyzeRisk({
        amount: 5000,                              // highValueWithoutHistory = 40
        creditLimit: 10000,
        accountHistory: { totalTransactions: 1 },
        recentTxCount: 5,                          // suspiciousFrequency = 35
        hour: 14,
      });
      expect(result.score).toBe(75);              // 40 + 35
      expect(result.decision).toBe('REVIEW');
      expect(result.reasons).toContain('ALTO_VALOR_SEM_HISTORICO');
      expect(result.reasons).toContain('FREQUENCIA_SUSPEITA');
    });

    test('deve retornar REJECTED com múltiplas regras que somam >= 100', () => {
      const result = analyzeRisk({
        amount: 15000,                             // exceedsCreditLimit = 100
        creditLimit: 10000,
        accountHistory: { totalTransactions: 1 },
        recentTxCount: 5,
      });
      expect(result.decision).toBe('REJECTED');
    });
  });

  // ── Exercício para o treinamento ──────────────────────────────────────────
  describe('🎯 Exercício: País de Alto Risco', () => {
    test('deve sinalizar país de alto risco', () => {
      const result = riskRules.highRiskCountry('XX', ['XX', 'YY']);
      expect(result.triggered).toBe(true);
      expect(result.score).toBe(50);
    });

    test('não deve sinalizar país normal', () => {
      const result = riskRules.highRiskCountry('BR', ['XX', 'YY']);
      expect(result.triggered).toBe(false);
    });

    test('país de risco + valor alto = REJECTED (acúmulo de score)', () => {
      // 50 (highRiskCountry) + 40 (highValueWithoutHistory) = 90 → REVIEW
      // 50 + 100 (exceedsCreditLimit) = REJECTED
      const result = analyzeRisk({
        amount: 15000,
        creditLimit: 10000,    // exceedsCreditLimit = 100
        destinationCountry: 'XX',  // highRiskCountry = 50
      });
      expect(result.decision).toBe('REJECTED');
    });
  });
});
