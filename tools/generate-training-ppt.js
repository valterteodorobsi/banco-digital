///***script de gerar o ptt com base no conteudo do projeto.
const pptxgen = require('pptxgenjs');

const pptx = new pptxgen();
pptx.layout = 'LAYOUT_WIDE';
pptx.author = 'Banco Digital QA Lab';
pptx.subject = 'Treinamento de testes em microsservicos';
pptx.title = 'Banco Digital - Testes em Microsservicos';
pptx.company = 'Banco Digital QA Lab';
pptx.lang = 'pt-BR';
pptx.theme = {
  headFontFace: 'Aptos Display',
  bodyFontFace: 'Aptos',
  lang: 'pt-BR'
};
pptx.defineSlideMaster({
  title: 'MASTER',
  background: { color: 'F7F4EE' },
  objects: [
    { rect: { x: 0, y: 0, w: 13.333, h: 0.15, fill: { color: '0C3B43' }, line: { color: '0C3B43' } } },
    { text: { text: 'BANCO DIGITAL  /  LABORATORIO DE QA', options: { x: 0.55, y: 7.12, w: 6, h: 0.2, fontFace: 'Aptos', fontSize: 7, color: '557176', margin: 0 } } },
    { text: { text: 'TREINAMENTO', options: { x: 11.2, y: 7.12, w: 1.55, h: 0.2, fontFace: 'Aptos', fontSize: 7, bold: true, color: 'E07A5F', align: 'right', margin: 0 } } }
  ],
  slideNumber: { x: 12.82, y: 7.1, color: '557176', fontFace: 'Aptos', fontSize: 7 }
});

const C = { ink: '173336', teal: '0C3B43', cyan: '2A9D8F', coral: 'E07A5F', yellow: 'E9C46A', cream: 'F7F4EE', white: 'FFFFFF', muted: '557176', line: 'C9D6D3', pale: 'E8F1EF', dark: '10272B', red: 'C8554D' };
const S = pptx.ShapeType;

function tx(slide, text, x, y, w, h, opts = {}) {
  slide.addText(text, { x, y, w, h, fontFace: opts.fontFace || 'Aptos', fontSize: opts.fontSize || 16, color: opts.color || C.ink, bold: opts.bold || false, italic: opts.italic || false, margin: opts.margin === undefined ? 0.06 : opts.margin, breakLine: false, fit: 'shrink', valign: opts.valign || 'mid', align: opts.align || 'left', paraSpaceAfterPt: opts.paraSpaceAfterPt || 0, bullet: opts.bullet, charSpacing: opts.charSpacing || 0, transparency: opts.transparency });
}
function box(slide, x, y, w, h, fill, radius = 0.08, line = fill) {
  slide.addShape(S.roundRect, { x, y, w, h, rectRadius: radius, fill: { color: fill }, line: { color: line, width: 0.8 } });
}
function line(slide, x1, y1, x2, y2, color = C.line, width = 1.5, dash = 'solid', endArrowType) {
  slide.addShape(S.line, { x: x1, y: y1, w: x2 - x1, h: y2 - y1, line: { color, width, dash, beginArrowType: 'none', endArrowType: endArrowType || 'none' } });
}
function title(slide, kicker, heading, desc) {
  tx(slide, kicker.toUpperCase(), 0.65, 0.52, 5.5, 0.22, { fontSize: 9, bold: true, color: C.coral, charSpacing: 1.4 });
  tx(slide, heading, 0.62, 0.82, 11.8, 0.55, { fontSize: 27, bold: true, color: C.teal });
  if (desc) tx(slide, desc, 0.65, 1.43, 11.2, 0.4, { fontSize: 12, color: C.muted });
}
function code(slide, text, x, y, w, h, label = 'CODIGO') {
  box(slide, x, y, w, h, C.dark, 0.06, C.dark);
  tx(slide, label, x + 0.2, y + 0.12, w - 0.4, 0.18, { fontSize: 8, bold: true, color: C.yellow, charSpacing: 1.2 });
  tx(slide, text, x + 0.2, y + 0.4, w - 0.4, h - 0.52, { fontFace: 'Cascadia Mono', fontSize: 10.5, color: 'E8F1EF', valign: 'top', margin: 0.02 });
}
function pill(slide, text, x, y, w, fill = C.pale, color = C.teal) {
  box(slide, x, y, w, 0.32, fill, 0.16, fill);
  tx(slide, text, x, y + 0.01, w, 0.25, { fontSize: 9, bold: true, color, align: 'center' });
}
function service(slide, name, detail, x, y, fill = C.white, accent = C.cyan) {
  box(slide, x, y, 2.05, 0.82, fill, 0.07, C.line);
  slide.addShape(S.rect, { x, y, w: 0.1, h: 0.82, fill: { color: accent }, line: { color: accent } });
  tx(slide, name, x + 0.2, y + 0.13, 1.7, 0.22, { fontSize: 12, bold: true, color: C.teal });
  tx(slide, detail, x + 0.2, y + 0.43, 1.7, 0.2, { fontSize: 8.5, color: C.muted });
}
function note(slide, text, x, y, w, h, fill = C.pale) {
  box(slide, x, y, w, h, fill, 0.06, fill);
  tx(slide, text, x + 0.18, y + 0.08, w - 0.36, h - 0.16, { fontSize: 11, color: C.teal, valign: 'top' });
}
function addSectionNumber(slide, n) { tx(slide, String(n).padStart(2, '0'), 11.75, 0.48, 0.8, 0.5, { fontSize: 26, bold: true, color: C.yellow, align: 'right' }); }

// 1
{
  const s = pptx.addSlide('MASTER');
  s.background = { color: C.teal };
  s.addShape(S.rect, { x: 0, y: 0, w: 13.333, h: 7.5, fill: { color: C.teal }, line: { color: C.teal } });
  s.addShape(S.arc, { x: 8.9, y: -1.25, w: 5.2, h: 5.2, adjustPoint: 0.25, line: { color: C.cyan, width: 3, transparency: 25 } });
  s.addShape(S.arc, { x: 9.65, y: 3.9, w: 4.1, h: 4.1, adjustPoint: 0.5, line: { color: C.coral, width: 2, transparency: 20 } });
  tx(s, 'BANCO DIGITAL', 0.72, 0.78, 5, 0.3, { fontSize: 12, bold: true, color: C.yellow, charSpacing: 2 });
  tx(s, 'Testes em\nMicrosservicos', 0.68, 1.55, 8, 1.55, { fontSize: 36, bold: true, color: C.white, valign: 'top' });
  tx(s, 'Do conceito a pratica: qualidade, resiliencia e observabilidade em um fluxo financeiro distribuido.', 0.75, 3.45, 6.25, 0.62, { fontSize: 17, color: 'D8E8E5', valign: 'top' });
  pill(s, 'SLIDES + CODIGO + DEMO', 0.75, 5.25, 2.3, C.coral, C.white);
  tx(s, 'Material de conducao do treinamento', 0.76, 6.17, 4.2, 0.3, { fontSize: 11, color: 'B8D0CD' });
  // simple bank mark
  box(s, 9.15, 1.2, 2.65, 2.65, C.white, 0.15, C.white);
  tx(s, '$', 9.82, 1.52, 1.3, 1.1, { fontSize: 62, bold: true, color: C.coral, align: 'center' });
  line(s, 9.55, 2.85, 11.4, 2.85, C.teal, 3);
  tx(s, 'QA LAB', 9.55, 3.07, 1.85, 0.3, { fontSize: 12, bold: true, color: C.teal, align: 'center', charSpacing: 1.5 });
}

// 2
{
  const s = pptx.addSlide('MASTER'); title(s, 'Abertura', 'O que vamos aprender', 'Uma jornada do teste isolado ao fluxo completo de negocio.'); addSectionNumber(s, 1);
  const items = [
    ['01', 'Pensar em camadas', 'Escolher o nivel de teste certo para cada risco.'],
    ['02', 'Testar comunicacao', 'Validar HTTP, contratos e eventos sem achismo.'],
    ['03', 'Controlar falhas', 'Simular timeout, indisponibilidade e mensagens perdidas.'],
    ['04', 'Investigar comportamento', 'Usar IDs, logs e evidencias para explicar um incidente.']
  ];
  items.forEach((it, i) => { const y = 2.15 + i * 1.05; box(s, 0.75, y, 0.72, 0.72, i % 2 ? C.coral : C.cyan); tx(s, it[0], 0.75, y + 0.17, 0.72, 0.3, { fontSize: 15, bold: true, color: C.white, align: 'center' }); tx(s, it[1], 1.75, y + 0.03, 3.5, 0.25, { fontSize: 16, bold: true, color: C.teal }); tx(s, it[2], 1.75, y + 0.35, 5.25, 0.25, { fontSize: 11, color: C.muted }); });
  note(s, 'Frase-guia da aula\n\n“Cada teste deve responder uma pergunta clara sobre o sistema.”', 8.0, 2.05, 4.15, 2.25, C.yellow);
  tx(s, 'O projeto e pequeno de proposito: a arquitetura cabe na tela, mas os problemas sao reais.', 8.25, 4.85, 3.7, 0.7, { fontSize: 15, bold: true, color: C.teal, valign: 'top' });
}

// 3
{
  const s = pptx.addSlide('MASTER'); title(s, 'Arquitetura', 'Um banco digital em miniatura', 'O cliente entra por um ponto unico e o negocio se distribui por servicos especializados.'); addSectionNumber(s, 2);
  box(s, 5.4, 1.95, 2.5, 0.52, C.teal); tx(s, 'MOBILE CLIENT', 5.4, 2.07, 2.5, 0.2, { fontSize: 12, bold: true, color: C.white, align: 'center' });
  line(s, 6.65, 2.48, 6.65, 2.85, C.coral, 2, 'solid', 'triangle');
  box(s, 5.05, 2.88, 3.2, 0.62, C.coral); tx(s, 'API GATEWAY :3000', 5.05, 3.05, 3.2, 0.22, { fontSize: 14, bold: true, color: C.white, align: 'center' });
  line(s, 6.65, 3.5, 6.65, 3.85, C.cyan, 2, 'solid', 'triangle');
  const sv = [['ACCOUNT', '3001'], ['PAYMENT', '3002'], ['RISK', '3003'], ['NOTIFICATION', '3004'], ['FRAUD', '3005']];
  sv.forEach((v, i) => { const x = 0.82 + i * 2.48; service(s, v[0], `servico :${v[1]}`, x, 4.02, C.white, i === 1 ? C.coral : C.cyan); line(s, 6.65, 3.85, x + 1.02, 4.02, C.line, 1); });
  box(s, 4.0, 5.45, 5.3, 0.58, C.yellow); tx(s, 'EVENT BUS  /  KAFKA SIMULADO', 4.0, 5.62, 5.3, 0.2, { fontSize: 13, bold: true, color: C.teal, align: 'center' });
  line(s, 6.65, 5.0, 6.65, 5.45, C.line, 1.5, 'dash', 'triangle');
  box(s, 4.7, 6.3, 3.9, 0.52, C.dark); tx(s, 'BANCO EXTERNO / STUB :4000', 4.7, 6.45, 3.9, 0.2, { fontSize: 11, bold: true, color: C.white, align: 'center' });
  tx(s, 'Âncora no codigo: services/*/index.js  +  shared/*  +  wiremock/', 0.75, 6.43, 3.4, 0.35, { fontSize: 10, color: C.muted });
}

// 4
{
  const s = pptx.addSlide('MASTER'); title(s, 'Piramide de testes', 'Quanto mais alto, mais contexto', 'A base e rapida e isolada; o topo valida valor de negocio, mas custa mais tempo e diagnostico.'); addSectionNumber(s, 3);
  const levels = [
    ['UNIT', 'regras puras', 'ms', 3.0, C.cyan],
    ['COMPONENT', 'uma API', '~100ms', 4.2, '51B7A9'],
    ['CONTRACT', 'uma interface', '~100ms', 5.4, C.yellow],
    ['INTEGRATION', 'eventos + servicos', '~500ms', 6.6, 'E89A63'],
    ['E2E', 'fluxo de negocio', 'segundos', 7.8, C.coral]
  ];
  levels.forEach((l, i) => { const y = 2.0 + i * 0.76; const x = 6.85 - i * 0.43; box(s, x, y, l[3], 0.55, l[4], 0.04, l[4]); tx(s, l[0], x + 0.17, y + 0.12, 1.5, 0.2, { fontSize: 11, bold: true, color: i < 3 ? C.teal : C.white }); tx(s, l[1], x + 2.0, y + 0.12, 2.1, 0.2, { fontSize: 11, color: i < 3 ? C.teal : C.white }); tx(s, l[2], x + l[3] - 0.95, y + 0.12, 0.75, 0.2, { fontSize: 9, bold: true, color: i < 3 ? C.teal : C.white, align: 'right' }); });
  tx(s, 'PERGUNTA DE QA', 0.8, 2.1, 2.4, 0.2, { fontSize: 9, bold: true, color: C.coral, charSpacing: 1.2 });
  tx(s, '“Qual e a menor\nprova capaz de\ndetectar este risco?”', 0.78, 2.55, 4.6, 1.2, { fontSize: 23, bold: true, color: C.teal, valign: 'top' });
  note(s, 'Execucao no projeto\n\nnpm run test:unit\nnpm run test:component\nnpm run test:contract\nnpm run test:integration\nnpm run test:e2e', 0.8, 4.35, 3.0, 1.85, C.pale);
}

// 5
{
  const s = pptx.addSlide('MASTER'); title(s, 'Arquitetura', 'Responsabilidade antes de tecnologia', 'Cada servico possui um contexto pequeno, um banco proprio e uma pergunta de qualidade.'); addSectionNumber(s, 4);
  const rows = [['ACCOUNT', 'saldo e reservas', '“o dinheiro fica consistente?”'], ['PAYMENT', 'pagamento externo', '“o retry cobra uma vez?”'], ['RISK', 'regras de risco', '“a decisao respeita os limites?”'], ['NOTIFICATION', 'consumo de eventos', '“o evento vira notificacao?”'], ['FRAUD', 'sinais de fraude', '“o padrao suspeito e detectado?”']];
  rows.forEach((r, i) => { const y = 2.0 + i * 0.75; box(s, 0.8, y, 2.0, 0.5, i === 1 ? C.coral : C.teal); tx(s, r[0], 0.8, y + 0.13, 2, 0.2, { fontSize: 11, bold: true, color: C.white, align: 'center' }); tx(s, r[1], 3.2, y + 0.13, 2.55, 0.2, { fontSize: 13, bold: true, color: C.teal }); tx(s, r[2], 6.05, y + 0.13, 4.85, 0.2, { fontSize: 12, color: C.muted }); });
  code(s, "const db = createDb('account-service');\n\n// outro servico nao acessa este store\ndb.set('accounts', id, account);", 9.0, 2.0, 3.45, 2.0, 'shared/db/index.js');
  note(s, 'Principio\n\nBanco proprio reduz acoplamento e torna o limite do servico visivel nos testes.', 9.0, 4.35, 3.45, 1.35, C.yellow);
}

// 6
{
  const s = pptx.addSlide('MASTER'); title(s, 'API Gateway', 'A borda protege e encaminha', 'O Gateway concentra preocupacoes transversais; a regra de negocio continua no servico dono.'); addSectionNumber(s, 5);
  const steps = [['1', 'Correlation ID', 'gera ou reaproveita'], ['2', 'Rate limit', 'protege a entrada'], ['3', 'Auth', 'valida Bearer token'], ['4', 'Proxy', 'encaminha e propaga']];
  steps.forEach((a, i) => { const x = 0.8 + i * 2.95; box(s, x, 2.15, 2.45, 1.35, i === 2 ? C.coral : C.pale); tx(s, a[0], x + 0.18, 2.35, 0.4, 0.35, { fontSize: 23, bold: true, color: i === 2 ? C.white : C.coral }); tx(s, a[1], x + 0.68, 2.34, 1.55, 0.25, { fontSize: 13, bold: true, color: i === 2 ? C.white : C.teal }); tx(s, a[2], x + 0.68, 2.77, 1.55, 0.28, { fontSize: 10, color: i === 2 ? 'FFE9E2' : C.muted }); if (i < 3) line(s, x + 2.45, 2.82, x + 2.88, 2.82, C.cyan, 2, 'solid', 'triangle'); });
  code(s, "const auth = req.headers['authorization'];\nif (!auth?.startsWith('Bearer ')) {\n  return res.status(401).json({ error: 'Authorization header necessario' });\n}\n\n// proxyTo propaga IDs e Idempotency-Key", 0.8, 4.25, 6.2, 1.85, 'services/api-gateway/index.js');
  note(s, 'Demonstre\n\nGET /health -> publico\nPOST /accounts sem token -> 401\nPOST /accounts com Bearer -> proxy', 7.55, 4.3, 4.55, 1.55, C.yellow);
}

// 7
{
  const s = pptx.addSlide('MASTER'); title(s, 'Unit testing', 'Regra pura = feedback rapido', 'Sem HTTP, banco ou eventos: o teste foca na decisao de negocio.'); addSectionNumber(s, 6);
  code(s, "function exceedsCreditLimit(amount, creditLimit) {\n  if (amount > creditLimit) {\n    return { triggered: true, score: 100,\n      reason: 'EXCEDE_LIMITE_CREDITO' };\n  }\n  return { triggered: false, score: 0 };\n}", 0.75, 2.0, 6.0, 2.35, 'services/risk-service/index.js');
  code(s, "test('1 centavo acima do limite', () => {\n  const result = exceedsCreditLimit(1000.01, 1000);\n  expect(result.triggered).toBe(true);\n  expect(result.score).toBe(100);\n});", 7.05, 2.0, 5.55, 1.8, 'tests/01_unit/risk.rules.test.js');
  tx(s, 'O que observar', 7.15, 4.25, 2.5, 0.25, { fontSize: 13, bold: true, color: C.coral });
  tx(s, '• casos normais\n• limites (boundary)\n• combinacao de scores\n• saida deterministica', 7.15, 4.62, 4.4, 1.0, { fontSize: 14, color: C.teal, valign: 'top' });
}

// 8
{
  const s = pptx.addSlide('MASTER'); title(s, 'Component / API', 'Testar a porta de entrada do servico', 'Supertest chama o Express diretamente, sem precisar abrir uma porta TCP.'); addSectionNumber(s, 7);
  code(s, "const response = await request(app)\n  .post('/accounts')\n  .send({ ownerId: 'user-1', ownerName: 'Ana' });\n\nexpect(response.status).toBe(201);\nexpect(response.body.status).toBe('ACTIVE');", 0.75, 2.0, 6.1, 2.05, 'tests/02_component/account.api.test.js');
  const checks = [['HTTP', 'rota e metodo'], ['STATUS', '201 / 400 / 409'], ['BODY', 'schema e valores'], ['HEADERS', 'correlation e trace']];
  checks.forEach((c, i) => { const y = 2.02 + i * 0.8; box(s, 7.55, y, 1.35, 0.52, i === 1 ? C.coral : C.cyan); tx(s, c[0], 7.55, y + 0.15, 1.35, 0.18, { fontSize: 10, bold: true, color: C.white, align: 'center' }); tx(s, c[1], 9.2, y + 0.15, 2.9, 0.18, { fontSize: 12, color: C.teal }); });
  note(s, 'O app e injetavel:\ncreateApp({ db, bus, logger })\n\nIsso permite isolar dependencias e preparar cenarios.', 7.55, 5.35, 4.55, 1.05, C.yellow);
}

// 9
{
  const s = pptx.addSlide('MASTER'); title(s, 'Contract testing', 'A interface tambem e produto', 'O consumer declara o que espera; o provider precisa continuar entregando esse contrato.'); addSectionNumber(s, 8);
  box(s, 0.8, 2.1, 3.2, 1.55, C.coral); tx(s, 'CONSUMER', 1.0, 2.4, 2.8, 0.25, { fontSize: 17, bold: true, color: C.white, align: 'center' }); tx(s, 'Payment Service', 1.0, 2.82, 2.8, 0.25, { fontSize: 13, color: 'FFE9E2', align: 'center' });
  line(s, 4.15, 2.87, 5.15, 2.87, C.teal, 2, 'solid', 'triangle');
  box(s, 5.3, 2.1, 2.65, 1.55, C.yellow); tx(s, 'CONTRATO', 5.48, 2.4, 2.3, 0.25, { fontSize: 17, bold: true, color: C.teal, align: 'center' }); tx(s, 'status + transactionId', 5.48, 2.82, 2.3, 0.25, { fontSize: 11, color: C.teal, align: 'center' });
  line(s, 8.1, 2.87, 9.1, 2.87, C.teal, 2, 'solid', 'triangle');
  box(s, 9.25, 2.1, 3.2, 1.55, C.cyan); tx(s, 'PROVIDER', 9.45, 2.4, 2.8, 0.25, { fontSize: 17, bold: true, color: C.white, align: 'center' }); tx(s, 'Banco Externo / Stub', 9.45, 2.82, 2.8, 0.25, { fontSize: 13, color: C.white, align: 'center' });
  code(s, "// provider quebra o contrato\n{ transactionId: 'ext-1',\n  paymentStatus: 'APPROVED' }\n\n// consumer espera: status", 0.8, 4.45, 5.5, 1.55, 'wiremock/stubs/payment-contract-break.json');
  note(s, 'Resultado didatico\n\nO teste “BREAKING CHANGE” passa porque detectou a quebra. Em CI real, a pipeline bloquearia o provider.', 6.85, 4.45, 5.6, 1.55, C.pale);
}

// 10
{
  const s = pptx.addSlide('MASTER'); title(s, 'Integration testing', 'Quando a mensagem atravessa fronteiras', 'Aqui o foco deixa de ser uma funcao e passa a ser a comunicacao entre servicos.'); addSectionNumber(s, 9);
  box(s, 0.8, 2.25, 2.1, 0.82, C.teal); tx(s, 'ACCOUNT', 0.8, 2.48, 2.1, 0.22, { fontSize: 14, bold: true, color: C.white, align: 'center' });
  line(s, 3.0, 2.66, 4.0, 2.66, C.cyan, 2, 'solid', 'triangle');
  box(s, 4.15, 2.25, 2.6, 0.82, C.yellow); tx(s, 'AccountCreated', 4.15, 2.48, 2.6, 0.22, { fontSize: 14, bold: true, color: C.teal, align: 'center' });
  line(s, 6.85, 2.66, 7.85, 2.66, C.cyan, 2, 'solid', 'triangle');
  box(s, 8.0, 2.25, 2.1, 0.82, C.coral); tx(s, 'NOTIFICATION', 8.0, 2.48, 2.1, 0.22, { fontSize: 12, bold: true, color: C.white, align: 'center' });
  line(s, 10.25, 2.66, 11.15, 2.66, C.cyan, 2, 'solid', 'triangle');
  box(s, 11.3, 2.25, 1.1, 0.82, C.pale); tx(s, 'EMAIL', 11.3, 2.52, 1.1, 0.2, { fontSize: 10, bold: true, color: C.teal, align: 'center' });
  code(s, "await bus.publish('AccountCreated',\n  { accountId, ownerId },\n  { 'x-correlation-id': correlationId });\n\nbus.subscribe('AccountCreated', 'notification-service',\n  async (payload, headers) => { ... });", 0.8, 4.1, 7.0, 2.0, 'shared/event-bus/index.js');
  note(s, 'Assercao\n\nA conta foi criada, o evento foi publicado e a notificacao apareceu no banco do Notification Service.', 8.4, 4.25, 3.75, 1.25, C.pale);
}

// 11
{
  const s = pptx.addSlide('MASTER'); title(s, 'Saga', 'Distribuir a transacao, compensar a falha', 'Nao ha rollback global: cada servico confirma sua parte ou executa uma acao compensatoria.'); addSectionNumber(s, 10);
  const nodes = [['1', 'RESERVE', C.cyan], ['2', 'PROCESS', C.yellow], ['3', 'DEBIT', C.coral]];
  nodes.forEach((n, i) => { const x = 0.85 + i * 3.1; box(s, x, 2.15, 2.35, 0.9, n[2]); tx(s, n[0], x + 0.18, 2.38, 0.35, 0.3, { fontSize: 22, bold: true, color: i === 1 ? C.teal : C.white }); tx(s, n[1], x + 0.65, 2.4, 1.45, 0.23, { fontSize: 14, bold: true, color: i === 1 ? C.teal : C.white }); if (i < 2) line(s, x + 2.35, 2.6, x + 2.98, 2.6, C.teal, 2, 'solid', 'triangle'); });
  line(s, 4.0, 3.12, 4.0, 4.05, C.red, 2, 'dash', 'triangle');
  box(s, 2.55, 4.2, 2.9, 0.7, C.red); tx(s, 'FALHA NO BANCO', 2.55, 4.42, 2.9, 0.22, { fontSize: 13, bold: true, color: C.white, align: 'center' });
  line(s, 5.5, 4.55, 7.05, 4.55, C.red, 2, 'solid', 'triangle');
  box(s, 7.2, 4.2, 2.65, 0.7, C.pale); tx(s, 'RELEASE', 7.2, 4.42, 2.65, 0.22, { fontSize: 14, bold: true, color: C.teal, align: 'center' });
  tx(s, 'Reserva reduz availableBalance\nRelease devolve a reserva\nDebit confirma o valor', 10.25, 2.08, 2.1, 1.2, { fontSize: 13, color: C.teal, valign: 'top' });
  code(s, "const reserve = await reserveAccount();\nconst bank = await processAtBank();\nif (!bank.approved) {\n  await releaseReservation(reserve.id);\n}", 0.85, 5.35, 6.15, 1.15, 'tests/05_saga/payment.saga.test.js');
}

// 12
{
  const s = pptx.addSlide('MASTER'); title(s, 'Virtualizacao', 'Falhas controladas sao uma ferramenta', 'O stub do banco externo transforma cenarios dificeis em testes repetiveis.'); addSectionNumber(s, 11);
  const scenarios = [['APPROVED', '200', C.cyan], ['DECLINED', '402', C.coral], ['ERROR_503', '503', C.red], ['LATENCY', 'delay', C.yellow], ['TIMEOUT', 'sem resposta', C.dark], ['INVALID_CONTRACT', 'campo errado', 'A8C9C3']];
  scenarios.forEach((a, i) => { const x = 0.85 + (i % 3) * 4.05; const y = 2.0 + Math.floor(i / 3) * 1.05; box(s, x, y, 3.45, 0.76, a[2]); tx(s, a[0], x + 0.18, y + 0.14, 2.0, 0.2, { fontSize: 11, bold: true, color: a[2] === C.yellow || a[2] === 'A8C9C3' ? C.teal : C.white }); tx(s, a[1], x + 2.15, y + 0.14, 1.1, 0.2, { fontSize: 10, color: a[2] === C.yellow || a[2] === 'A8C9C3' ? C.teal : C.white, align: 'right' }); });
  code(s, "setScenario('DECLINED');\nconst response = await request(stub)\n  .post('/payments')\n  .send({ amount: 300 });\nexpect(response.status).toBe(402);", 0.85, 4.55, 5.3, 1.55, 'tests/06_virtualization/external-bank.stub.test.js');
  note(s, 'Controle em runtime\n\ncurl -X POST localhost:4000/stub/scenario \\\n  -d \'{"scenario":"DECLINED"}\'', 6.7, 4.55, 5.35, 1.45, C.pale);
}

// 13
{
  const s = pptx.addSlide('MASTER'); title(s, 'Chaos engineering', 'Circuit breaker: falhar sem colapsar', 'Depois de falhas consecutivas, o cliente para de insistir em uma dependencia doente.'); addSectionNumber(s, 12);
  const states = [['CLOSED', 'chamadas passam', C.cyan], ['OPEN', 'fail fast', C.coral], ['HALF-OPEN', 'uma chamada teste', C.yellow]];
  states.forEach((a, i) => { const x = 0.85 + i * 4.05; box(s, x, 2.0, 3.35, 1.0, a[2]); tx(s, a[0], x, 2.25, 3.35, 0.22, { fontSize: 15, bold: true, color: i === 2 ? C.teal : C.white, align: 'center' }); tx(s, a[1], x, 2.63, 3.35, 0.2, { fontSize: 10, color: i === 2 ? C.teal : C.white, align: 'center' }); if (i < 2) line(s, x + 3.35, 2.5, x + 3.95, 2.5, C.teal, 2, 'solid', 'triangle'); });
  code(s, "async execute(fn) {\n  if (state === 'OPEN') {\n    throw Object.assign(\n      new Error('Circuit breaker OPEN'),\n      { code: 'CIRCUIT_OPEN' }\n    );\n  }\n  return fn();\n}", 0.85, 3.8, 6.0, 2.1, 'services/payment-service/index.js');
  note(s, 'Teste de resiliencia\n\n1. provoca 3 falhas\n2. verifica OPEN\n3. confirma que o banco nao e chamado\n4. aguarda reset e testa HALF-OPEN', 7.55, 3.85, 4.55, 1.7, C.yellow);
}

// 14
{
  const s = pptx.addSlide('MASTER'); title(s, 'Idempotencia', 'Retry nao pode virar cobranca dupla', 'A mesma chave representa a mesma intencao, mesmo quando a rede pede uma nova tentativa.'); addSectionNumber(s, 13);
  box(s, 0.85, 2.0, 2.65, 0.8, C.teal); tx(s, 'CLIENTE', 0.85, 2.25, 2.65, 0.2, { fontSize: 14, bold: true, color: C.white, align: 'center' });
  line(s, 3.65, 2.4, 4.45, 2.4, C.cyan, 2, 'solid', 'triangle');
  box(s, 4.6, 2.0, 3.0, 0.8, C.coral); tx(s, 'POST + pay-123', 4.6, 2.25, 3.0, 0.2, { fontSize: 14, bold: true, color: C.white, align: 'center' });
  line(s, 7.8, 2.4, 8.6, 2.4, C.cyan, 2, 'solid', 'triangle');
  box(s, 8.75, 2.0, 3.25, 0.8, C.yellow); tx(s, '1 pagamento criado', 8.75, 2.25, 3.25, 0.2, { fontSize: 14, bold: true, color: C.teal, align: 'center' });
  line(s, 6.1, 2.85, 6.1, 3.55, C.coral, 2, 'dash', 'triangle');
  box(s, 4.6, 3.7, 3.0, 0.8, C.pale); tx(s, 'RETRY + pay-123', 4.6, 3.95, 3.0, 0.2, { fontSize: 14, bold: true, color: C.teal, align: 'center' });
  line(s, 7.8, 4.1, 8.6, 4.1, C.cyan, 2, 'solid', 'triangle');
  box(s, 8.75, 3.7, 3.25, 0.8, C.pale); tx(s, 'mesmo resultado', 8.75, 3.95, 3.25, 0.2, { fontSize: 14, bold: true, color: C.teal, align: 'center' });
  code(s, "const existing = db.findOne('payments',\n  p => p.idempotencyKey === key);\nif (existing) {\n  return res.status(200).json({\n    ...existing, _idempotent: true\n  });\n}", 0.85, 5.15, 6.1, 1.4, 'services/payment-service/index.js');
  note(s, 'Pergunta para a turma\n\nO que acontece se a chave mudar no retry?\nResposta: o sistema interpreta uma nova operacao.', 7.55, 5.2, 4.55, 1.2, C.yellow);
}

// 15
{
  const s = pptx.addSlide('MASTER'); title(s, 'Observabilidade', 'Uma jornada, um fio de evidencias', 'Correlation ID conecta logs, respostas HTTP e eventos assíncronos.'); addSectionNumber(s, 14);
  const flow = [['Gateway', 'corr-abc-123'], ['Account', 'corr-abc-123'], ['EventBus', 'corr-abc-123'], ['Notify', 'corr-abc-123']];
  flow.forEach((f, i) => { const x = 0.85 + i * 3.0; box(s, x, 2.0, 2.2, 0.86, i === 0 ? C.coral : C.pale); tx(s, f[0], x, 2.18, 2.2, 0.2, { fontSize: 13, bold: true, color: i === 0 ? C.white : C.teal, align: 'center' }); tx(s, f[1], x, 2.5, 2.2, 0.18, { fontFace: 'Cascadia Mono', fontSize: 9, color: i === 0 ? 'FFE9E2' : C.muted, align: 'center' }); if (i < 3) line(s, x + 2.2, 2.43, x + 2.92, 2.43, C.cyan, 2, 'solid', 'triangle'); });
  code(s, "const correlationId =\n  req.headers['x-correlation-id']\n  || `corr-${uuidv4()}`;\n\nres.setHeader('X-Correlation-ID', correlationId);\nreq.correlationId = correlationId;", 0.85, 3.75, 5.75, 1.9, 'shared/middleware/correlation.js');
  code(s, "logger.info('ACCOUNT_CREATED', {\n  accountId: account.id,\n  correlationId: req.correlationId\n});", 7.0, 3.75, 5.0, 1.35, 'shared/logger/index.js');
  tx(s, 'Dica de investigacao', 7.0, 5.45, 2.5, 0.22, { fontSize: 12, bold: true, color: C.coral });
  tx(s, 'Filtre todos os eventos por correlationId antes de procurar “o erro”.', 7.0, 5.78, 4.75, 0.4, { fontSize: 13, color: C.teal, valign: 'top' });
}

// 16
{
  const s = pptx.addSlide('MASTER'); title(s, 'Fraude', 'Eventos podem iniciar novas decisoes', 'O Fraud Service nao precisa ser chamado pelo cliente: ele reage a PaymentApproved.'); addSectionNumber(s, 15);
  box(s, 0.85, 2.0, 2.45, 0.75, C.cyan); tx(s, 'PaymentApproved', 0.85, 2.25, 2.45, 0.2, { fontSize: 13, bold: true, color: C.white, align: 'center' });
  line(s, 3.45, 2.38, 4.25, 2.38, C.cyan, 2, 'solid', 'triangle');
  box(s, 4.4, 2.0, 2.45, 0.75, C.teal); tx(s, 'detectFraud()', 4.4, 2.25, 2.45, 0.2, { fontSize: 13, bold: true, color: C.white, align: 'center' });
  line(s, 7.0, 2.38, 7.8, 2.38, C.cyan, 2, 'solid', 'triangle');
  box(s, 7.95, 2.0, 2.45, 0.75, C.yellow); tx(s, 'fraud-checks', 7.95, 2.25, 2.45, 0.2, { fontSize: 13, bold: true, color: C.teal, align: 'center' });
  line(s, 10.55, 2.38, 11.35, 2.38, C.cyan, 2, 'solid', 'triangle');
  box(s, 11.5, 2.0, 1.0, 0.75, C.coral); tx(s, 'ALERTA', 11.5, 2.25, 1.0, 0.2, { fontSize: 9, bold: true, color: C.white, align: 'center' });
  const signals = [['HIGH_AMOUNT', '>= R$ 10.000'], ['HIGH_VELOCITY', '5+ em 60s'], ['FRACTIONED', 'valores proximos']];
  signals.forEach((a, i) => { const y = 3.45 + i * 0.72; box(s, 0.85, y, 2.55, 0.48, i === 0 ? C.coral : C.pale); tx(s, a[0], 1.02, y + 0.13, 1.25, 0.17, { fontSize: 9, bold: true, color: i === 0 ? C.white : C.teal }); tx(s, a[1], 2.25, y + 0.13, 0.95, 0.17, { fontSize: 9, color: i === 0 ? 'FFE9E2' : C.muted, align: 'right' }); });
  code(s, "const isFraud = signals.some(s => s.severity === 'HIGH')\n  || signals.filter(s => s.severity === 'MEDIUM').length >= 2;\n\nreturn { isFraud, signals, riskLevel };", 4.05, 3.35, 6.7, 1.7, 'services/fraud-service/index.js');
  note(s, 'Boa pergunta de teste\n\nUm evento aprovado ainda pode gerar uma decisao posterior de fraude. Estados do negocio evoluem.', 4.05, 5.35, 6.7, 0.95, C.yellow);
}

// 17
{
  const s = pptx.addSlide('MASTER'); title(s, 'E2E', 'O fluxo que o usuario reconhece', 'Poucos testes no topo: apenas jornadas de alto valor, com todos os componentes reais.'); addSectionNumber(s, 16);
  const flow = [['CRIAR\nCONTA', C.teal], ['RESERVAR\nSALDO', C.cyan], ['PROCESSAR\nPAGAMENTO', C.coral], ['NOTIFICAR', C.yellow]];
  flow.forEach((f, i) => { const x = 0.78 + i * 3.1; box(s, x, 2.05, 2.35, 1.05, f[1]); tx(s, f[0], x, 2.31, 2.35, 0.45, { fontSize: 15, bold: true, color: i === 3 ? C.teal : C.white, align: 'center' }); if (i < 3) line(s, x + 2.35, 2.58, x + 2.96, 2.58, C.teal, 2, 'solid', 'triangle'); });
  note(s, 'E2E 1\n\nConta criada -> notificacao de boas-vindas', 0.8, 4.05, 3.55, 1.0, C.pale);
  note(s, 'E2E 2\n\nReserva -> processamento -> saldo consistente', 4.85, 4.05, 3.55, 1.0, C.pale);
  note(s, 'E2E 3\n\nFalha -> compensacao -> saldo restaurado', 8.9, 4.05, 3.55, 1.0, C.yellow);
  tx(s, 'Arquivo de referencia: tests/10_e2e/complete-payment.e2e.test.js', 0.8, 5.8, 6.4, 0.3, { fontSize: 11, color: C.muted });
}

// 18
{
  const s = pptx.addSlide('MASTER'); title(s, 'Conducao', 'Do slide para o VS Code', 'Uma sequencia pratica para transformar a apresentacao em demonstracao.'); addSectionNumber(s, 17);
  const demo = [
    ['1', 'Rode a base', 'npm run test:pyramid', 'mostre unit, component e contract'],
    ['2', 'Abra o risco', 'services/risk-service/index.js', 'compare funcao e teste boundary'],
    ['3', 'Mostre eventos', 'npm run test:integration', 'acompanhe AccountCreated'],
    ['4', 'Provoque falha', 'npm run test:chaos', 'observe circuit breaker e DLQ'],
    ['5', 'Feche com negocio', 'npm run test:e2e', 'mostre a jornada completa']
  ];
  demo.forEach((d, i) => { const y = 1.95 + i * 0.82; box(s, 0.8, y, 0.5, 0.5, i === 3 ? C.coral : C.teal); tx(s, d[0], 0.8, y + 0.14, 0.5, 0.2, { fontSize: 13, bold: true, color: C.white, align: 'center' }); tx(s, d[1], 1.55, y + 0.1, 1.35, 0.22, { fontSize: 13, bold: true, color: C.teal }); tx(s, d[2], 3.25, y + 0.1, 3.25, 0.22, { fontFace: 'Cascadia Mono', fontSize: 10, color: C.coral }); tx(s, d[3], 7.0, y + 0.1, 4.8, 0.22, { fontSize: 11, color: C.muted }); });
  note(s, 'Ritmo sugerido\n\nConceito (5 min) -> codigo (5 min) -> teste (5 min) -> pergunta para a turma (2 min)', 0.8, 6.25, 11.2, 0.55, C.yellow);
}

// 19
{
  const s = pptx.addSlide('MASTER'); title(s, 'Fechamento', 'Checklist do QA Architect', 'A qualidade aparece quando as perguntas certas encontram evidencias executaveis.'); addSectionNumber(s, 18);
  const checks = ['servicos e limites mapeados', 'contratos sincronos e assincronos', 'stub para dependencia externa', 'timeout, retry e circuit breaker', 'idempotencia em repeticoes', 'correlation ID nos fluxos', 'Saga com compensacao', 'E2E somente nos fluxos criticos'];
  checks.forEach((c, i) => { const col = i < 4 ? 0 : 1; const row = i % 4; const x = 0.9 + col * 5.85; const y = 2.05 + row * 0.78; box(s, x, y, 0.42, 0.42, i === 6 ? C.coral : C.cyan); tx(s, 'OK', x, y + 0.11, 0.42, 0.15, { fontSize: 8, bold: true, color: C.white, align: 'center' }); tx(s, c, x + 0.62, y + 0.09, 4.9, 0.22, { fontSize: 14, color: C.teal }); });
  box(s, 2.6, 5.75, 8.1, 0.65, C.teal); tx(s, 'A melhor evidencia e o teste que explica o comportamento.', 2.6, 5.95, 8.1, 0.22, { fontSize: 16, bold: true, color: C.white, align: 'center' });
}

// 20
{
  const s = pptx.addSlide('MASTER');
  s.background = { color: C.dark };
  s.addShape(S.rect, { x: 0, y: 0, w: 13.333, h: 7.5, fill: { color: C.dark }, line: { color: C.dark } });
  tx(s, 'BANCO DIGITAL  /  QA LAB', 0.75, 0.8, 5, 0.25, { fontSize: 11, bold: true, color: C.yellow, charSpacing: 1.7 });
  tx(s, 'Agora abra o codigo.', 0.72, 1.7, 7.4, 0.75, { fontSize: 35, bold: true, color: C.white });
  tx(s, 'npm run test:all', 0.78, 3.0, 4.3, 0.55, { fontFace: 'Cascadia Mono', fontSize: 21, bold: true, color: C.cyan });
  tx(s, 'O sistema explica a teoria.\nO teste prova a teoria.', 0.78, 4.45, 5.8, 0.8, { fontSize: 20, color: 'D8E8E5', valign: 'top' });
  s.addShape(S.arc, { x: 8.65, y: 0.7, w: 3.6, h: 3.6, line: { color: C.coral, width: 3 } });
  s.addShape(S.arc, { x: 9.45, y: 1.5, w: 2.0, h: 2.0, line: { color: C.yellow, width: 2 } });
  tx(s, 'QA', 9.2, 2.0, 2.5, 0.65, { fontSize: 38, bold: true, color: C.white, align: 'center' });
  tx(s, 'fim da apresentacao  /  inicio da investigacao', 7.7, 6.55, 4.8, 0.25, { fontSize: 10, color: '8CB4B0', align: 'right' });
}

(async () => {
  await pptx.writeFile({ fileName: 'Banco-Digital-Treinamento-QA.pptx' });
})();
