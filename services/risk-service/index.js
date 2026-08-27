/**
 * services/risk-service/index.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Risk Service — analisa o risco de uma transação.
 *
 * ENDPOINTS:
 *   POST /risk/analyze   → Analisa risco de transação
 *   GET  /risk/rules     → Lista as regras de risco ativas
 *   GET  /health
 *
 * CONCEITO DO TREINAMENTO (Unit Tests — Slide 4):
 *   As regras de negócio aqui são perfeitas para testes unitários:
 *   funções puras que recebem dados e retornam uma decisão.
 *   Sem HTTP, sem banco, sem eventos. Só lógica.
 */

'use strict';

const express = require('express');
const { createDb } = require('../../shared/db');
const { createLogger } = require('../../shared/logger');
const { correlationMiddleware } = require('../../shared/middleware/correlation');

const PORT = process.env.RISK_PORT || 3003;

// ── Regras de Risco (funções puras — ideais para unit tests) ──────────────────
// CONCEITO: Cada regra é independente e testável isoladamente.

const riskRules = {
  /**
   * Regra 1: Valor alto sem histórico
   * Transações acima de R$ 5.000 sem histórico positivo = REVIEW
   */
  highValueWithoutHistory(amount, accountHistory) {
    if (amount >= 5000 && (!accountHistory || accountHistory.totalTransactions < 5)) {
      return { triggered: true, score: 40, reason: 'ALTO_VALOR_SEM_HISTORICO' };
    }
    return { triggered: false, score: 0 };
  },

  /**
   * Regra 2: Frequência suspeita
   * Mais de 3 transações em 1 minuto = REVIEW
   */
  suspiciousFrequency(recentTransactionCount) {
    if (recentTransactionCount > 3) {
      return { triggered: true, score: 35, reason: 'FREQUENCIA_SUSPEITA' };
    }
    return { triggered: false, score: 0 };
  },

  /**
   * Regra 3: Valor acima do limite de crédito
   * Sempre rejeitado
   */
  exceedsCreditLimit(amount, creditLimit) {
    if (amount > creditLimit) {
      return { triggered: true, score: 100, reason: 'EXCEDE_LIMITE_CREDITO' };
    }
    return { triggered: false, score: 0 };
  },

  /**
   * Regra 4: Horário suspeito
   * Transações entre 00h-05h com valor > R$ 1.000
   */
  suspiciousHour(amount, hour) {
    if (hour >= 0 && hour < 5 && amount > 1000) {
      return { triggered: true, score: 25, reason: 'HORARIO_SUSPEITO' };
    }
    return { triggered: false, score: 0 };
  },

  /**
   * Regra 5: País de destino de alto risco
   */
  highRiskCountry(destinationCountry, highRiskCountries = ['XX', 'YY']) {
    if (highRiskCountries.includes(destinationCountry)) {
      return { triggered: true, score: 50, reason: 'PAIS_ALTO_RISCO' };
    }
    return { triggered: false, score: 0 };
  },
};

/**
 * Avalia o risco e retorna uma decisão.
 * CONCEITO: Função pura → testável sem infraestrutura.
 *
 * @param {object} transaction
 * @returns {{ decision: 'APPROVED'|'REVIEW'|'REJECTED', score: number, reasons: string[] }}
 */
function analyzeRisk(transaction) {
  const {
    amount,
    creditLimit     = Infinity,
    accountHistory  = { totalTransactions: 0 },
    recentTxCount   = 0,
    destinationCountry = null,
    hour            = new Date().getHours(),
  } = transaction;

  const results = [
    riskRules.exceedsCreditLimit(amount, creditLimit),
    riskRules.highValueWithoutHistory(amount, accountHistory),
    riskRules.suspiciousFrequency(recentTxCount),
    riskRules.suspiciousHour(amount, hour),
    ...(destinationCountry ? [riskRules.highRiskCountry(destinationCountry)] : []),
  ];

  const triggered = results.filter(r => r.triggered);
  const totalScore = triggered.reduce((sum, r) => sum + r.score, 0);
  const reasons = triggered.map(r => r.reason);

  let decision;
  if (totalScore >= 100) decision = 'REJECTED';
  else if (totalScore >= 30) decision = 'REVIEW';
  else decision = 'APPROVED';

  return { decision, score: totalScore, reasons, rulesTriggered: triggered.length };
}

function createApp(deps = {}) {
  const db     = deps.db     || createDb('risk-service');
  const logger = deps.logger || createLogger('risk-service');

  const app = express();
  app.use(express.json());
  app.use(correlationMiddleware);

  app.get('/health', (req, res) => {
    res.json({ status: 'UP', service: 'risk-service', timestamp: new Date().toISOString() });
  });

  // ── POST /risk/analyze ────────────────────────────────────────────────────
  app.post('/risk/analyze', (req, res) => {
    const { paymentId, accountId, amount } = req.body;

    if (!amount || typeof amount !== 'number') {
      return res.status(400).json({ error: 'amount é obrigatório e deve ser número' });
    }

    const result = analyzeRisk(req.body);

    const analysis = db.set('analyses', `${accountId}-${Date.now()}`, {
      paymentId,
      accountId,
      amount,
      ...result,
      correlationId: req.correlationId,
    });

    logger.info('RISK_ANALYZED', {
      paymentId,
      decision: result.decision,
      score: result.score,
      correlationId: req.correlationId,
    });

    res.json(analysis);
  });

  // ── GET /risk/rules ───────────────────────────────────────────────────────
  app.get('/risk/rules', (req, res) => {
    res.json({
      rules: [
        { name: 'exceedsCreditLimit',        description: 'Valor acima do limite de crédito → score 100 (REJECTED)' },
        { name: 'highValueWithoutHistory',   description: 'Valor ≥ 5000 sem histórico → score 40' },
        { name: 'suspiciousFrequency',       description: '>3 transações/minuto → score 35' },
        { name: 'suspiciousHour',            description: '00h-05h valor >1000 → score 25' },
        { name: 'highRiskCountry',           description: 'País de alto risco → score 50' },
      ],
      thresholds: { APPROVED: '< 30', REVIEW: '30-99', REJECTED: '>= 100' },
    });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(PORT, () => console.log(`[risk-service] porta ${PORT}`));
}

module.exports = { createApp, analyzeRisk, riskRules };
