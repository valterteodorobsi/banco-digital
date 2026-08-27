/**
 * tests/07_chaos/circuit-breaker.test.js
 * ─────────────────────────────────────────────────────────────────────────────
 * SLIDE 12 — Testando Falhas — Chaos Engineering
 *
 * CONCEITO:
 *   "Em produção, tudo falha. A questão é QUANDO — não SE."
 *
 *   O Circuit Breaker protege o sistema de falha em cascata:
 *   Se o banco externo fica lento/indisponível, paramos de chamá-lo
 *   temporariamente para não esgotar recursos.
 *
 * ESTADOS:
 *   CLOSED   → normal, chamadas passam
 *   OPEN     → circuito aberto, chamadas BLOQUEADAS (fail fast)
 *   HALF-OPEN → testando recuperação, 1 chamada passa para testar
 *
 * EXECUTAR:
 *   npm run test:chaos
 */

'use strict';

const { createCircuitBreaker } = require('../../services/payment-service/index');
const { createEventBus } = require('../../shared/event-bus');

describe('💥 CHAOS — Circuit Breaker', () => {

  describe('Estados do Circuit Breaker', () => {
    test('deve iniciar no estado CLOSED', () => {
      const cb = createCircuitBreaker({ threshold: 3, resetMs: 1000 });
      expect(cb.state).toBe('CLOSED');
    });

    test('deve abrir o circuito após N falhas consecutivas', async () => {
      const cb = createCircuitBreaker({ threshold: 3, resetMs: 1000 });

      const failingFn = () => Promise.reject(new Error('Banco indisponível'));

      // 3 falhas consecutivas
      for (let i = 0; i < 3; i++) {
        await expect(cb.execute(failingFn)).rejects.toThrow('Banco indisponível');
      }

      expect(cb.state).toBe('OPEN');
      expect(cb.getStats().failures).toBe(3);
    });

    test('deve retornar CIRCUIT_OPEN sem chamar o serviço quando OPEN', async () => {
      const cb = createCircuitBreaker({ threshold: 2, resetMs: 5000 });
      const spy = jest.fn().mockRejectedValue(new Error('fail'));

      // Abre o circuito
      await expect(cb.execute(spy)).rejects.toThrow();
      await expect(cb.execute(spy)).rejects.toThrow();
      expect(cb.state).toBe('OPEN');

      // Próxima chamada falha IMEDIATAMENTE sem chamar o serviço
      const callCountBefore = spy.mock.calls.length;
      await expect(cb.execute(spy)).rejects.toMatchObject({ code: 'CIRCUIT_OPEN' });
      const callCountAfter = spy.mock.calls.length;

      // O serviço NÃO foi chamado (fail fast!)
      expect(callCountAfter).toBe(callCountBefore);
    });

    test('deve tentar recuperação após período de reset (HALF-OPEN)', async () => {
      const cb = createCircuitBreaker({ threshold: 2, resetMs: 100 }); // 100ms para teste

      const failingFn  = () => Promise.reject(new Error('fail'));
      const successFn  = () => Promise.resolve('OK');

      // Abre o circuito
      await expect(cb.execute(failingFn)).rejects.toThrow();
      await expect(cb.execute(failingFn)).rejects.toThrow();
      expect(cb.state).toBe('OPEN');

      // Aguarda o reset
      await new Promise(r => setTimeout(r, 150));

      // Primeira chamada após reset → HALF-OPEN → permite passar
      const result = await cb.execute(successFn);
      expect(result).toBe('OK');
      expect(cb.state).toBe('CLOSED'); // recuperou!
    });

    test('deve resetar falhas após sucesso', async () => {
      const cb = createCircuitBreaker({ threshold: 3, resetMs: 1000 });

      const failFn    = () => Promise.reject(new Error('fail'));
      const successFn = () => Promise.resolve('ok');

      // 2 falhas
      await expect(cb.execute(failFn)).rejects.toThrow();
      await expect(cb.execute(failFn)).rejects.toThrow();
      expect(cb.getStats().failures).toBe(2);

      // 1 sucesso → reseta o contador
      await cb.execute(successFn);
      expect(cb.getStats().failures).toBe(0);
      expect(cb.state).toBe('CLOSED');

      // Precisa de 3 novas falhas para abrir
      await expect(cb.execute(failFn)).rejects.toThrow();
      expect(cb.state).toBe('CLOSED'); // ainda não abriu (só 1 falha)
    });
  });

  // ── Chaos no EventBus ─────────────────────────────────────────────────────────
  describe('Chaos — EventBus: mensagem perdida', () => {
    test('dropNextMessage deve descartar a próxima mensagem publicada', async () => {
      const bus = createEventBus();
      const received = [];

      bus.subscribe('TestTopic', 'test-group', async (payload) => {
        received.push(payload);
      });

      // CHAOS: descarta a próxima mensagem
      bus.dropNextMessage();
      await bus.publish('TestTopic', { msg: 'esta será perdida' });

      await new Promise(r => setTimeout(r, 100));
      expect(received).toHaveLength(0); // mensagem perdida!

      // Próxima mensagem chega normalmente
      await bus.publish('TestTopic', { msg: 'esta chega' });
      await new Promise(r => setTimeout(r, 100));
      expect(received).toHaveLength(1);
      expect(received[0].msg).toBe('esta chega');
    });

    test('lag simulado deve atrasar entrega de mensagens', async () => {
      const bus = createEventBus();
      const timestamps = { published: 0, received: 0 };

      bus.subscribe('LagTopic', 'lag-group', async () => {
        timestamps.received = Date.now();
      });

      bus.setLag(200); // 200ms de lag artificial
      timestamps.published = Date.now();
      await bus.publish('LagTopic', { test: true });

      await new Promise(r => setTimeout(r, 400));
      bus.clearLag();

      expect(timestamps.received - timestamps.published).toBeGreaterThanOrEqual(150);
    });
  });

  // ── Teste de Resiliência: múltiplos serviços com falha ─────────────────────────
  describe('Resiliência — Timeout e Retry', () => {
    test('deve simular timeout do banco externo', async () => {
      const cb = createCircuitBreaker({ threshold: 3, resetMs: 5000 });

      // Simula uma função que sempre dá timeout
      const timeoutFn = () => new Promise((_, reject) => {
        setTimeout(() => reject(Object.assign(new Error('Timeout'), { code: 'ETIMEDOUT' })), 50);
      });

      await expect(cb.execute(timeoutFn)).rejects.toMatchObject({ code: 'ETIMEDOUT' });
      expect(cb.getStats().failures).toBe(1);
    });

    test('deve registrar falha de 503 como tentativa de abertura do circuito', async () => {
      const cb = createCircuitBreaker({ threshold: 2, resetMs: 1000 });

      const serverError = () => Promise.reject(Object.assign(new Error('503 Unavailable'), { status: 503 }));

      await expect(cb.execute(serverError)).rejects.toThrow();
      await expect(cb.execute(serverError)).rejects.toThrow();

      expect(cb.state).toBe('OPEN');
    });
  });
});
