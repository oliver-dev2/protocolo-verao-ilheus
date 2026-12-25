'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../lib.js');

// Registro gerado de verdade pelo banco (função verao_registrar), com o código calculado em SQL.
const REG_DO_BANCO = {
  id: '0001', docs: { 'anexo-i': 'pendente', 'id-foto': 'recebido', 'cert-fiscal': 'recebido', 'pontuacao-atividade': 'na' },
  lote: 3, nome: 'José da Conceição Ávila', tipo: 'pf', polos: ['Praça Cairu', 'Praça Misael Tavares'],
  codigo: 'AFE9-68CB-AF55-32DD', status: 'ativa', versao: 1, versaoEm: '2026-12-21T13:48:43.032Z', categoria: 'Alimentos',
  documento: '52998224725', historico: [], protocolo: 'VERAO-2026-0001',
  atendenteId: '00000000-0000-0000-0000-0000000000aa', registradoEm: '2026-12-21T13:48:43.032Z',
};

test('CPF: válidos, inválidos e máscara', () => {
  assert.equal(V.validarCpf('529.982.247-25'), true);
  assert.equal(V.validarCpf('52998224726'), false);
  assert.equal(V.validarCpf('111.111.111-11'), false);
  assert.equal(V.validarCpf('123'), false);
});
test('CNPJ: válido e inválido', () => {
  assert.equal(V.validarCnpj('11.222.333/0001-81'), true);
  assert.equal(V.validarCnpj('11.222.333/0001-82'), false);
  assert.equal(V.validarCnpj('00000000000000'), false);
});
test('soDigitos e máscara parcial (Edital 11.2)', () => {
  assert.equal(V.soDigitos(' 529.982.247-25 '), '52998224725');
  assert.equal(V.mascararDoc('52998224725'), '***.982.247-**');
  assert.equal(V.mascararDoc('11222333000181'), '**.222.333/****-**');
});
test('lotes 1 a 10, com quem pode se inscrever', () => {
  assert.equal(V.LOTES.length, 10);
  assert.equal(V.LOTES.find(l => l.n === 10).nome, 'Litorânea');
  assert.deepEqual(V.LOTES.find(l => l.n === 10).tipos, ['pf', 'mei']);
  assert.ok(V.docsExigidos(10, 'pf', 'Artesanato').some(d => d.id === 'pontuacao-cadunico'));
  assert.equal(V.LOTES.find(l => l.n === 9).nome, 'Expo Ilhéus');
  assert.equal(V.LOTES.find(l => l.n === 9).vagas, null);
  assert.deepEqual(V.LOTES.find(l => l.n === 9).tipos, ['pf', 'mei', 'pj', 'coletivo']);
  assert.deepEqual(V.LOTES.find(l => l.n === 8).tipos, ['pf', 'mei']);
  assert.equal(V.LOTES.find(l => l.n === 8).vagas, 25);
  assert.deepEqual(V.LOTES.find(l => l.n === 6).tipos, ['mei', 'pj']);
  assert.deepEqual(V.LOTES.find(l => l.n === 7).tipos, ['coletivo']);
  assert.deepEqual(V.LOTES.find(l => l.n === 1).tipos, ['pf', 'mei']);
  assert.equal(V.LOTES.find(l => l.n === 4).polos[0], 'Praça Rui Barbosa');
});
test('documentos exigidos: base, MEI, alimentos, lote 6 e lote 7', () => {
  const ids = (l, t, c) => V.docsExigidos(l, t, c).map(d => d.id);
  assert.ok(ids(1, 'pf', 'Variedades').includes('id-foto'));
  assert.ok(!ids(1, 'pf', 'Variedades').includes('ccmei'));
  assert.ok(ids(1, 'mei', 'Variedades').includes('ccmei'));
  assert.ok(ids(3, 'pf', 'Alimentos').includes('licenca-sanitaria'));
  assert.ok(!ids(3, 'pf', 'Artesanato').includes('licenca-sanitaria'));
  assert.ok(ids(6, 'pj', 'Cama elástica').includes('laudo-art'));
  assert.ok(ids(6, 'pj', 'Cama elástica').includes('seguro'));
  assert.ok(ids(7, 'coletivo', 'Economia criativa').includes('expositores'));
  assert.ok(ids(2, 'pf', 'Sorvete').includes('licenca-sanitaria'));
  const exig = V.docsExigidos(2, 'pf', 'Sorvete');
  assert.equal(exig.find(d => d.id === 'boas-praticas').opcional, true);
  assert.ok(!exig.find(d => d.id === 'licenca-sanitaria').opcional);
  const csv = V.paraCsv([{ lote: 2, tipo: 'pf', categoria: 'Sorvete', docs: { 'boas-praticas': 'pendente' }, polos: [] }], {});
  assert.ok(!csv.includes('boas práticas de manipulação'));
  assert.ok(ids(1, 'pf', 'Frutas').includes('pontuacao-cadunico'));
  assert.ok(!ids(6, 'pj', 'Cama elástica').includes('pontuacao-cadunico'));
  assert.ok(ids(8, 'pf', 'Alimentos').includes('licenca-sanitaria'));
  assert.ok(!ids(8, 'pf', 'Variedades').includes('licenca-sanitaria'));
});

test('código de verificação do JS é idêntico ao calculado pelo banco', async () => {
  assert.equal(await V.codigoDoRegistro(REG_DO_BANCO), REG_DO_BANCO.codigo);
});
test('código: formato e sensibilidade a qualquer mudança', async () => {
  const c = await V.codigoDoRegistro(REG_DO_BANCO);
  assert.match(c, /^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
  assert.notEqual(await V.codigoDoRegistro({ ...REG_DO_BANCO, nome: 'José da Conceição Avila' }), c);
  assert.notEqual(await V.codigoDoRegistro({ ...REG_DO_BANCO, docs: { ...REG_DO_BANCO.docs, 'anexo-i': 'recebido' } }), c);
  assert.notEqual(await V.codigoDoRegistro({ ...REG_DO_BANCO, polos: ['Praça Misael Tavares', 'Praça Cairu'] }), c);
});

test('verificar: válido, substituído, inválido, anulado e adulterado', async () => {
  const reg = { ...REG_DO_BANCO };
  assert.equal((await V.verificar(reg, 'afe9 68cb af55 32dd')).estado, 'valido');
  assert.equal((await V.verificar(reg, '0000-0000-0000-0000')).estado, 'invalido');
  const v2 = { ...reg, versao: 2, codigo: '1111-2222-3333-4444', historico: [{ versao: 1, codigo: reg.codigo }] };
  const sub = await V.verificar(v2, reg.codigo);
  assert.equal(sub.estado, 'substituido');
  assert.equal(sub.versaoAtual, 2);
  assert.equal((await V.verificar({ ...reg, status: 'anulada' }, reg.codigo)).estado, 'anulada');
  const adulterado = { ...reg, nome: 'Adulterado direto no banco' };
  assert.equal((await V.verificar(adulterado, reg.codigo)).integro, false);
  assert.equal((await V.verificar(reg, reg.codigo)).integro, true);
});

test('CSV: separador ponto e vírgula, aspas e CPF completo; versão publicável com CPF oculto', () => {
  const reg = { id: '0001', protocolo: 'VERAO-2026-0001', registradoEm: '2026-12-21T12:00:00.000Z', lote: 1, tipo: 'pf', categoria: 'Frutas', nome: 'Ana "A" Silva; Jr', documento: '52998224725', polos: ['Ruas do Centro'], status: 'ativa', versao: 1, docs: {} };
  const csv = V.paraCsv([reg], {});
  assert.match(csv.split('\n')[1], /"Ana ""A"" Silva; Jr"/);
  assert.match(csv, /529\.982\.247-25/);
  const pub = V.paraCsv([reg], {}, { publicavel: true });
  assert.doesNotMatch(pub, /529\.982\.247-25/);
  assert.match(pub, /\*\*\*\.982\.247-\*\*/);
});

test('datas: prazo em horário de Salvador e formatação', () => {
  const j = { inicio: '2026-12-16T08:00', fim: '2026-12-18T23:59' };
  assert.equal(V.dentroDoPrazo(j, new Date('2026-12-17T15:00:00Z')), true);
  assert.equal(V.dentroDoPrazo(j, new Date('2026-12-19T03:00:00Z')), false); // 00:00 do dia 19 em Salvador
  assert.equal(V.dentroDoPrazo(j, new Date('2026-12-19T01:00:00Z')), true);  // 22:00 do dia 18 em Salvador
  assert.match(V.formatarDataHora('2026-12-21T13:48:43.032Z'), /21\/12\/2026.*10:48:43/);
});

test('pedido indeferido aparece na situação das exportações', () => {
  const reg = { protocolo: 'VERAO-2026-0002', lote: 1, tipo: 'pf', categoria: 'Frutas', nome: 'Ana', documento: '52998224725', status: 'ativa', indeferimento: 'Mesmo núcleo familiar', docs: {} };
  const completo = V.paraCsv([reg], {});
  assert.ok(completo.includes(';Indeferida;') && completo.includes('Mesmo núcleo familiar'));
  const pub = V.paraCsv([reg], {}, { publicavel: true });
  assert.ok(pub.endsWith(';Indeferida') && !pub.includes('núcleo'));
});

test('dashboard: mesmos números dos relatórios', () => {
  const reg = (lote, extra) => ({ lote, tipo: 'pf', categoria: 'Alimentos', docs: {}, versao: 1, atendenteId: 'a', status: 'ativa', ...extra });
  const d = V.painel([
    reg(3), reg(3, { docs: { 'anexo-i': 'pendente' }, versao: 2 }),
    reg(2, { docs: { 'boas-praticas': 'pendente' }, atendenteId: 'b', foraDoPrazo: true }),
    reg(5, { indeferimento: 'x' }), reg(5, { status: 'anulada' }),
  ]);
  assert.deepEqual([d.ativas, d.indeferidas, d.anuladas, d.pendentes, d.completas, d.foraDoPrazo, d.corrigidas], [3, 1, 1, 1, 2, 1, 1]);
  assert.deepEqual(d.lotes.find(l => l.n === 3), { n: 3, nome: 'Praça Misael Tavares', vagas: 28, total: 2, pendentes: 1 });
  assert.equal(d.lotes.length, 10);
  assert.deepEqual(d.atendentes, [['a', 4], ['b', 1]]);
});
