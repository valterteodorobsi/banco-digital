# 🏦 Banco Digital — Laboratório de QA em Microsserviços

> Projeto prático para o treinamento **"Teste em Microsserviços — Do Conceito à Prática"**

## 📋 Visão Geral

Este projeto implementa um **Banco Digital** com 5 microsserviços reais, demonstrando na prática todos os conceitos da apresentação.

```
Mobile Client
      ↓
 API Gateway  :3000
      ↓
┌─────────────────────────────────────────────┐
│  Account Service     :3001  (saldos/contas) │
│  Payment Service     :3002  (pagamentos)    │
│  Risk Service        :3003  (análise risco) │
│  Notification Svc    :3004  (notificações)  │
│  Fraud Service       :3005  (antifraude)    │
└─────────────────────────────────────────────┘
      ↓
EventBus (Kafka simulado)
      ↓
External Bank API (WireMock Stub :4000)
```

---

## 🚀 Instalação

```bash
cd banco-digital
npm install
```

---

## 🧪 Executando os Testes

### Relatório visual estilo Allure

Para executar os testes e gerar resultados navegáveis por suíte, caso e duração:

```bash
npm run test:allure
npm run report:allure
npm run report:allure:open
```

O relatório é salvo em `allure-report/` e os resultados brutos em `allure-results/`.
O comando detecta automaticamente um JDK instalado no Windows. Para visualizar o
relatório, o Java 8 ou superior precisa estar instalado.

### Por camada da pirâmide:

```bash
# 🔺 Base da pirâmide — mais rápidos, mais isolados
npm run test:unit           # Regras de negócio puras

# 🔺 Component / API Testing
npm run test:component      # Supertest nos serviços isolados

# 📝 Contract Testing (CDC)
npm run test:contract       # Consumer-Driven Contracts

# 🔗 Integration
npm run test:integration    # Comunicação entre serviços via EventBus

# 🔺 Topo da pirâmide — mais lentos, mais realistas
npm run test:e2e            # Fluxos completos de negócio

# ⚙ Padrões avançados
npm run test:saga           # Sagas e transações compensatórias
npm run test:virtualization # WireMock / Stubs (todos os cenários)
npm run test:chaos          # Circuit Breaker e Chaos Engineering
npm run test:observability  # Correlation ID e Traces
npm run test:idempotency    # Idempotência e retry seguro

# 🏃 Todos de uma vez
npm run test:all
```

---

## 📂 Estrutura do Projeto

```
banco-digital/
├── services/
│   ├── api-gateway/          # Auth, rate limit, routing, canary
│   ├── account-service/      # Contas, saldo, reserva (Saga)
│   ├── payment-service/      # Pagamentos, circuit breaker, idempotência
│   ├── risk-service/         # Análise de risco (regras puras)
│   ├── notification-service/ # Consome eventos → envia notificações
│   └── fraud-service/        # Detecção de fraude em tempo real
│
├── shared/
│   ├── db/                   # In-memory DB por serviço
│   ├── event-bus/            # Kafka simulado (publish/subscribe + DLQ)
│   ├── logger/               # Logger JSON estruturado + Correlation ID
│   └── middleware/           # correlationMiddleware (X-Correlation-ID)
│
├── tests/
│   ├── 01_unit/              # 📐 Regras de negócio puras
│   ├── 02_component/         # 🔌 API tests com supertest
│   ├── 03_contract/          # 📝 Consumer-Driven Contracts
│   ├── 04_integration/       # 🔗 Comunicação entre serviços
│   ├── 05_e2e/               # 🎯 Fluxos críticos completos
│   ├── 06_saga/              # ⚙ Sagas e compensação
│   ├── 07_virtualization/    # 🎛 WireMock / Stubs
│   ├── 08_chaos/             # 💥 Circuit Breaker e Chaos
│   ├── 09_observability/     # 🔍 Correlation ID e Traces
│   └── 10_idempotency/       # 🔑 Idempotência e retry
│
└── wiremock/
    ├── external-bank-stub.js # Stub do banco externo (WireMock simulado)
    └── stubs/                # JSONs equivalentes aos stubs WireMock reais
```

---

## 🔺 A Pirâmide de Testes

| Camada | Pasta | Velocidade | Isolamento | Quando quebra |
|--------|-------|-----------|------------|---------------|
| **Unit** | `01_unit` | ⚡ ~ms | Total | Regra de negócio errada |
| **Component** | `02_component` | 🚀 ~100ms | Serviço | HTTP/Schema/Status code |
| **Contract** | `03_contract` | 🚀 ~100ms | Interface | Campo renomeado/removido |
| **Integration** | `04_integration` | 🏃 ~500ms | Parcial | Comunicação via eventos |
| **E2E** | `05_e2e` | 🐢 ~3s | Nenhum | Fluxo de negócio |

---

## 📚 Guia Didático do Projeto

Esta seção relaciona os principais trechos do código com os tópicos do treinamento.
A ideia é estudar primeiro a implementação e depois abrir o teste da mesma camada.

### 1. Microsserviços e isolamento

Cada pasta em `services/` representa um serviço com uma responsabilidade própria:

| Serviço | Responsabilidade | Ponto principal |
|---------|------------------|-----------------|
| `account-service` | Contas, saldo, reserva e débito | Estado financeiro e Saga |
| `payment-service` | Pagamento e chamada ao banco externo | Circuit breaker e idempotência |
| `risk-service` | Análise das regras de risco | Funções puras |
| `notification-service` | Consumo de eventos e notificações | Integração assíncrona |
| `fraud-service` | Detecção de padrões suspeitos | Eventos e sinais de fraude |
| `api-gateway` | Entrada única da aplicação | Auth, roteamento e rate limit |

O isolamento de dados é representado por `createDb(namespace)` em `shared/db/index.js`.
Cada serviço cria seu próprio banco em memória; os serviços não acessam diretamente a
coleção interna uns dos outros. Nos testes, `db.reset()` limpa o estado para impedir
que um cenário influencie o seguinte.

### 2. API Gateway: entrada única

Em `services/api-gateway/index.js`, o Gateway executa esta sequência:

1. Gera ou reaproveita `X-Correlation-ID` e `X-Trace-ID`.
2. Aplica rate limit por endereço IP.
3. Registra a requisição.
4. Exige um token Bearer, exceto em `/health` e `/metrics`.
5. Encaminha a chamada para o serviço correto.

`proxyTo()` monta uma nova requisição HTTP e propaga os headers de rastreabilidade,
usuário e `Idempotency-Key`. O Gateway não implementa a regra de negócio: ele faz a
função de borda, segurança e roteamento.

Para estudar: `tests/02_component/` valida APIs isoladas; os cenários do Gateway
ficam nos testes que exercitam autenticação, rate limit e propagação de headers.

### 3. Testes unitários e regras de negócio

`services/risk-service/index.js` é o melhor exemplo de teste unitário. As funções em
`riskRules` recebem valores e devolvem objetos, sem depender de HTTP, banco ou EventBus.

`analyzeRisk()` executa todas as regras, soma os scores e decide:

```text
score < 30    -> APPROVED
score 30-99   -> REVIEW
score >= 100  -> REJECTED
```

Esse desenho facilita testar casos normais e limites, como valor exatamente igual ao
limite de crédito ou uma transação um centavo acima dele.

O teste correspondente é `tests/01_unit/risk.rules.test.js`. Ele mostra o princípio:
uma regra de negócio pura deve ser rápida, determinística e ter muitos casos de borda.

### 4. Component/API Testing

Cada `createApp()` devolve uma aplicação Express sem abrir uma porta. Isso permite usar
Supertest diretamente contra o app:

```js
const response = await request(app)
     .post('/accounts')
     .send({ ownerId: 'user-1', ownerName: 'Ana' });
```

O teste verifica contrato HTTP do serviço: rota, status code, corpo, validações e
headers. Por exemplo, `POST /accounts` retorna `201`, saldo inicial inválido retorna
`400`, e uma conta duplicada retorna `409`.

Os testes estão em `tests/02_component/`. Eles não precisam iniciar todos os serviços,
por isso são mais rápidos e apontam diretamente para problemas daquela API.

### 5. Contract Testing

O contrato em `tests/03_contract/payment-to-bank.contract.test.js` descreve o que o
Payment Service espera do banco externo: status HTTP, campo `status`, tipo dos campos
e `transactionId`.

O cenário `INVALID_CONTRACT` em `wiremock/external-bank-stub.js` troca `status` por
`paymentStatus`. O teste deve identificar essa mudança, porque o provider alterou a
interface que o consumer utiliza. Em um ambiente real, esse contrato seria publicado
em um Pact Broker e verificado no pipeline.

### 6. Integration Testing e EventBus

`shared/event-bus/index.js` simula conceitos do Kafka:

- `publish(topic, payload, headers)` publica um evento.
- `subscribe(topic, groupId, handler)` registra um consumer group.
- `_deliverWithRetry()` tenta novamente até três vezes.
- Mensagens que continuam falhando vão para `getDLQ()`.
- `setLag()` e `dropNextMessage()` permitem simular problemas de infraestrutura.

O fluxo de integração mais simples é:

```text
Account Service -> AccountCreated -> EventBus -> Notification Service
```

Ao criar uma conta, o Account Service publica `AccountCreated`. O Notification Service
está inscrito nesse tópico e grava uma notificação de boas-vindas no próprio banco.
Esse fluxo é validado em `tests/04_integration/payment-notification.test.js`.

### 7. Saga e transações compensatórias

No `account-service`, a Saga é formada por três operações:

```text
reserve -> processar pagamento -> debit
                               se falhar
                               release
```

`reserve` separa o valor do `availableBalance`, mas ainda não reduz o saldo total.
Se o banco recusar o pagamento, `release` desfaz a reserva. Se o banco aprovar, `debit`
confirma o débito e transforma a reserva em uma transação.

O orquestrador de exemplo está em `tests/05_saga/payment.saga.test.js`. Ele registra
cada passo em `sagaLog`, verifica o caminho feliz, a compensação, saldo insuficiente,
idempotência e o estado intermediário durante um processamento lento.

### 8. Virtualização do banco externo

`wiremock/external-bank-stub.js` evita depender de um banco real. O cenário ativo pode
responder como aprovação, recusa, erro 500/503, rate limit, latência, timeout ou quebra
de contrato.

Há duas formas de controlar o stub:

- Em testes: `startStub()`, `setScenario()` e `stopStub()`.
- Em execução: `POST /stub/scenario` com `{ "scenario": "DECLINED" }`.

Isso permite testar respostas raras e falhas de rede de maneira repetível. A suíte
correspondente é `tests/06_virtualization/external-bank.stub.test.js`.

### 9. Resiliência e Circuit Breaker

`createCircuitBreaker()` em `services/payment-service/index.js` possui três estados:

```text
CLOSED -> falhas consecutivas -> OPEN
OPEN -> passa o tempo de reset -> HALF-OPEN
HALF-OPEN -> sucesso -> CLOSED
```

Em `OPEN`, a chamada falha rapidamente com `CIRCUIT_OPEN`, sem chamar o banco externo.
Assim, uma dependência indisponível não consome recursos indefinidamente. Os cenários
de falha, recuperação, timeout e mensagens perdidas estão em `tests/07_chaos/`.

### 10. Idempotência e retry seguro

O header `Idempotency-Key` identifica uma operação que pode ser repetida com segurança.
Antes de criar uma nova reserva ou pagamento, o serviço procura uma operação anterior
com a mesma chave e devolve o resultado já existente.

Exemplo conceitual:

```text
POST /payments + pay-123 -> cria pagamento
POST /payments + pay-123 -> devolve o mesmo pagamento
```

Sem a chave, duas requisições são consideradas operações diferentes. Os testes em
`tests/08_idempotency/` cobrem chamadas repetidas, chamadas simultâneas e compensação
repetida.

### 11. Observabilidade e rastreabilidade

`shared/middleware/correlation.js` garante três identificadores:

- `X-Correlation-ID`: acompanha a jornada completa da requisição.
- `X-Trace-ID`: representa o trace distribuído.
- `X-Span-ID`: identifica o trabalho de um serviço naquela jornada.

O middleware reaproveita os IDs recebidos ou cria novos, salva-os em `req` e devolve-os
na resposta. O EventBus também leva esses valores nos headers do evento.

`shared/logger/index.js` produz registros JSON com timestamp, serviço, nível, mensagem
e metadados. Em produção, esse formato pode ser enviado para uma ferramenta como
OpenTelemetry, Loki, Elastic ou CloudWatch. Os testes de rastreabilidade estão em
`tests/09_observability/`.

### 12. Detecção de fraude

`fraud-service` consome `PaymentApproved` e aplica três sinais:

- valor maior ou igual a R$ 10.000;
- cinco ou mais pagamentos recentes da mesma conta;
- valores fracionados muito próximos.

Um sinal de alta severidade ou dois sinais médios resultam em fraude. O serviço grava
cada análise em `fraud-checks` e publica `FraudDetected` quando necessário. Essa é uma
boa demonstração de um consumer que toma uma decisão própria a partir de um evento.

### 13. Como estudar na prática

Uma ordem recomendada é:

1. `tests/01_unit/` para entender regras puras.
2. `tests/02_component/` para observar APIs e status HTTP.
3. `tests/03_contract/` para entender contratos entre sistemas.
4. `tests/04_integration/` para acompanhar eventos assíncronos.
5. `tests/05_saga/` para estudar compensação e consistência eventual.
6. `tests/06_virtualization/`, `tests/07_chaos/`, `tests/08_idempotency/` e `tests/09_observability/` para os padrões avançados.
7. `tests/10_e2e/` por último, reunindo os conceitos em fluxos completos.

Ao abrir um teste, procure sempre três partes: o cenário preparado no `beforeEach`, a
ação executada pelo cliente e as asserções que comprovam o comportamento esperado.

---

## 🎛 WireMock — Cenários Disponíveis

O stub do banco externo suporta os seguintes cenários:

| Cenário | Status | Descrição |
|---------|--------|-----------|
| `APPROVED` | 200 | Pagamento aprovado |
| `DECLINED` | 402 | Pagamento recusado |
| `ERROR_500` | 500 | Erro interno do banco |
| `ERROR_503` | 503 | Banco indisponível |
| `RATE_LIMIT` | 429 | Rate limit atingido |
| `LATENCY` | 200 | Resposta com delay (2s) |
| `INVALID_CONTRACT` | 200 | Campo errado (breaking change) |
| `TIMEOUT` | — | Não responde (simula timeout) |

### Trocar cenário em tempo de execução:
```bash
curl -X POST http://localhost:4000/stub/scenario \
  -H "Content-Type: application/json" \
  -d '{"scenario": "DECLINED"}'
```

---

## 📝 Contract Testing — O Exercício do Slide 7

**Cenário:** O provider (Banco Externo) muda o campo `"status"` para `"paymentStatus"`.

**Execute:**
```bash
npm run test:contract
```

**O teste `BREAKING CHANGE` vai PASSAR** (porque demonstra que detectamos a quebra).

Em produção real com Pact:
1. Consumer publica o contrato no Pact Broker
2. Provider roda `pact:verify` no CI/CD
3. Pipeline FALHA → breaking change detectado antes de ir a produção!

---

## ⚙ Sagas — Transações Compensatórias

```
SAGA: ProcessPayment

Passo 1: Account.reserve(300)      ✅ saldo reservado
Passo 2: ExternalBank.process()    ❌ BANCO RECUSA
         
Compensação automática:
         Account.release(reservation) ← saldo restaurado!
```

**Execute:**
```bash
npm run test:saga
```

---

## 💥 Circuit Breaker

```
Estado CLOSED:  chamadas passam normalmente
     ↓ (3 falhas)
Estado OPEN:    chamadas BLOQUEADAS (fail fast, sem chamar o banco)
     ↓ (após 5s)  
Estado HALF-OPEN: 1 chamada de teste
     ↓ (sucesso)
Estado CLOSED:  volta ao normal
```

---

## 🔑 Idempotência — Por que é crítico?

```
Cenário sem Idempotency-Key:
  Cliente → POST /payments (timeout)
  Cliente → POST /payments (retry)  ← 2º pagamento cobrado! 😱

Cenário com Idempotency-Key:
  Cliente → POST /payments + Key: "pay-abc-123" (timeout)  
  Cliente → POST /payments + Key: "pay-abc-123" (retry)
  Servidor: "Já processado! Retorno o mesmo resultado." → 1 único pagamento ✅
```

---

## 🔍 Observabilidade — Investigando um Incidente

```
X-Correlation-ID: corr-abc-123
                    ↓
API Gateway → Account Service → EventBus → Notification Service
   (mesmo ID em todos os logs!)

No Kibana/Grafana: filter by correlationId = "corr-abc-123"
→ Vê toda a jornada da requisição em todos os serviços
```

---

## 🏆 Desafio Final — QA Architect

**Contexto:** Banco Digital com alta demanda

**Sua missão:**
1. ✅ Qual nível de teste para cada serviço?
2. ✅ Quais contratos síncronos existem?
3. ✅ Quais contratos assíncronos (eventos Kafka)?
4. ✅ Como virtualizar o banco externo?
5. ✅ O que testar na Saga de pagamento?
6. ✅ Como detectar idempotência quebrada?
7. ✅ Quais métricas de observabilidade monitorar?
8. ✅ Como testar resiliência (chaos)?

**Resposta:** Todo este projeto! 🎉

---

## 📊 Checklist do QA (Slide 18)

- [x] Serviços mapeados e dependências identificadas
- [x] Testes Unit/Component/API implementados
- [x] Contratos síncronos (HTTP Payment→Bank) definidos
- [x] Contratos assíncronos (Kafka events) definidos
- [x] Virtualização com WireMock stub
- [x] Timeout/retry testados (chaos)
- [x] Idempotência testada
- [x] Saga/compensação testada
- [x] Correlation ID propagado
- [x] DLQ testada
- [x] Circuit Breaker testado
- [x] E2E com fluxos críticos apenas
