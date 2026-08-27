
///***script de gerar o ptt com base no conteudo do projeto.
$ErrorActionPreference = 'Stop'
$template = (Get-ChildItem -LiteralPath 'C:\GFT' -Filter '*.pptx' | Select-Object -First 1).FullName
$output = Join-Path (Get-Location) 'Banco-Digital-Treinamento-QA-GFT.pptx'
$ppLayoutBlank = 12
$ppSaveAsOpenXMLPresentation = 24
$msoFalse = 0
$msoTrue = -1

function Add-Text($slide, $text, $left, $top, $width, $height, $size, $color, $bold = $false, $font = 'Aptos') {
  $shape = $slide.Shapes.AddTextbox(1, $left, $top, $width, $height)
  $shape.TextFrame.TextRange.Text = $text
  $shape.TextFrame.TextRange.Font.Name = $font
  $shape.TextFrame.TextRange.Font.Size = $size
  $shape.TextFrame.TextRange.Font.Bold = if ($bold) { $msoTrue } else { $msoFalse }
  $shape.TextFrame.TextRange.Font.Color.RGB = $color
  $shape.TextFrame.WordWrap = $msoTrue
  $shape.TextFrame.MarginLeft = 0
  $shape.TextFrame.MarginRight = 0
  $shape.TextFrame.MarginTop = 0
  $shape.TextFrame.MarginBottom = 0
}

function Add-ContentSlide($presentation, $item) {
  $slide = $presentation.Slides.Add($presentation.Slides.Count + 1, $ppLayoutBlank)
  Add-Text $slide $item.number 0.55 0.35 0.5 0.3 10 0xE07A5F $true
  Add-Text $slide $item.title 0.95 0.45 11.4 0.55 26 0x0C3B43 $true
  Add-Text $slide $item.subtitle 0.95 1.05 11.1 0.35 12 0x557176
  Add-Text $slide $item.body 0.95 1.65 5.35 3.9 16 0x173336
  $codeBox = $slide.Shapes.AddShape(5, 6.65, 1.65, 5.75, 3.9)
  $codeBox.Fill.ForeColor.RGB = 0x10272B
  $codeBox.Line.ForeColor.RGB = 0x10272B
  Add-Text $slide $item.code 6.9 1.95 5.25 3.3 11 0xE8F1EF $false 'Cascadia Mono'
  Add-Text $slide 'EXEMPLO NO CÓDIGO' 6.9 1.78 3.2 0.2 8 0xE9C46A $true
}

$data = ConvertFrom-Json @'
[
  {"number":"01","title":"Banco Digital: Testes em Microsserviços","subtitle":"Do conceito à prática com código executável","body":"Treinamento de QA para sistemas distribuídos.\n\nObjetivo: conectar cada conceito a um trecho real do projeto e a uma evidência automatizada.","code":"npm install\nnpm run test:all\n\n12 suítes\n123 testes"},
  {"number":"02","title":"Arquitetura do laboratório","subtitle":"Cada serviço tem uma responsabilidade e um limite claro","body":"API Gateway recebe o cliente e encaminha para Account, Payment, Risk, Notification e Fraud.\n\nO EventBus simula Kafka e o stub simula o banco externo.","code":"Mobile Client\n    ↓\nAPI Gateway :3000\n    ↓\nAccount | Payment | Risk\nNotification | Fraud\n    ↓\nEventBus → Stub :4000"},
  {"number":"03","title":"A pirâmide de testes","subtitle":"Escolha a menor prova capaz de detectar o risco","body":"Unit: regra pura e rápida.\nComponent: API isolada.\nContract: interface entre times.\nIntegration: comunicação entre serviços.\nE2E: jornada crítica completa.","code":"npm run test:unit\nnpm run test:component\nnpm run test:contract\nnpm run test:integration\nnpm run test:e2e"},
  {"number":"04","title":"Microsserviços e isolamento","subtitle":"O banco de cada serviço pertence ao próprio contexto","body":"createDb cria um store independente. O reset limpa o cenário entre testes.\n\nEsse isolamento reduz acoplamento e deixa a responsabilidade de cada serviço visível.","code":"const db = createDb('account-service');\ndb.set('accounts', id, account);\n\n// outro serviço não acessa\n// este store diretamente"},
  {"number":"05","title":"API Gateway","subtitle":"A borda protege, observa e encaminha","body":"O Gateway gera IDs, limita requisições, valida Bearer token e propaga headers.\n\nEle não deve carregar a regra de negócio do serviço downstream.","code":"app.use(correlationMiddleware);\napp.use(createRateLimiter(100, 60000));\napp.use(authMiddleware);\napp.use('/accounts', proxy(services.account));"},
  {"number":"06","title":"Testes unitários","subtitle":"Funções puras dão feedback rápido","body":"Risk Service soma scores de regras independentes.\n\nTeste também os boundaries: exatamente no limite e um centavo acima.","code":"const result = exceedsCreditLimit(1000.01, 1000);\nexpect(result.triggered).toBe(true);\nexpect(result.score).toBe(100);\n\n// sem HTTP, banco ou eventos"},
  {"number":"07","title":"Component / API Testing","subtitle":"Valide rota, status, corpo e headers","body":"Supertest chama o Express diretamente, sem abrir uma porta.\n\nO teste comprova o contrato HTTP de uma API isolada.","code":"const response = await request(app)\n  .post('/accounts')\n  .send({ ownerId: 'user-1', ownerName: 'Ana' });\n\nexpect(response.status).toBe(201);"},
  {"number":"08","title":"Contract Testing","subtitle":"Uma mudança de campo pode quebrar o consumidor","body":"O Payment Service espera status e transactionId.\n\nO cenário INVALID_CONTRACT troca status por paymentStatus e o teste detecta a quebra antes do deploy.","code":"{ transactionId: 'ext-1',\n  paymentStatus: 'APPROVED' }\n\n// esperado pelo consumer:\n// status: 'APPROVED'"},
  {"number":"09","title":"Integration Testing","subtitle":"O evento atravessa fronteiras de serviço","body":"Account publica AccountCreated. Notification consome o evento e grava uma mensagem de boas-vindas.\n\nA asserção verifica a comunicação e o efeito observado.","code":"await bus.publish('AccountCreated',\n  { accountId, ownerId },\n  { 'x-correlation-id': correlationId });\n\nexpect(notification.type)\n  .toBe('ACCOUNT_CREATED');"},
  {"number":"10","title":"EventBus, retry e DLQ","subtitle":"Falhas de consumer precisam ser observáveis","body":"O EventBus possui consumer groups, até três tentativas e uma Dead Letter Queue.\n\nOs controles de caos simulam lag e perda de mensagem.","code":"bus.subscribe('TestFailure',\n  'failing-service', async () => {\n    throw new Error('falha proposital');\n  });\n\nexpect(bus.getDLQ()).toHaveLength(1);"},
  {"number":"11","title":"Saga e consistência eventual","subtitle":"Sem rollback global: reserve, processe e confirme","body":"Account reserva o saldo. Payment processa o banco. Se houver recusa, release desfaz a reserva. Se aprovar, debit confirma.\n\nA compensação é a parte mais importante do teste.","code":"reserve → process → debit\n             ↓ falha\n           release\n\nexpect(balance.availableBalance)\n  .toBe(1000);"},
  {"number":"12","title":"Virtualização do banco externo","subtitle":"Cenários difíceis ficam repetíveis","body":"O stub simula aprovação, recusa, erro 500/503, rate limit, latência, timeout e quebra de contrato.\n\nAssim o QA controla a dependência sem chamar um banco real.","code":"setScenario('DECLINED');\nconst response = await request(stub)\n  .post('/payments')\n  .send({ amount: 300 });\n\nexpect(response.status).toBe(402);"},
  {"number":"13","title":"Chaos Engineering e Circuit Breaker","subtitle":"Pare de insistir quando a dependência está doente","body":"Após falhas consecutivas o circuito abre e bloqueia novas chamadas. Depois do período de reset, uma chamada de teste verifica a recuperação.","code":"CLOSED → OPEN\nOPEN → HALF-OPEN\nHALF-OPEN → CLOSED\n\nif (state === 'OPEN') {\n  throw { code: 'CIRCUIT_OPEN' };\n}"},
  {"number":"14","title":"Idempotência","subtitle":"Retry de rede não pode virar cobrança dupla","body":"A Idempotency-Key representa a mesma intenção. O serviço procura uma operação anterior e devolve o mesmo resultado.","code":"const existing = db.findOne('payments',\n  p => p.idempotencyKey === key);\nif (existing) {\n  return res.status(200).json({\n    ...existing, _idempotent: true\n  });\n}"},
  {"number":"15","title":"Observabilidade","subtitle":"Um ID conecta a jornada inteira","body":"Correlation ID acompanha a requisição. Trace ID e Span ID ajudam a separar a jornada e o trabalho de cada serviço.\n\nO logger produz JSON com contexto pesquisável.","code":"const correlationId =\n  req.headers['x-correlation-id']\n  || `corr-${uuidv4()}`;\n\nres.setHeader('X-Correlation-ID',\n  correlationId);"},
  {"number":"16","title":"Detecção de fraude","subtitle":"Um evento aprovado pode gerar uma nova decisão","body":"Fraud Service consome PaymentApproved e procura alto valor, alta velocidade e valores fracionados.\n\nUm sinal alto ou dois médios geram fraude.","code":"const isFraud = signals.some(\n  s => s.severity === 'HIGH'\n) || signals.filter(\n  s => s.severity === 'MEDIUM'\n).length >= 2;"},
  {"number":"17","title":"E2E: a jornada do usuário","subtitle":"Poucos testes, apenas fluxos de alto valor","body":"O E2E reúne os componentes reais: criar conta, reservar saldo, processar pagamento, compensar uma falha e notificar o usuário.","code":"POST /accounts\nPOST /accounts/:id/reserve\nPOST /payments\nGET /notifications\n\nexpect(flow).toBe('complete');"},
  {"number":"18","title":"Roteiro para a demonstração","subtitle":"Conceito → código → teste → pergunta","body":"1. Rode a pirâmide base.\n2. Abra risk-service e mostre um boundary.\n3. Rode integration e observe AccountCreated.\n4. Provoque chaos e DLQ.\n5. Feche com E2E.","code":"npm run test:pyramid\nnpm run test:integration\nnpm run test:chaos\nnpm run test:e2e\n\nPergunta: qual risco este teste prova?"}
]
'@

$ppt = New-Object -ComObject PowerPoint.Application
$ppt.Visible = $msoTrue
$presentation = $ppt.Presentations.Open($template, $msoFalse, $msoFalse, $msoFalse)
while ($presentation.Slides.Count -gt 0) { $presentation.Slides.Item(1).Delete() }
foreach ($item in $data) { Add-ContentSlide $presentation $item }
if (Test-Path $output) { Remove-Item $output -Force }
$presentation.SaveAs($output, $ppSaveAsOpenXMLPresentation)
$presentation.Close()
$ppt.Quit()
[Runtime.InteropServices.Marshal]::ReleaseComObject($presentation) | Out-Null
[Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null
Write-Output $output
