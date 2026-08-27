/**
 * tests/06_virtualization/external-bank.stub.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 8-9 — Virtualização de Serviços / Laboratório WireMock
 *
 * CONCEITO:
 *   Em vez de chamar o banco externo real, usamos o stub que simula
 *   TODOS os cenários de resposta que precisamos testar.
 *
 *   Isso permite:
 *     ✅ Testar cenários que são raros ou impossíveis em produção (timeout, 503)
 *     ✅ Testes rápidos e determinísticos (sem flakiness por rede)
 *     ✅ Pipeline de CI/CD sem depender de serviços externos
 *
 * CENÁRIOS TESTADOS (equivalente ao Laboratório WireMock do Slide 14):
 *   1. POST /payments → 200 APPROVED
 *   2. POST /payments → 402 DECLINED
 *   3. POST /payments → 500 ERROR
 *   4. POST /payments → 503 UNAVAILABLE
 *   5. POST /payments → 429 RATE LIMIT
 *   6. Timeout (não responde)
 *   7. Contrato quebrado (campo errado)
 *
 * EXECUTAR:
 *   npm run test:virtualization
 */

'use strict';

const http = require('http');
const { startStub, stopStub, setScenario, getRequests, clearRequests } = require('../../wiremock/external-bank-stub');

// Helper para fazer HTTP requests ao stub
function callStub(scenario, body = {}) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost',
      port: 14001, // porta de teste do stub
      path: '/payments',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        ...(scenario ? { 'X-Stub-Scenario': scenario } : {}),
      },
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data), headers: res.headers }); }
        catch { resolve({ status: res.statusCode, body: data, headers: res.headers }); }
      });
    });

    req.setTimeout(5000, () => { req.destroy(); reject(new Error('Timeout do stub')); });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

describe('🎛 VIRTUALIZAÇÃO — External Bank Stub (WireMock)', () => {
  beforeAll(async () => {
    await startStub(14001);
  });

  afterAll(async () => {
    await stopStub();
  });

  beforeEach(() => {
    clearRequests();
  });

  // ── Cenário 1: APPROVED ──────────────────────────────────────────────────────
  test('cenário APPROVED: deve retornar 200 com status APPROVED', async () => {
    const res = await callStub('APPROVED', { amount: 100, reference: 'pay-001' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('APPROVED');
    expect(res.body.transactionId).toBeTruthy();

    // Verifica que o stub registrou a request (equivalente WireMock verify)
    const requests = getRequests();
    expect(requests).toHaveLength(1);
    expect(requests[0].body.amount).toBe(100);
  });

  // ── Cenário 2: DECLINED ──────────────────────────────────────────────────────
  test('cenário DECLINED: deve retornar 402 com status DECLINED', async () => {
    const res = await callStub('DECLINED', { amount: 200, reference: 'pay-002' });

    expect(res.status).toBe(402);
    expect(res.body.status).toBe('DECLINED');
    expect(res.body.reason).toBe('INSUFFICIENT_FUNDS');
  });

  // ── Cenário 3: ERROR_500 ─────────────────────────────────────────────────────
  test('cenário ERROR_500: deve retornar 500 com erro do banco', async () => {
    const res = await callStub('ERROR_500', { amount: 300 });

    expect(res.status).toBe(500);
    expect(res.body.error).toBeTruthy();
    expect(res.body.code).toBe('BANK_INTERNAL_ERROR');
  });

  // ── Cenário 4: ERROR_503 ─────────────────────────────────────────────────────
  test('cenário ERROR_503: deve retornar 503 Service Unavailable', async () => {
    const res = await callStub('ERROR_503', { amount: 400 });

    expect(res.status).toBe(503);
    expect(res.body.retryAfter).toBeTruthy();
  });

  // ── Cenário 5: RATE_LIMIT ────────────────────────────────────────────────────
  test('cenário RATE_LIMIT: deve retornar 429 com headers de rate limit', async () => {
    const res = await callStub('RATE_LIMIT', { amount: 500 });

    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeTruthy();
    expect(res.body.retryAfter).toBe(60);
  });

  // ── Cenário 6: LATÊNCIA ───────────────────────────────────────────────────────
  test('cenário LATENCY: deve responder com delay (latência controlada)', async () => {
    process.env.STUB_LATENCY_MS = '300'; // 300ms para não demorar muito no teste
    const start = Date.now();
    const res = await callStub('LATENCY', { amount: 100 });
    const elapsed = Date.now() - start;

    expect(res.status).toBe(200);
    expect(elapsed).toBeGreaterThanOrEqual(250); // pelo menos 250ms de delay
    expect(res.body.processingTimeMs).toBeTruthy();
  });

  // ── Cenário 7: CONTRATO QUEBRADO ─────────────────────────────────────────────
  // EXERCÍCIO (Slide 7): provider retorna campo errado
  test('cenário INVALID_CONTRACT: campo "status" → "paymentStatus" (breaking change)', async () => {
    const res = await callStub('INVALID_CONTRACT', { amount: 100 });

    expect(res.status).toBe(200);

    // Consumer espera "status" mas provider mandou "paymentStatus"
    expect(res.body.status).toBeUndefined();         // ← campo esperado AUSENTE
    expect(res.body.paymentStatus).toBe('APPROVED'); // ← campo errado presente

    // Isso causaria falha no consumer! (contrato quebrado)
    // Em um Pact real, este teste falharia automaticamente.
  });

  // ── Verificação de chamadas (WireMock verify) ─────────────────────────────────
  test('deve registrar todas as requests recebidas pelo stub', async () => {
    await callStub('APPROVED', { amount: 10, reference: 'req-1' });
    await callStub('DECLINED', { amount: 20, reference: 'req-2' });
    await callStub('APPROVED', { amount: 30, reference: 'req-3' });

    const requests = getRequests();
    expect(requests).toHaveLength(3);
    expect(requests.map(r => r.body.reference)).toEqual(['req-1', 'req-2', 'req-3']);
  });

  // ── Mudança de cenário em tempo de execução ────────────────────────────────────
  test('deve trocar cenário ativo via setScenario()', async () => {
    setScenario('DECLINED');
    const res1 = await callStub(null, { amount: 100 }); // sem header → usa cenário ativo
    expect(res1.status).toBe(402);

    setScenario('APPROVED');
    const res2 = await callStub(null, { amount: 100 });
    expect(res2.status).toBe(200);
  });
});
