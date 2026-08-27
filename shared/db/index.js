/**
 * shared/db/index.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Banco de dados in-memory por serviço.
 * Simula isolamento de banco em microsserviços:
 *   cada serviço tem seu próprio store, sem acesso cruzado.
 *
 * USO NO TREINAMENTO:
 *   - Cada serviço instancia createDb() com seu próprio namespace
 *   - Testes podem usar db.reset() para garantir isolamento entre testes
 */

'use strict';

function createDb(namespace = 'default') {
  const store = new Map();
  const sequences = {};

  return {
    namespace,

    /** Insere ou substitui um registro */
    set(collection, id, data) {
      if (!store.has(collection)) store.set(collection, new Map());
      const record = { ...data, id, _createdAt: data._createdAt || new Date().toISOString() };
      store.get(collection).set(id, record);
      return record;
    },

    /** Busca por ID */
    get(collection, id) {
      const col = store.get(collection);
      return col ? col.get(id) || null : null;
    },

    /** Lista todos os registros de uma coleção */
    list(collection) {
      const col = store.get(collection);
      return col ? Array.from(col.values()) : [];
    },

    /** Busca com predicado */
    find(collection, predicate) {
      return this.list(collection).filter(predicate);
    },

    /** Primeiro resultado */
    findOne(collection, predicate) {
      return this.list(collection).find(predicate) || null;
    },

    /** Remove por ID */
    delete(collection, id) {
      const col = store.get(collection);
      return col ? col.delete(id) : false;
    },

    /** Atualiza campos de um registro */
    update(collection, id, patch) {
      const existing = this.get(collection, id);
      if (!existing) return null;
      const updated = { ...existing, ...patch, _updatedAt: new Date().toISOString() };
      store.get(collection).set(id, updated);
      return updated;
    },

    /** Auto-incremento por coleção */
    nextSeq(collection) {
      sequences[collection] = (sequences[collection] || 0) + 1;
      return sequences[collection];
    },

    /** ⚠️ APENAS PARA TESTES — limpa todo o state */
    reset() {
      store.clear();
      Object.keys(sequences).forEach(k => delete sequences[k]);
    },

    /** Snapshot do estado (para debug/observabilidade) */
    snapshot() {
      const result = {};
      for (const [col, map] of store.entries()) {
        result[col] = Array.from(map.values());
      }
      return result;
    },
  };
}

module.exports = { createDb };
