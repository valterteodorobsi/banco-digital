/**
 * wiremock/external-bank-stub.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Stub de API do Banco Externo — simula WireMock em Node.js puro.
 *
 * CONCEITO DO TREINAMENTO (Slides 8-9 — Virtualização de Serviços):
 *   Em vez de depender do banco real (instável, com custo, sem controle),
 *   usamos um stub que simula TODOS os cenários que precisamos testar.
 *
 * CENÁRIOS SUPORTADOS (via header X-Stub-Scenario):
 *   APPROVED   → 200 { status: 'APPROVED' }
 *   DECLINED   → 402 { status: 'DECLINED' }
 *   TIMEOUT    → aguarda 10s sem responder (simula timeout)
 *   ERROR_500  → 500 { error: 'Internal Server Error' }
 *   ERROR_503  → 503 { error: 'Service Unavailable' }
 *   RATE_LIMIT → 429 { error: 'Too Many Requests' }
 *   LATENCY    → 200 com delay de 2s (simula latência alta)
 *   INVALID    → 200 com body inválido (campo errado — para contract testing)
 *
 * COMO USAR:
 *   node wiremock/external-bank-stub.js
 *   # ou em testes: usar startStub() / stopStub()
 *
 * EQUIVALENTE WireMock JSON:
 *   Cada cenário aqui equivale a um stub JSON que você criaria no WireMock real.
 *   Ver pasta wiremock/stubs/ para os JSONs equivalentes.
 */

'use strict';

const http = require('http');
const { v4: uuidv4 } = require('uuid');

const PORT = process.env.STUB_BANK_PORT || 4000;

// Estado global do stub (configurável em tempo de execução)
let _activeScenario = 'APPROVED';
let _requestLog = [];

const SCENARIOS = {
  APPROVED: (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      transactionId: `ext-${uuidv4()}`,
      status: 'APPROVED',
      message: 'Transaction approved',
      timestamp: new Date().toISOString(),
    }));
  },

  DECLINED: (req, res) => {
    res.writeHead(402, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      transactionId: `ext-${uuidv4()}`,
      status: 'DECLINED',
      reason: 'INSUFFICIENT_FUNDS',
      message: 'Transaction declined by bank',
    }));
  },

  TIMEOUT: (req, res) => {
    // Não responde — simula timeout do banco externo
    // O payment-service deve ter timeout e não ficar preso
    console.log('[Stub] TIMEOUT scenario — não respondendo (aguarde timeout do client)');
    setTimeout(() => {
      if (!res.headersSent) {
        res.writeHead(503);
        res.end();
      }
    }, 30000);
  },

  ERROR_500: (req, res) => {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Internal Server Error', code: 'BANK_INTERNAL_ERROR' }));
  },

  ERROR_503: (req, res) => {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Service Unavailable', retryAfter: 30 }));
  },

  RATE_LIMIT: (req, res) => {
    res.writeHead(429, {
      'Content-Type': 'application/json',
      'Retry-After': '60',
      'X-RateLimit-Limit': '100',
      'X-RateLimit-Remaining': '0',
    });
    res.end(JSON.stringify({ error: 'Too Many Requests', retryAfter: 60 }));
  },

  LATENCY: (req, res) => {
    const delay = parseInt(process.env.STUB_LATENCY_MS || '2000');
    console.log(`[Stub] LATENCY scenario — respondendo após ${delay}ms`);
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        transactionId: `ext-${uuidv4()}`,
        status: 'APPROVED',
        message: 'Slow response (high latency)',
        processingTimeMs: delay,
      }));
    }, delay);
  },

  // CONCEITO (Contract Testing): Provider retorna campo errado
  // Consumer espera "status", provider envia "paymentStatus"
  // → Contrato deve FALHAR
  INVALID_CONTRACT: (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      transactionId: `ext-${uuidv4()}`,
      paymentStatus: 'APPROVED',  // ← CAMPO ERRADO! Consumer espera "status"
      message: 'Breaking contract change',
    }));
  },
};

function createServer() {
  const server = http.createServer((req, res) => {
    // Log da request
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      const logEntry = {
        id: uuidv4(),
        timestamp: new Date().toISOString(),
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: body ? JSON.parse(body) : null,
        scenario: _activeScenario,
      };
      _requestLog.push(logEntry);
      console.log(`[Stub Bank] ${req.method} ${req.url} → cenário: ${logEntry.scenario}`);

      // Rota de controle: altera o cenário ativo
      if (req.url === '/stub/scenario' && req.method === 'POST') {
        const { scenario } = JSON.parse(body);
        if (!SCENARIOS[scenario]) {
          res.writeHead(400);
          return res.end(JSON.stringify({ error: `Cenário desconhecido: ${scenario}`, valid: Object.keys(SCENARIOS) }));
        }
        _activeScenario = scenario;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ scenario: _activeScenario, message: 'Cenário alterado' }));
      }

      // Rota de controle: retorna log de requests
      if (req.url === '/stub/requests' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ requests: _requestLog, total: _requestLog.length }));
      }

      // Rota de controle: limpa o log
      if (req.url === '/stub/reset' && req.method === 'POST') {
        _requestLog = [];
        _activeScenario = 'APPROVED';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ message: 'Stub resetado' }));
      }

      // Cenário por header (permite override por request)
      const headerScenario = req.headers['x-stub-scenario'];
      const scenario = headerScenario && SCENARIOS[headerScenario]
        ? headerScenario
        : _activeScenario;

      const handler = SCENARIOS[scenario];
      if (handler) {
        handler(req, res);
      } else {
        res.writeHead(404);
        res.end(JSON.stringify({ error: 'Rota não encontrada no stub' }));
      }
    });
  });

  return server;
}

// ── API para uso em testes ─────────────────────────────────────────────────
let _server = null;

async function startStub(port = PORT) {
  return new Promise((resolve, reject) => {
    _requestLog = [];
    _activeScenario = 'APPROVED';
    _server = createServer();
    _server.on('error', reject);
    _server.listen(port, () => {
      console.log(`[Stub Bank] rodando na porta ${port}`);
      resolve(_server);
    });
  });
}

async function stopStub() {
  return new Promise((resolve) => {
    if (_server) {
      _server.close(() => resolve());
      _server = null;
    } else {
      resolve();
    }
  });
}

function setScenario(scenario) {
  if (!SCENARIOS[scenario]) throw new Error(`Cenário inválido: ${scenario}`);
  _activeScenario = scenario;
}

function getRequests() { return [..._requestLog]; }
function clearRequests() { _requestLog = []; }

if (require.main === module) {
  createServer().listen(PORT, () => {
    console.log(`[Stub Bank] porta ${PORT}`);
    console.log('  Cenários disponíveis:', Object.keys(SCENARIOS).join(', '));
    console.log('  Controles:');
    console.log('    POST /stub/scenario  { "scenario": "DECLINED" }');
    console.log('    GET  /stub/requests');
    console.log('    POST /stub/reset');
  });
}

module.exports = { startStub, stopStub, setScenario, getRequests, clearRequests, SCENARIOS };
