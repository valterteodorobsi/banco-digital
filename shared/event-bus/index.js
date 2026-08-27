/**
 * shared/event-bus/index.js
 * ─────────────────────────────────────────────────────────────────────────────
 * EventBus in-memory que simula Apache Kafka.
 *
 * CONCEITOS DO TREINAMENTO:
 *   - Topics  → equivalente a Kafka topics
 *   - Publish → equivalente a Kafka produce
 *   - Subscribe → equivalente a Kafka consumer group
 *   - DLQ (Dead Letter Queue) → mensagens que falharam após N retries
 *
 * USO:
 *   const bus = createEventBus();
 *   bus.subscribe('OrderCreated', 'payment-service', handler);
 *   bus.publish('OrderCreated', { orderId, amount });
 */

'use strict';

const { v4: uuidv4 } = require('uuid');

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 100;

function createEventBus() {
  const subscribers = new Map();   // topic → [{ groupId, handler }]
  const dlq = [];                  // Dead Letter Queue
  const published = [];            // histórico de eventos (para assertions em testes)
  let simulatedLag = 0;            // lag artificial para testes de observabilidade
  let _dropNext = false;           // para testes de chaos

  async function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  return {
    /**
     * Publica um evento em um tópico.
     * @param {string} topic - Nome do tópico Kafka
     * @param {object} payload - Dados do evento
     * @param {object} headers - Headers (trace-id, correlation-id, etc.)
     */
    async publish(topic, payload, headers = {}) {
      const event = {
        id: uuidv4(),
        topic,
        payload,
        headers: {
          'event-id': uuidv4(),
          'event-time': new Date().toISOString(),
          ...headers,
        },
        _publishedAt: Date.now(),
      };

      published.push(event);
      if (process.env.NODE_ENV !== 'test') {
        console.log(`[EventBus] PUBLISH → ${topic} | id=${event.id}`);
      }

      // Chaos: simula perda de mensagem
      if (_dropNext) {
        _dropNext = false;
        if (process.env.NODE_ENV !== 'test') {
          console.warn(`[EventBus] CHAOS: mensagem descartada no tópico ${topic}`);
        }
        return event;
      }

      // Lag artificial (simula Kafka consumer lag)
      if (simulatedLag > 0) {
        await sleep(simulatedLag);
      }

      const handlers = subscribers.get(topic) || [];
      for (const { groupId, handler } of handlers) {
        await this._deliverWithRetry(event, groupId, handler);
      }

      return event;
    },

    /** Entrega com retry e DLQ */
    async _deliverWithRetry(event, groupId, handler, attempt = 1) {
      try {
        await handler(event.payload, event.headers);
        if (process.env.NODE_ENV !== 'test') {
          console.log(`[EventBus] CONSUMED ← ${event.topic} | group=${groupId} | attempt=${attempt}`);
        }
      } catch (err) {
        if (process.env.NODE_ENV !== 'test') {
          console.warn(`[EventBus] ERROR | group=${groupId} | attempt=${attempt} | ${err.message}`);
        }
        if (attempt < MAX_RETRIES) {
          await sleep(RETRY_DELAY_MS * attempt);
          await this._deliverWithRetry(event, groupId, handler, attempt + 1);
        } else {
          if (process.env.NODE_ENV !== 'test') {
            console.error(`[EventBus] DLQ ← ${event.topic} | group=${groupId} após ${MAX_RETRIES} tentativas`);
          }
          dlq.push({ event, groupId, error: err.message, timestamp: new Date().toISOString() });
        }
      }
    },

    /**
     * Inscreve um consumer em um tópico.
     * @param {string} topic
     * @param {string} groupId - Consumer group (equivalente Kafka consumer group)
     * @param {function} handler - async (payload, headers) => void
     */
    subscribe(topic, groupId, handler) {
      if (!subscribers.has(topic)) subscribers.set(topic, []);
      const existing = subscribers.get(topic).find(s => s.groupId === groupId);
      if (!existing) {
        subscribers.get(topic).push({ groupId, handler });
        if (process.env.NODE_ENV !== 'test') {
          console.log(`[EventBus] SUBSCRIBE | topic=${topic} | group=${groupId}`);
        }
      }
    },

    /** Remove todos os consumers de um tópico */
    unsubscribe(topic, groupId) {
      if (!subscribers.has(topic)) return;
      const list = subscribers.get(topic).filter(s => s.groupId !== groupId);
      subscribers.set(topic, list);
    },

    // ── Chaos Controls ──────────────────────────────────────────────────────

    /** Simula consumer lag (testes de observabilidade) */
    setLag(ms) { simulatedLag = ms; },
    clearLag() { simulatedLag = 0; },

    /** Descarta a próxima mensagem publicada */
    dropNextMessage() { _dropNext = true; },

    // ── Assertions para testes ──────────────────────────────────────────────

    /** Retorna histórico de eventos publicados */
    getPublished(topic) {
      return topic ? published.filter(e => e.topic === topic) : [...published];
    },

    /** DLQ para inspeção */
    getDLQ() { return [...dlq]; },

    /** Verifica se um evento foi publicado */
    wasPublished(topic, predicate) {
      return published.filter(e => e.topic === topic).some(e => predicate(e.payload));
    },

    /** ⚠️ APENAS PARA TESTES */
    reset() {
      subscribers.clear();
      published.length = 0;
      dlq.length = 0;
      simulatedLag = 0;
      _dropNext = false;
    },
  };
}

// Singleton global para uso em produção
const globalBus = createEventBus();

module.exports = { createEventBus, globalBus };
