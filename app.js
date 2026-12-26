/* Tela do sistema de protocolo. A lógica de dados fica em lib.js (global Verao). */
(function () {
  'use strict';
  const V = window.Verao;
  const $ = id => document.getElementById(id);
  const TZ = 'America/Bahia';

  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else if (v === true) e.setAttribute(k, '');
        else if (v !== false && v != null) e.setAttribute(k, v);
      }
    }
    for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
    return e;
  }

  const S = {
    sb: null, papel: null, sessao: null,
    me: { id: null, nome: '', admin: false }, podeEscrever: false,
    config: {}, regs: [], nomes: {}, editId: null, docsSel: {}, ocupado: false, aba: 'nova',
  };

  // ---------- acessos que não precisam justificar registro fora do prazo nem correção ----------
  // Identificador do usuário no Supabase. O registro continua marcado como "fora do prazo" e com histórico de versões.
  const DISPENSADOS = ['cc0c8440-8139-4989-8699-ae331ca8630c'];
  const dispensaMotivo = () => DISPENSADOS.includes(S.me.id);

  // ---------- configuração ----------
  const janela = () => S.config.janela || { inicio: '2026-12-21T09:00', fim: '2026-12-25T14:00' };
  const cfgLote = n => ((S.config.lotes || {})[n]) || {};
  const loteAtivo = n => cfgLote(n).ativo !== false;
  const polosDe = n => { const p = cfgLote(n).polos; return p && p.length ? p : V.lotePorNumero(n).polos; };
  const lotesAtivos = () => V.LOTES.filter(l => loteAtivo(l.n));

  // ---------- nomes dos servidores (a tabela verao_equipe guarda id e nome) ----------
  async function resolverNomes() { /* já carregados com a equipe */ }
  const nomeDe = id => S.nomes[id] || 'servidor(a) da SDEI';
  const mapaNomes = () => { const m = {}; for (const r of S.regs) { m[r.atendenteId] = nomeDe(r.atendenteId); } return m; };

  // ---------- avisos ----------
  function aviso(tipo, texto, ms) {
    const f = el('div', { class: 'faixa faixa-' + tipo, role: 'status' }, el('p', { text: texto }));
    $('avisos').append(f);
    if (ms) setTimeout(() => f.remove(), ms);
    return f;
  }
  const fmt = iso => V.formatarDataHora(iso);
  const tipoNome = t => V.TIPOS[t] || t;

  // ---------- abas ----------
  function irPara(nome) {
    S.aba = nome;
    for (const b of document.querySelectorAll('.abas button')) b.setAttribute('aria-selected', String(b.dataset.aba === nome));
    for (const s of document.querySelectorAll('main > .secao')) s.hidden = s.id !== 'sec-' + nome;
    renderAba();
  }
  function renderAba() {
    if (S.aba === 'lista') renderLista();
    else if (S.aba === 'dash') renderDashboard();
    else if (S.aba === 'rel') renderRelatorios();
    else if (S.aba === 'admin') renderAdmin(false);
  }

  // ---------- cabeçalho ----------
  function renderTopo() {
    const agora = new Date();
    $('relogio').textContent = agora.toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const dentro = V.dentroDoPrazo(janela(), agora);
    const p = $('prazo');
    p.className = 'chip ' + (dentro ? 'ok' : 'warn');
    p.textContent = dentro ? 'Dentro do prazo' : 'Fora do prazo configurado';
    $('alerta-prazo').hidden = dentro || !!S.editId || dispensaMotivo();
    if (!dentro) $('alerta-prazo-txt').textContent = 'A janela configurada vai de ' + fmtLocal(janela().inicio) + ' a ' + fmtLocal(janela().fim) + '. O registro será aceito, mas fica marcado como fora do prazo e exige motivo.';
    // relógio deste computador atrasado em relação a registros já feitos
    const ultimo = S.regs.reduce((m, r) => (r.registradoEm > m ? r.registradoEm : m), '');
    const atrasado = ultimo && agora.getTime() < new Date(ultimo).getTime() - 120000;
    let f = $('aviso-relogio');
    if (atrasado && !f) { f = aviso('erro', 'A data e a hora deste computador estão atrasadas em relação a registros já feitos. Ajuste o relógio do computador antes de registrar, porque a hora do protocolo vem dele.'); f.id = 'aviso-relogio'; }
    if (!atrasado && f) f.remove();
  }
  const fmtLocal = s => { if (!s) return ''; const [d, h] = s.split('T'); const [a, m, di] = d.split('-'); return di + '/' + m + '/' + a + ' ' + (h || ''); };

  function renderUsuario() {
    const u = $('usuario');
    if (!S.sb) { u.className = 'chip err'; u.textContent = 'Sem conexão'; return; }
    if (!S.sessao) { u.className = 'chip'; u.textContent = 'Não conectado'; $('sair').hidden = true; return; }
    u.className = 'chip ok';
    u.textContent = (S.me.nome || S.sessao.user.email) + (S.me.admin ? ' · Editor' : '');
    $('sair').hidden = false;
    $('aba-admin').hidden = !S.me.admin;
  }

  // ---------- formulário ----------
  function opcoes(sel, itens, vazio) {
    sel.replaceChildren();
    if (vazio != null) sel.append(el('option', { value: '', text: vazio }));
    for (const [v, t] of itens) sel.append(el('option', { value: v, text: t }));
  }
  function manterValor(sel, anterior) { if (anterior && [...sel.options].some(o => o.value === anterior)) sel.value = anterior; }

  function popularLotes() {
    const sel = $('f-lote'), ant = sel.value;
    opcoes(sel, lotesAtivos().map(l => [String(l.n), 'Lote ' + l.n + ' - ' + l.nome]), 'Selecione');
    manterValor(sel, ant);
    const fl = $('filtro-lote'), antF = fl.value;
    opcoes(fl, V.LOTES.map(l => [String(l.n), 'Lote ' + l.n]), 'Todos');
    manterValor(fl, antF);
  }

  function onLote() {
    const n = Number($('f-lote').value), L = V.lotePorNumero(n);
    const tipoAnt = $('f-tipo').value, catAnt = $('f-categoria').value;
    const p1 = $('f-polo1').value, p2 = $('f-polo2').value, p3 = $('f-polo3').value;
    if (!L) {
      opcoes($('f-tipo'), [], 'Escolha o lote'); opcoes($('f-categoria'), [], 'Escolha o lote');
      for (const i of [1, 2, 3]) opcoes($('f-polo' + i), [], 'Escolha o lote');
    } else {
      opcoes($('f-tipo'), L.tipos.map(t => [t, tipoNome(t)]), L.tipos.length > 1 ? 'Selecione' : null);
      manterValor($('f-tipo'), tipoAnt);
      opcoes($('f-categoria'), L.categorias.map(c => [c, c]), L.categorias.length > 1 ? 'Selecione' : null);
      manterValor($('f-categoria'), catAnt);
      const ps = polosDe(n).map(p => [p, p]);
      opcoes($('f-polo1'), ps, ps.length > 1 ? 'Selecione' : null);
      opcoes($('f-polo2'), ps, 'Sem 2ª preferência');
      opcoes($('f-polo3'), ps, 'Sem 3ª preferência');
      manterValor($('f-polo1'), p1); manterValor($('f-polo2'), p2); manterValor($('f-polo3'), p3);
      $('f-polo2').hidden = $('f-polo3').hidden = ps.length < 2;
    }
    $('bloco-ingresso').hidden = n !== 6;
    onTipo();
  }

  function onTipo() {
    const t = $('f-tipo').value, n = Number($('f-lote').value);
    const pj = t === 'pj' || t === 'coletivo';
    $('rot-doc').textContent = pj ? 'CNPJ' : 'CPF';
    $('bloco-cnpj').hidden = t !== 'mei';
    $('rot-cnpj').textContent = 'CNPJ do MEI' + (n === 6 ? ' (obrigatório no Lote 6)' : ' (opcional)');
    $('bloco-rg').hidden = $('bloco-nasc').hidden = pj;
    $('bloco-rep-nome').hidden = $('bloco-rep-cpf').hidden = !pj;
    renderDocs();
    verificarNucleo();
  }

  // documentos
  const GRUPOS = [['habilitacao', 'Habilitação'], ['alimentos', 'Alimentos e bebidas'], ['lote6', 'Lote 6, recreação e lazer'], ['lote7', 'Lote 7, coletivo'], ['pontuacao', 'Comprovantes de pontuação (opcionais)']];
  const ROT = { recebido: 'Recebido', pendente: 'Falta entregar', na: 'Não se aplica' };
  function docsAtuais() {
    const lote = Number($('f-lote').value), tipo = $('f-tipo').value, cat = $('f-categoria').value;
    if (!lote || !tipo || !cat) return null;
    return V.docsExigidos(lote, tipo, cat);
  }
  function renderDocs() {
    const box = $('docs'), lista = docsAtuais();
    box.replaceChildren();
    if (!lista) { box.append(el('p', { class: 'dica', text: 'Escolha o lote, quem se inscreve e a categoria para ver os documentos exigidos.' })); resumoDocs(); return; }
    for (const [g, titulo] of GRUPOS) {
      const itens = lista.filter(d => d.grupo === g);
      if (!itens.length) continue;
      const grupo = el('div', { class: 'grupo-docs' }, el('h3', { text: titulo }));
      for (const d of itens) {
        if (!(d.id in S.docsSel) && (g === 'pontuacao' || d.opcional)) S.docsSel[d.id] = 'na';
        const seg = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': d.rotulo });
        for (const v of ['recebido', 'pendente', 'na']) {
          seg.append(el('label', { class: 's-' + v }, el('input', { type: 'radio', name: 'doc-' + d.id, value: v, checked: S.docsSel[d.id] === v }), ROT[v]));
        }
        grupo.append(el('div', { class: 'doc', 'data-id': d.id }, el('span', { class: 'doc-nome', text: d.rotulo + (d.opcional ? ' (opcional)' : '') }), seg));
      }
      box.append(grupo);
    }
    resumoDocs();
  }
  function resumoDocs() {
    const lista = docsAtuais();
    if (!lista) { $('resumo-docs').textContent = ''; return; }
    const c = { recebido: 0, pendente: 0, na: 0, sem: 0 };
    for (const d of lista) c[S.docsSel[d.id] || 'sem']++;
    $('resumo-docs').textContent = c.recebido + ' recebidos, ' + c.pendente + ' faltando, ' + c.na + ' não se aplicam' + (c.sem ? ', ' + c.sem + ' sem marca' : '');
  }

  // núcleo familiar (Edital 4.3): avisa quando telefone ou endereço já constam em outra inscrição
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function verificarNucleo() {
    const tel = V.soDigitos($('f-tel').value), end = norm($('f-endereco').value);
    // ao corrigir, as inscrições já indeferidas não contam contra a que está sendo editada
    const outros = S.regs.filter(r => r.status !== 'anulada' && r.id !== S.editId && !(S.editId && r.indeferimento) &&
      ((tel.length >= 8 && V.soDigitos(r.telefone) === tel) || (end.length >= 12 && norm(r.endereco) === end)));
    const jaIndeferida = !!S.editId && !!(S.regs.find(r => r.id === S.editId) || {}).indeferimento;
    $('alerta-nucleo').hidden = !outros.length && !jaIndeferida;
    if (outros.length) $('alerta-nucleo-txt').textContent = 'Telefone ou endereço já consta em: ' + outros.map(r => r.protocolo + (r.indeferimento ? ' (indeferida)' : '')).join(', ') + '. É admitida uma inscrição por núcleo familiar.';
    else if (jaIndeferida) $('alerta-nucleo-txt').textContent = 'Esta inscrição está registrada como indeferida por núcleo familiar.';
    if ($('alerta-nucleo').hidden) { $('f-nucleo').checked = false; $('f-nucleo-indef').checked = false; $('f-motivo-indef').value = ''; }
    $('bloco-indef').hidden = !$('f-nucleo-indef').checked;
    if (!$('bloco-indef').hidden && !$('f-motivo-indef').value && outros.length) {
      $('f-motivo-indef').value = 'Há outra inscrição do mesmo núcleo familiar (' + outros.map(r => r.protocolo).join(', ') + '). O Edital admite uma única inscrição por núcleo familiar (item 4.3).';
    }
  }

  // leitura e validação
  function lerForm() {
    const v = id => $(id).value.trim();
    const erros = [];
    const err = (campo, msg) => erros.push({ campo, msg });
    const lote = Number($('f-lote').value), tipo = $('f-tipo').value, cat = $('f-categoria').value;
    const L = V.lotePorNumero(lote);
    const pj = tipo === 'pj' || tipo === 'coletivo';
    if (!L || !loteAtivo(lote)) err('f-lote', 'Escolha o lote.');
    else if (!L.tipos.includes(tipo)) err('f-tipo', 'Escolha quem se inscreve. Este lote aceita: ' + L.tipos.map(tipoNome).join(', ') + '.');
    if (!cat) err('f-categoria', 'Escolha a categoria.');
    const polos = [v('f-polo1'), v('f-polo2'), v('f-polo3')].filter(Boolean);
    if (!polos.length) err('f-polo1', 'Escolha ao menos o polo de 1ª preferência.');
    if (new Set(polos).size !== polos.length) err('f-polo2', 'Não repita o mesmo polo nas preferências.');
    if (v('f-nome').length < 3) err('f-nome', 'Informe o nome completo ou a razão social.');
    const doc = V.soDigitos($('f-doc').value);
    if (pj ? !V.validarCnpj(doc) : !V.validarCpf(doc)) err('f-doc', (pj ? 'CNPJ' : 'CPF') + ' inválido. Confira os dígitos.');
    const cnpj = V.soDigitos($('f-cnpj').value);
    if (tipo === 'mei') {
      if (lote === 6 && !cnpj) err('f-cnpj', 'No Lote 6, informe o CNPJ do MEI.');
      else if (cnpj && !V.validarCnpj(cnpj)) err('f-cnpj', 'CNPJ do MEI inválido.');
    }
    if (!pj) { if (!v('f-rg')) err('f-rg', 'Informe o RG e o órgão emissor.'); if (!v('f-nasc')) err('f-nasc', 'Informe a data de nascimento.'); }
    const repCpf = V.soDigitos($('f-rep-cpf').value);
    if (pj) { if (v('f-rep-nome').length < 3) err('f-rep-nome', 'Informe o nome do representante legal.'); if (!V.validarCpf(repCpf)) err('f-rep-cpf', 'CPF do representante inválido.'); }
    if (v('f-endereco').length < 5) err('f-endereco', 'Informe o endereço completo.');
    if (V.soDigitos($('f-tel').value).length < 10) err('f-tel', 'Informe o telefone com DDD.');
    if (v('f-email') && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('f-email'))) err('f-email', 'E-mail inválido.');
    if (!v('f-atividade')) err('f-atividade', 'Descreva a atividade e os produtos.');
    if (!v('f-barraca')) err('f-barraca', 'Informe se solicita barraca municipal.');
    if (!v('f-pcd')) err('f-pcd', 'Informe se concorre à vaga para pessoa com deficiência.');

    const lista = docsAtuais() || [];
    const docs = {}; let sem = 0;
    for (const d of lista) { const s = S.docsSel[d.id]; if (!s) sem++; else docs[d.id] = s; }
    document.querySelectorAll('#docs .doc').forEach(r => r.classList.toggle('sem-marca', !S.docsSel[r.dataset.id]));
    if (sem) err('docs', 'Marque a situação de cada documento (' + sem + ' sem marca).');

    const edicao = !!S.editId;
    const fora = !V.dentroDoPrazo(janela(), new Date());
    if (!edicao && fora && !dispensaMotivo() && v('f-motivo-prazo').length < 3) err('f-motivo-prazo', 'Informe o motivo do registro fora do prazo.');
    const indeferir = !$('alerta-nucleo').hidden && $('f-nucleo-indef').checked;
    if (!$('alerta-nucleo').hidden && !$('f-nucleo').checked && !indeferir) err('f-nucleo', 'Escolha uma das duas opções do núcleo familiar.');
    if (indeferir && v('f-motivo-indef').length < 3) err('f-motivo-indef', 'Informe o motivo do indeferimento.');
    if (edicao && !dispensaMotivo() && v('f-motivo-correcao').length < 3) err('f-motivo-correcao', 'Informe o motivo da correção.');

    const dados = {
      lote, tipo, categoria: cat, nome: v('f-nome'), fantasia: v('f-fantasia'), documento: doc, cnpj: tipo === 'mei' ? cnpj : '',
      rg: pj ? '' : v('f-rg'), nascimento: pj ? '' : v('f-nasc'), repNome: pj ? v('f-rep-nome') : '', repCpf: pj ? repCpf : '',
      endereco: v('f-endereco'), telefone: v('f-tel'), email: v('f-email'), polos, atividade: v('f-atividade'),
      dimensoes: v('f-dimensoes'), barracaMunicipal: v('f-barraca'), auxiliar: v('f-auxiliar'), pcd: v('f-pcd'),
      ingresso: lote === 6 ? v('f-ingresso') : '', observacoes: v('f-obs'), docs,
      foraDoPrazo: edicao ? undefined : fora, motivoPrazo: edicao ? undefined : (fora ? v('f-motivo-prazo') : ''),
      nucleoConferido: !$('alerta-nucleo').hidden && $('f-nucleo').checked,
      indeferimento: indeferir ? v('f-motivo-indef') : '',
    };
    for (const k of Object.keys(dados)) if (dados[k] === undefined) delete dados[k];
    return { dados, erros };
  }

  function mostrarErros(erros) {
    const ul = $('erros');
    ul.replaceChildren();
    document.querySelectorAll('.invalido').forEach(e => e.classList.remove('invalido'));
    for (const e of erros) { ul.append(el('li', { text: e.msg })); const c = $(e.campo); if (c && c.classList) c.classList.add('invalido'); }
    ul.hidden = !erros.length;
    if (erros.length) { const c = $(erros[0].campo); if (c && c.focus && c.id !== 'docs') c.focus(); else ul.scrollIntoView({ block: 'center' }); }
  }

  function limparForm() {
    $('form').reset();
    S.docsSel = {}; S.editId = null;
    $('banner-edicao').hidden = true; $('bloco-correcao').hidden = true;
    $('registrar').textContent = 'Registrar inscrição e gerar protocolo';
    $('erros').hidden = true;
    document.querySelectorAll('.invalido').forEach(e => e.classList.remove('invalido'));
    popularLotes(); onLote(); renderTopo(); verificarNucleo();
  }

  function preencher(reg) {
    limparForm();
    $('f-lote').value = String(reg.lote); onLote();
    $('f-tipo').value = reg.tipo; $('f-categoria').value = reg.categoria;
    ['f-polo1', 'f-polo2', 'f-polo3'].forEach((id, i) => { $(id).value = (reg.polos || [])[i] || ''; });
    const m = { 'f-nome': 'nome', 'f-fantasia': 'fantasia', 'f-doc': 'documento', 'f-cnpj': 'cnpj', 'f-rg': 'rg', 'f-nasc': 'nascimento', 'f-rep-nome': 'repNome', 'f-rep-cpf': 'repCpf', 'f-endereco': 'endereco', 'f-tel': 'telefone', 'f-email': 'email', 'f-atividade': 'atividade', 'f-dimensoes': 'dimensoes', 'f-barraca': 'barracaMunicipal', 'f-auxiliar': 'auxiliar', 'f-pcd': 'pcd', 'f-ingresso': 'ingresso', 'f-obs': 'observacoes' };
    for (const [id, campo] of Object.entries(m)) $(id).value = reg[campo] || '';
    S.docsSel = { ...(reg.docs || {}) };
    S.editId = reg.id;
    $('edicao-protocolo').textContent = reg.protocolo;
    $('banner-edicao').hidden = false; $('bloco-correcao').hidden = dispensaMotivo();
    $('registrar').textContent = 'Salvar correção (nova versão)';
    onTipo(); renderTopo();
    verificarNucleo();
    if (reg.indeferimento) { $('f-nucleo-indef').checked = true; $('f-motivo-indef').value = reg.indeferimento; $('bloco-indef').hidden = false; }
    else if (reg.nucleoConferido) $('f-nucleo').checked = true;
  }

  async function aoEnviar(ev) {
    ev.preventDefault();
    if (S.ocupado) return;
    if (!S.sb || !S.podeEscrever) { mostrarErros([{ campo: 'registrar', msg: 'Este acesso não permite gravar. Entre com a sua conta de servidor da SDEI.' }]); return; }
    const { dados, erros } = lerForm();
    mostrarErros(erros);
    if (erros.length) return;
    S.ocupado = true; $('registrar').disabled = true;
    try {
      let r;
      if (S.editId) r = await chamar('verao_corrigir', { p_id: S.editId, p: dados, p_motivo: $('f-motivo-correcao').value.trim() });
      else r = await chamar('verao_registrar', { p: dados });
      if (!r.ok) {
        if (r.motivo === 'duplicado') {
          const e = r.existente;
          mostrarErros([{ campo: 'f-doc', msg: 'Este CPF/CNPJ já tem a inscrição ' + e.protocolo + ' (Lote ' + e.lote + '), registrada em ' + fmt(e.registradoEm) + '. O Edital admite um único lote por CPF ou CNPJ. Abra a inscrição na aba Inscrições.' }]);
        } else mostrarErros([{ campo: 'registrar', msg: r.motivo === 'anulada' ? 'Esta inscrição foi anulada e não pode ser corrigida.' : 'Inscrição não encontrada.' }]);
        return;
      }
      const reg = r.registro;
      const edit = !!S.editId;
      S.regs = [...S.regs.filter(x => x.id !== reg.id), reg].sort((a, b) => (a.id < b.id ? -1 : 1));
      aposRegs();
      limparForm();
      aviso('ok', (edit ? 'Correção salva em ' : 'Protocolo emitido: ') + reg.protocolo + (edit ? ' (versão ' + reg.versao + ').' : '.'), 10000);
      abrirComprovante(reg);
    } catch (e) {
      const txt = 'Não foi possível confirmar a gravação (' + ((e && (e.message || e.code)) || 'erro') + '). Antes de repetir, confira na aba Inscrições se o protocolo foi emitido.';
      mostrarErros([{ campo: 'registrar', msg: txt }]);
    } finally { S.ocupado = false; $('registrar').disabled = false; }
  }

  async function chamar(fn, args) {
    const { data, error } = await S.sb.rpc(fn, args);
    if (error) throw error;
    return data;
  }

  // ---------- janela ----------
  function abrirModal(titulo, corpo, acoes) {
    $('modal-titulo').textContent = titulo;
    $('modal-corpo').replaceChildren(corpo);
    $('modal-acoes').replaceChildren(...acoes);
    $('modal').hidden = false;
    $('modal-fechar').focus();
  }
  function fecharModal() { $('modal').hidden = true; }

  // ---------- comprovante ----------
  const AVISO_LEGAL = 'Este comprovante atesta o recebimento da inscrição e dos documentos listados. Não significa habilitação nem seleção, que dependem da análise da Comissão, nos termos do Edital. Pendências podem ser complementadas no prazo de recurso (Edital 4.4).';

  const AVISO_INDEFERIDO = 'Este comprovante atesta o recebimento do pedido de inscrição e dos documentos listados. O pedido foi INDEFERIDO pelo motivo indicado. Cabe recurso à Comissão no prazo previsto no Edital.';
  const avisoDe = reg => (reg.indeferimento ? AVISO_INDEFERIDO : AVISO_LEGAL);

  function dadosComprovante(reg) {
    const exig = V.docsExigidos(reg.lote, reg.tipo, reg.categoria);
    const recebidos = exig.filter(d => (reg.docs || {})[d.id] === 'recebido').map(d => d.rotulo);
    const pendentes = exig.filter(d => !d.opcional && (reg.docs || {})[d.id] === 'pendente').map(d => d.rotulo);
    const L = V.lotePorNumero(reg.lote);
    const pj = reg.tipo === 'pj' || reg.tipo === 'coletivo';
    const linhas = [
      ['Requerente', reg.nome],
      ['Tipo', tipoNome(reg.tipo)],
      [pj ? 'CNPJ' : 'CPF', V.mascararDoc(reg.documento)],
      ['Lote', 'Lote ' + reg.lote + (L ? ' - ' + L.nome : '')],
      ['Categoria', reg.categoria],
      ['Polos (preferência)', (reg.polos || []).map((p, i) => (i + 1) + 'º ' + p).join('; ')],
    ];
    return { linhas, recebidos, pendentes, atendente: nomeDe(reg.atendenteId), cab: S.config.cabecalho || {} };
  }

  function textoComprovante(reg) {
    const d = dadosComprovante(reg);
    const t = ['COMPROVANTE DE INSCRIÇÃO', 'Chamamento Público - Projeto Verão Ilhéus 2026/2027', 'Prefeitura Municipal de Ilhéus - SDEI', ''];
    t.push('Protocolo: ' + reg.protocolo, 'Data e hora do registro: ' + fmt(reg.registradoEm) + (reg.versao > 1 ? ' (versão ' + reg.versao + ', ' + fmt(reg.versaoEm) + ')' : ''));
    if (reg.indeferimento) t.push('', 'SITUAÇÃO: PEDIDO INDEFERIDO', 'Motivo: ' + reg.indeferimento, '');
    for (const [a, b] of d.linhas) t.push(a + ': ' + b);
    t.push('', 'Documentos recebidos:', ...(d.recebidos.length ? d.recebidos.map(x => '- ' + x) : ['- nenhum']));
    if (d.pendentes.length) t.push('', 'Pendentes (a complementar no prazo de recurso):', ...d.pendentes.map(x => '- ' + x));
    t.push('', 'Código de verificação: ' + reg.codigo, 'Atendido por: ' + d.atendente);
    if (d.cab.endereco || d.cab.contato) t.push([d.cab.endereco, d.cab.contato].filter(Boolean).join(' | '));
    t.push('', avisoDe(reg));
    return t.join('\n');
  }

  function gerarPdf(reg) {
    const lib = window.jspdf;
    if (!lib || !lib.jsPDF) throw new Error('pdf_indisponivel');
    const d = dadosComprovante(reg);
    const doc = new lib.jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 18, LARG = W - 2 * M;
    let y = 16;
    const precisa = h => { if (y + h > 285) { doc.addPage(); y = 18; } };
    const centro = (t, tam, neg) => { doc.setFont('helvetica', neg ? 'bold' : 'normal'); doc.setFontSize(tam); doc.text(t, W / 2, y, { align: 'center' }); y += tam * 0.42 + 1.6; };
    const par = (t, tam, neg, mono) => {
      doc.setFont(mono ? 'courier' : 'helvetica', neg ? 'bold' : 'normal'); doc.setFontSize(tam);
      for (const l of doc.splitTextToSize(t, LARG)) { precisa(tam * 0.5); doc.text(l, M, y); y += tam * 0.45 + 1.2; }
    };
    const titulo = t => { precisa(12); y += 3; doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(t.toUpperCase(), M, y); y += 1.5; doc.setDrawColor(150); doc.line(M, y, W - M, y); y += 4.5; };

    centro('ESTADO DA BAHIA', 9, true);
    centro('PREFEITURA MUNICIPAL DE ILHÉUS', 11, true);
    centro('SECRETARIA MUNICIPAL DE DESENVOLVIMENTO ECONÔMICO E INOVAÇÃO', 8.5, false);
    y += 3;
    centro('COMPROVANTE DE INSCRIÇÃO', 15, true);
    centro('Chamamento Público - Projeto Verão Ilhéus 2026/2027', 10.5, false);
    y += 3;
    doc.setDrawColor(13, 90, 82); doc.setLineWidth(0.7); doc.rect(M, y, LARG, 24);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.text('NÚMERO DO PROTOCOLO', W / 2, y + 6, { align: 'center' });
    doc.setFont('courier', 'bold'); doc.setFontSize(22); doc.text(reg.protocolo, W / 2, y + 15, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text('Registrado em ' + fmt(reg.registradoEm) + (reg.versao > 1 ? '  |  versão ' + reg.versao + ' em ' + fmt(reg.versaoEm) : ''), W / 2, y + 21, { align: 'center' });
    doc.setLineWidth(0.2); y += 31;
    if (reg.indeferimento) {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
      const ls = doc.splitTextToSize('Motivo: ' + reg.indeferimento, LARG - 10);
      const alt = 14 + ls.length * 4.6;
      doc.setDrawColor(170, 30, 30); doc.setLineWidth(0.7); doc.rect(M, y - 3, LARG, alt);
      doc.setTextColor(170, 30, 30); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text('PEDIDO INDEFERIDO', W / 2, y + 4, { align: 'center' });
      doc.setTextColor(0, 0, 0); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.text(ls, M + 5, y + 10);
      doc.setLineWidth(0.2); y += alt + 3;
    }

    titulo('Dados da inscrição');
    for (const [a, b] of d.linhas) { precisa(7); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.text(a + ':', M, y); doc.setFont('helvetica', 'normal'); const ls = doc.splitTextToSize(b || '-', LARG - 42); doc.text(ls, M + 42, y); y += ls.length * 4.6 + 1; }

    titulo('Documentos recebidos');
    if (d.recebidos.length) for (const x of d.recebidos) par('[x] ' + x, 9.5); else par('Nenhum documento recebido.', 9.5);
    if (d.pendentes.length) { titulo('Pendentes de entrega'); par('Podem ser complementados no prazo de recurso (Edital 4.4).', 9); for (const x of d.pendentes) par('[ ] ' + x, 9.5); }

    titulo('Verificação');
    par('Código de verificação:', 9.5, true);
    par(reg.codigo, 14, true, true);
    par('Atendido por: ' + d.atendente, 9.5);
    par('Para conferir a autenticidade, apresente este comprovante à SDEI com o protocolo e o código acima.', 9);
    y += 3;
    par(avisoDe(reg), 8.5);
    if (d.cab.endereco || d.cab.contato) { y += 2; par([d.cab.endereco, d.cab.contato].filter(Boolean).join('  |  '), 8.5); }
    return doc.output('blob');
  }

  async function baixar(nome, dados) {
    try {
      const blob = dados instanceof Blob ? dados : new Blob([dados], { type: nome.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: nome });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return true;
    } catch (e) {
      aviso('erro', 'Não foi possível salvar o arquivo (' + ((e && e.message) || 'erro') + ').', 8000);
      return false;
    }
  }

  function blocoProtocolo(reg) {
    return el('div', { class: 'bloco-prot' },
      el('div', { class: 'rotulo', text: 'Número do protocolo' }),
      el('div', { class: 'numero', text: reg.protocolo }),
      el('div', { class: 'meta', text: 'Registrado em ' + fmt(reg.registradoEm) + (reg.versao > 1 ? ' | versão ' + reg.versao + ' em ' + fmt(reg.versaoEm) : '') }));
  }
  function lista(itens) { return itens.length ? el('ul', null, itens.map(i => el('li', { text: i }))) : el('p', { class: 'dica', text: 'Nenhum.' }); }

  async function abrirComprovante(reg) {
    await resolverNomes([reg.atendenteId]);
    const d = dadosComprovante(reg);
    const corpo = el('div', null,
      blocoProtocolo(reg),
      reg.indeferimento ? el('p', { class: 'faixa faixa-erro', text: 'PEDIDO INDEFERIDO. Motivo: ' + reg.indeferimento }) : null,
      el('dl', { class: 'ficha' }, d.linhas.flatMap(([a, b]) => [el('dt', { text: a }), el('dd', { text: b || '-' })])),
      el('h3', { text: 'Documentos recebidos' }), lista(d.recebidos),
      d.pendentes.length ? [el('h3', { text: 'Pendentes de entrega' }), lista(d.pendentes)] : null,
      el('h3', { text: 'Verificação' }),
      el('p', null, 'Código: ', el('span', { class: 'codigo', text: reg.codigo })),
      el('p', { text: 'Atendido por: ' + d.atendente }),
      el('p', { class: 'aviso-legal', text: avisoDe(reg) }),
      el('div', { id: 'copia-area' }));
    abrirModal('Comprovante de inscrição', corpo, [
      el('button', { type: 'button', class: 'btn btn-pri', onclick: async () => { try { const b = gerarPdf(reg); await baixar('Comprovante-' + reg.protocolo + (reg.versao > 1 ? '-v' + reg.versao : '') + '.pdf', b); } catch (_) { aviso('erro', 'Não foi possível gerar o PDF agora. Use "Copiar texto".', 8000); } } }, 'Baixar PDF'),
      el('button', { type: 'button', class: 'btn btn-sec', onclick: () => copiarTexto(textoComprovante(reg)) }, 'Copiar texto'),
      el('button', { type: 'button', class: 'btn btn-sec', onclick: () => { fecharModal(); abrirDetalhe(reg.id); } }, 'Ver inscrição'),
    ]);
  }

  async function copiarTexto(texto) {
    const area = $('copia-area');
    try { await navigator.clipboard.writeText(texto); area.replaceChildren(el('p', { class: 'faixa faixa-ok', text: 'Texto copiado. Cole na mensagem ao requerente.' })); }
    catch (_) {
      const ta = el('textarea', { class: 'copia', readonly: true }); ta.value = texto;
      area.replaceChildren(el('p', { class: 'dica', text: 'Não foi possível copiar sozinho. Selecione o texto abaixo e copie.' }), ta);
      ta.focus(); ta.select();
    }
  }

  // ---------- lista e detalhe ----------
  const situacao = r => (r.status === 'anulada' ? ['err', 'Anulada'] : r.indeferimento ? ['err', 'Indeferida'] : ['ok', 'Ativa']);
  const pendentesDe = r => V.docsExigidos(r.lote, r.tipo, r.categoria).filter(d => !d.opcional && (r.docs || {})[d.id] === 'pendente');

  function renderLista() {
    const q = norm($('q').value), qd = V.soDigitos($('q').value), lote = $('filtro-lote').value, sit = $('filtro-sit').value;
    let rs = S.regs.filter(r => {
      if (lote && String(r.lote) !== lote) return false;
      if (sit === 'ativa' && (r.status === 'anulada' || r.indeferimento)) return false;
      if (sit === 'indeferida' && (r.status === 'anulada' || !r.indeferimento)) return false;
      if (sit === 'anulada' && r.status !== 'anulada') return false;
      if (sit === 'pendencia' && !pendentesDe(r).length) return false;
      if (sit === 'completa' && (r.status === 'anulada' || pendentesDe(r).length)) return false;
      if (sit === 'fora' && !r.foraDoPrazo) return false;
      if (q && !(norm(r.protocolo + ' ' + r.nome + ' ' + r.fantasia).includes(q) || (qd.length >= 3 && (r.documento.includes(qd) || r.id.includes(qd))))) return false;
      return true;
    }).slice().reverse();
    const total = rs.length; rs = rs.slice(0, 300);
    $('lista-info').textContent = total + ' inscrição(ões) encontrada(s)' + (total > 300 ? ', mostrando as 300 mais recentes. Refine a busca.' : '.');
    const corpo = $('corpo'); corpo.replaceChildren();
    for (const r of rs) {
      const [cls, rot] = situacao(r), pend = pendentesDe(r).length;
      const abrir = () => abrirDetalhe(r.id);
      corpo.append(el('tr', { class: 'clicavel', tabindex: '0', onclick: abrir, onkeydown: e => { if (e.key === 'Enter') abrir(); } },
        el('td', { class: 'prot', text: r.protocolo }), el('td', { text: fmt(r.registradoEm) }), el('td', { text: String(r.lote) }),
        el('td', { text: r.nome }), el('td', { text: V.mascararDoc(r.documento) }),
        el('td', null, pend ? el('span', { class: 'selo warn', text: pend + ' pendente(s)' }) : el('span', { class: 'selo ok', text: 'Completa' })),
        el('td', null, el('span', { class: 'selo ' + cls, text: rot }), r.foraDoPrazo ? [' ', el('span', { class: 'selo warn', text: 'Fora do prazo' })] : null)));
    }
    if (!rs.length) corpo.append(el('tr', null, el('td', { colspan: '7', class: 'dica', text: 'Nenhuma inscrição para este filtro.' })));
  }

  async function abrirDetalhe(id) {
    const reg = S.regs.find(r => r.id === id);
    if (!reg) return;
    await resolverNomes([reg.atendenteId, ...(reg.historico || []).flatMap(h => [h.por, h.substituidaPor]), reg.anulacao && reg.anulacao.por]);
    const pj = reg.tipo === 'pj' || reg.tipo === 'coletivo';
    const campos = [
      ['Nome ou razão social', reg.nome], ['Nome social ou fantasia', reg.fantasia], ['Tipo', tipoNome(reg.tipo)],
      [pj ? 'CNPJ' : 'CPF', V.formatarDoc(reg.documento)], ['CNPJ do MEI', V.formatarDoc(reg.cnpj)], ['RG e órgão emissor', reg.rg], ['Nascimento', reg.nascimento ? reg.nascimento.split('-').reverse().join('/') : ''],
      ['Representante', reg.repNome ? reg.repNome + ' (CPF ' + V.formatarDoc(reg.repCpf) + ')' : ''],
      ['Endereço', reg.endereco], ['Telefone', reg.telefone], ['E-mail', reg.email],
      ['Lote', 'Lote ' + reg.lote + ' - ' + (V.lotePorNumero(reg.lote) || {}).nome], ['Categoria', reg.categoria],
      ['Polos', (reg.polos || []).map((p, i) => (i + 1) + 'º ' + p).join('; ')], ['Atividade e produtos', reg.atividade], ['Dimensões', reg.dimensoes],
      ['Barraca municipal', reg.barracaMunicipal], ['Auxiliar', reg.auxiliar], ['Vaga para pessoa com deficiência', reg.pcd], ['Preço do ingresso', reg.ingresso],
      ['Observações', reg.observacoes], ['Atendido por', nomeDe(reg.atendenteId)], ['Código de verificação', reg.codigo],
      ['Fora do prazo', reg.foraDoPrazo ? 'Sim' + (reg.motivoPrazo ? '. Motivo: ' + reg.motivoPrazo : '') : ''],
    ].filter(([, v]) => v);
    const exig = V.docsExigidos(reg.lote, reg.tipo, reg.categoria);
    const por = st => exig.filter(d => !(d.opcional && st === 'pendente') && (reg.docs || {})[d.id] === st).map(d => d.rotulo);
    const hist = (reg.historico || []).map(h => 'Versão ' + h.versao + ' (código ' + h.codigo + ') substituída em ' + fmt(h.substituidaEm) + ' por ' + nomeDe(h.substituidaPor) + (h.motivo ? '. Motivo: ' + h.motivo : '.'));
    const corpo = el('div', null,
      blocoProtocolo(reg),
      reg.status === 'anulada' ? el('p', { class: 'faixa faixa-erro', text: 'Anulada em ' + fmt(reg.anulacao.em) + ' por ' + nomeDe(reg.anulacao.por) + '. Motivo: ' + reg.anulacao.motivo }) : null,
      reg.status !== 'anulada' && reg.indeferimento ? el('p', { class: 'faixa faixa-erro', text: 'Pedido indeferido. Motivo: ' + reg.indeferimento }) : null,
      el('dl', { class: 'ficha' }, campos.flatMap(([a, b]) => [el('dt', { text: a }), el('dd', { text: String(b) })])),
      el('h3', { text: 'Documentos recebidos' }), lista(por('recebido')),
      el('h3', { text: 'Pendentes de entrega' }), lista(por('pendente')),
      hist.length ? [el('h3', { text: 'Histórico de correções' }), lista(hist)] : null,
      el('div', { id: 'area-anular' }));
    const acoes = [el('button', { type: 'button', class: 'btn btn-pri', onclick: () => abrirComprovante(reg) }, 'Comprovante')];
    if (reg.status !== 'anulada' && S.podeEscrever) {
      acoes.push(el('button', { type: 'button', class: 'btn btn-sec', onclick: () => { fecharModal(); preencher(reg); irPara('nova'); window.scrollTo(0, 0); } }, 'Corrigir dados'));
      if (S.me.admin) acoes.push(el('button', { type: 'button', class: 'btn btn-perigo', onclick: () => formAnular(reg) }, 'Anular inscrição'));
    }
    abrirModal('Inscrição ' + reg.protocolo, corpo, acoes);
  }

  function formAnular(reg) {
    const area = $('area-anular');
    const motivo = el('input', { type: 'text', id: 'anular-motivo', maxlength: '200' });
    const msg = el('p', { class: 'dica' });
    area.replaceChildren(
      el('h3', { text: 'Anular inscrição' }),
      el('p', { class: 'dica', text: 'A inscrição continua registrada com o número do protocolo, marcada como anulada. O CPF/CNPJ fica livre para nova inscrição. Isso não pode ser desfeito aqui.' }),
      el('label', { class: 'campo' }, 'Motivo da anulação', motivo), msg,
      el('div', { class: 'acoes' }, el('button', { type: 'button', class: 'btn btn-perigo', onclick: async (ev) => {
        if (motivo.value.trim().length < 3) { msg.textContent = 'Informe o motivo da anulação.'; motivo.focus(); return; }
        ev.target.disabled = true;
        try {
          const r = await chamar('verao_anular', { p_id: reg.id, p_motivo: motivo.value.trim() });
          msg.textContent = r.ok ? 'Inscrição anulada.' : 'Não foi possível anular (' + r.motivo + ').';
          if (r.ok) { S.regs = S.regs.map(x => (x.id === r.registro.id ? r.registro : x)); aposRegs(); setTimeout(() => { fecharModal(); }, 900); }
        } catch (e) { msg.textContent = 'Não foi possível confirmar a anulação. Confira a lista antes de tentar de novo.'; ev.target.disabled = false; }
      } }, 'Confirmar anulação')));
    motivo.focus();
  }

  // ---------- verificar ----------
  async function aoVerificar() {
    const bruto = $('v-prot').value.trim(), cod = $('v-cod').value.trim();
    const res = $('v-res'); res.replaceChildren();
    const m = bruto.match(/(\d{1,4})\s*$/);
    if (!m) { res.append(el('div', { class: 'vres err' }, 'Digite o número do protocolo.')); return; }
    const reg = S.regs.find(r => r.id === m[1].padStart(4, '0'));
    if (!reg) { res.append(el('div', { class: 'vres err' }, el('strong', { text: 'Protocolo não encontrado.' }), el('p', { text: 'Confira o número no comprovante. Se a inscrição foi feita há poucos segundos, aguarde e tente de novo.' }))); return; }
    if (!cod) { res.append(el('div', { class: 'vres err' }, 'Digite o código de verificação.')); return; }
    await resolverNomes([reg.atendenteId]);
    const v = await V.verificar(reg, cod);
    const caixa = (cls, titulo, ...linhas) => el('div', { class: 'vres ' + cls }, el('strong', { text: titulo }), linhas.map(l => el('p', { text: l })));
    const resumo = reg.protocolo + ' | ' + reg.nome + ' | Lote ' + reg.lote + ' | registrado em ' + fmt(reg.registradoEm) + ' por ' + nomeDe(reg.atendenteId);
    if (v.estado === 'valido' && reg.indeferimento) res.append(caixa('warn', 'Comprovante válido de um pedido INDEFERIDO', resumo, 'Motivo: ' + reg.indeferimento, 'Versão ' + reg.versao + ' da inscrição.'));
    else if (v.estado === 'valido') res.append(caixa('ok', 'Comprovante válido', resumo, 'Versão ' + reg.versao + ' da inscrição.'));
    else if (v.estado === 'substituido') res.append(caixa('warn', 'Comprovante de uma versão anterior', resumo, 'A inscrição foi corrigida depois. A versão atual é a ' + v.versaoAtual + ', com o código ' + reg.codigo + '. Peça o comprovante atualizado.'));
    else if (v.estado === 'anulada') res.append(caixa('err', 'Inscrição anulada', resumo, 'Anulada em ' + fmt(reg.anulacao.em) + '. Motivo: ' + reg.anulacao.motivo));
    else res.append(caixa('err', 'O código não confere com este protocolo', resumo, 'Pode ter sido digitado errado ou o comprovante foi alterado. Confira com cuidado.'));
    if (!v.integro) res.append(caixa('err', 'Atenção: dados gravados divergem do código', 'Os dados guardados deste protocolo não batem com o código registrado na emissão. Houve alteração fora do sistema. Avise o responsável.'));
  }

  // ---------- dashboard ----------
  function renderDashboard() {
    const d = V.painel(S.regs);
    const kpi = (rotulo, n, cls) => el('div', { class: 'kpi ' + (cls || '') }, el('span', { text: rotulo }), el('strong', { text: String(n) }));
    $('dash-kpis').replaceChildren(
      kpi('Inscrições ativas', d.ativas, 'kpi-destaque'), kpi('Completas', d.completas, 'kpi-ok'), kpi('Com documento pendente', d.pendentes, 'kpi-pend'),
      kpi('Indeferidas', d.indeferidas), kpi('Anuladas', d.anuladas), kpi('Fora do prazo', d.foraDoPrazo), kpi('Corrigidas (v2+)', d.corrigidas));

    const pct = n => d.ativas ? Math.round(n / d.ativas * 100) : 0;
    const linha = (cls, rotulo, n) => el('li', null, el('span', { class: 'chave ' + cls }), el('span', { text: rotulo }), el('strong', { text: n + ' (' + pct(n) + '%)' }));
    const fim = d.ativas ? d.completas / d.ativas * 100 : 0;
    const fatias = !d.ativas ? 'var(--line) 0 100%' : !d.pendentes ? 'var(--serie-ok) 0 100%' : !d.completas ? 'var(--serie-pend) 0 100%'
      : 'var(--surface) 0 .4%, var(--serie-ok) .4% ' + (fim - .4) + '%, var(--surface) ' + (fim - .4) + '% ' + (fim + .4) + '%, var(--serie-pend) ' + (fim + .4) + '% 99.6%, var(--surface) 99.6% 100%';
    $('dash-rosca').replaceChildren(
      el('div', { class: 'rosca', style: 'background:conic-gradient(' + fatias + ')', role: 'img', 'aria-label': pct(d.completas) + '% das inscrições ativas estão completas' },
        el('div', null, el('strong', { text: pct(d.completas) + '%' }), el('span', { text: 'completas' }))),
      el('ul', null, linha('chave-ok', 'Completas', d.completas), linha('chave-pend', 'Com pendência', d.pendentes)));

    const largura = (n, max) => 'width:' + (n / max * 100) + '%';
    const maxL = Math.max(1, ...d.lotes.map(l => l.total));
    $('dash-lotes').replaceChildren(...d.lotes.map(l => {
      const completas = l.total - l.pendentes;
      return el('div', { class: 'linha-barra', title: 'Lote ' + l.n + ': ' + completas + ' completa(s), ' + l.pendentes + ' com pendência' },
        el('div', { class: 'linha-rotulo' }, el('strong', { text: 'Lote ' + l.n }), el('span', { text: l.nome + (loteAtivo(l.n) ? '' : ' (desativado)') })),
        el('div', { class: 'trilho' },
          completas ? el('span', { class: 'seg-ok', style: largura(completas, maxL) }) : null,
          l.pendentes ? el('span', { class: 'seg-pend', style: largura(l.pendentes, maxL) }) : null),
        el('div', { class: 'linha-valor' }, el('strong', { text: String(l.total) }), el('span', { text: l.vagas == null ? 'vagas a definir' : 'para ' + l.vagas + ' vaga(s)' })));
    }));

    const maxA = Math.max(1, ...d.atendentes.map(a => a[1]));
    $('dash-atend').replaceChildren(...(d.atendentes.length ? d.atendentes.map(([id, n]) =>
      el('div', { class: 'linha-barra curta', title: nomeDe(id) + ': ' + n },
        el('div', { class: 'linha-rotulo' }, el('span', { text: nomeDe(id) })),
        el('div', { class: 'trilho' }, el('span', { class: 'seg-ok', style: largura(n, maxA) })),
        el('div', { class: 'linha-valor' }, el('strong', { text: String(n) })))) : [el('p', { class: 'dica', text: 'Nenhuma inscrição ainda.' })]));
  }

  // ---------- relatórios ----------
  function renderRelatorios() {
    const validas = S.regs.filter(r => r.status !== 'anulada');
    const ativas = validas.filter(r => !r.indeferimento);
    const resumo = [['Inscrições ativas', ativas.length], ['Indeferidas', validas.length - ativas.length], ['Anuladas', S.regs.length - validas.length], ['Com documento pendente', ativas.filter(r => pendentesDe(r).length).length], ['Fora do prazo', ativas.filter(r => r.foraDoPrazo).length], ['Corrigidas (v2+)', ativas.filter(r => r.versao > 1).length]];
    $('rel-resumo').replaceChildren(...resumo.map(([t, n]) => el('div', null, el('strong', { text: String(n) }), el('span', { text: t }))));
    const maxL = Math.max(1, ...V.LOTES.map(l => ativas.filter(r => r.lote === l.n).length));
    const t = $('tab-lotes'); t.replaceChildren(
      el('thead', null, el('tr', null, ['Lote', 'Local', 'Vagas', 'Inscrições', '', 'Com pendência'].map((h, i) => el('th', { class: i === 2 || i === 3 || i === 5 ? 'num' : '', text: h })))),
      el('tbody', null, V.LOTES.map(l => {
        const rs = ativas.filter(r => r.lote === l.n);
        return el('tr', null, el('td', { text: String(l.n) }), el('td', { text: l.nome + (loteAtivo(l.n) ? '' : ' (desativado)') }), el('td', { class: 'num', text: String(l.vagas ?? 'a definir') }), el('td', { class: 'num', text: String(rs.length) }),
          el('td', null, el('span', { class: 'barra', style: 'width:' + Math.round(rs.length / maxL * 120) + 'px' })), el('td', { class: 'num', text: String(rs.filter(r => pendentesDe(r).length).length) }));
      })));
    const por = {}; for (const r of S.regs) por[r.atendenteId] = (por[r.atendenteId] || 0) + 1;
    resolverNomes(Object.keys(por)).then(() => {
      const ta = $('tab-atend'); ta.replaceChildren(
        el('thead', null, el('tr', null, el('th', { text: 'Servidor(a)' }), el('th', { class: 'num', text: 'Inscrições (último atendimento)' }))),
        el('tbody', null, Object.entries(por).sort((a, b) => b[1] - a[1]).map(([id, n]) => el('tr', null, el('td', { text: nomeDe(id) }), el('td', { class: 'num', text: String(n) })))));
    });
  }
  async function exportar(publicavel) {
    $('exp-msg').textContent = '';
    await resolverNomes(S.regs.map(r => r.atendenteId));
    const csv = '\ufeff' + V.paraCsv(S.regs, mapaNomes(), { publicavel });
    const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
    const ok = await baixar((publicavel ? 'inscricoes-publicacao-' : 'inscricoes-completa-') + stamp + '.csv', csv);
    if (ok) $('exp-msg').textContent = 'Arquivo enviado para download.';
  }

  // ---------- administração ----------
  function renderAdmin(forcar) {
    if (!S.me.admin) return;
    const j = janela();
    if (forcar || !$('a-ini').value) { $('a-ini').value = j.inicio || ''; $('a-fim').value = j.fim || ''; $('a-end').value = (S.config.cabecalho || {}).endereco || ''; $('a-contato').value = (S.config.cabecalho || {}).contato || ''; }
    const box = $('a-lotes');
    if (!forcar && box.childElementCount) return;
    box.replaceChildren(...V.LOTES.map(l => el('div', { class: 'cartao', style: 'margin-bottom:10px' },
      el('label', { class: 'marca' }, el('input', { type: 'checkbox', id: 'a-ativo-' + l.n, checked: loteAtivo(l.n) }), 'Lote ' + l.n + ' - ' + l.nome + (l.vagas == null ? ' (vagas a definir)' : ' (' + l.vagas + ' vaga(s))')),
      el('label', { class: 'campo', style: 'margin-top:8px' }, 'Polos (um por linha)', el('textarea', { id: 'a-polos-' + l.n, rows: String(Math.min(5, polosDe(l.n).length + 1)) })))));
    for (const l of V.LOTES) $('a-polos-' + l.n).value = polosDe(l.n).join('\n');
  }
  async function salvarAdmin() {
    const msg = $('a-msg'); msg.textContent = 'Salvando…';
    const lotes = {};
    for (const l of V.LOTES) {
      const polos = $('a-polos-' + l.n).value.split('\n').map(s => s.trim()).filter(Boolean);
      if (!polos.length) { msg.textContent = 'O Lote ' + l.n + ' precisa de ao menos um polo.'; return; }
      lotes[l.n] = { ativo: $('a-ativo-' + l.n).checked, polos };
    }
    const ini = $('a-ini').value, fim = $('a-fim').value;
    if (ini && fim && ini > fim) { msg.textContent = 'O início do prazo é depois do fim.'; return; }
    try {
      const valor = { janela: { inicio: ini, fim }, cabecalho: { endereco: $('a-end').value.trim(), contato: $('a-contato').value.trim() }, lotes };
      const { error } = await S.sb.from('verao_config').upsert({ chave: 'main', valor });
      if (error) throw error;
      S.config = valor; popularLotes(); onLote(); renderTopo();
      msg.textContent = 'Configurações salvas.';
    } catch (e) { msg.textContent = 'Não foi possível salvar (' + ((e && e.message) || 'erro') + '). Só Editores salvam configurações.'; }
  }

  // ---------- conexão e login ----------
  const assinatura = () => S.regs.map(r => r.id + ':' + r.versao + ':' + r.status).join(',');
  function aposRegs() {
    $('n-lista').textContent = String(S.regs.length);
    renderTopo(); verificarNucleo(); renderAba();
  }

  async function carregar() {
    const [e, c, i] = await Promise.all([
      S.sb.rpc('verao_equipe_nomes'),
      S.sb.from('verao_config').select('valor').eq('chave', 'main').maybeSingle(),
      S.sb.from('verao_inscricoes').select('reg').order('id', { ascending: true }),
    ]);
    const err = e.error || c.error || i.error;
    if (err) throw err;
    for (const r of e.data) S.nomes[r.user_id] = r.nome;
    const cfg = c.data ? c.data.valor : {};
    const regs = i.data.map(x => x.reg);
    const cfgMudou = JSON.stringify(cfg) !== JSON.stringify(S.config);
    const regsMudou = regs.map(r => r.id + ':' + r.versao + ':' + r.status).join(',') !== assinatura();
    S.config = cfg; S.regs = regs;
    S.me.nome = S.nomes[S.me.id] || '';
    if (cfgMudou) { popularLotes(); onLote(); renderTopo(); renderAba(); if (S.aba === 'admin') renderAdmin(true); }
    if (regsMudou) aposRegs();
    renderUsuario();
  }

  let temporizador = null;
  async function atualizarPeriodico() {
    if (!S.sessao || document.hidden) return;
    try { await carregar(); } catch (_) { /* tenta de novo no próximo ciclo */ }
  }

  function mostrarLogin(sim, msg) {
    $('login').hidden = !sim;
    document.querySelector('.abas').hidden = sim;
    document.querySelector('main').hidden = sim;
    $('l-erro').hidden = !msg; $('l-erro').textContent = msg || '';
    if (msg) $('l-ok').hidden = true;
    renderUsuario();
  }

  async function aposLogin(sessao) {
    S.sessao = sessao; S.me.id = sessao.user.id;
    $('l-entrar').disabled = false;
    let papel = null;
    try { papel = await chamar('verao_papel', {}); }
    catch (e) { S.sessao = null; mostrarLogin(true, 'Não foi possível verificar o seu acesso (' + ((e && e.message) || 'erro') + ').'); return; }
    if (!papel) {
      await S.sb.auth.signOut();
      S.sessao = null; S.me = { id: null, nome: '', admin: false };
      mostrarLogin(true, 'Este usuário ainda não foi liberado para registrar inscrições. Peça ao responsável pela SDEI.');
      return;
    }
    S.papel = papel; S.me.admin = papel === 'editor'; S.podeEscrever = true;
    mostrarLogin(false);
    renderTopo(); // já com o usuário identificado (o aviso de prazo depende de quem entrou)
    try { await carregar(); }
    catch (e) { aviso('erro', 'Falha ao ler os dados (' + ((e && e.message) || 'erro') + '). Recarregue a página.'); }
    irPara(S.aba === 'admin' && !S.me.admin ? 'nova' : S.aba);
    clearInterval(temporizador); temporizador = setInterval(atualizarPeriodico, 20000);
  }

  function aoSair() {
    clearInterval(temporizador);
    S.sessao = null; S.papel = null; S.podeEscrever = false; S.regs = []; S.me = { id: null, nome: '', admin: false };
    $('n-lista').textContent = '0';
    limparForm(); irPara('nova');
    mostrarLogin(true);
  }

  async function conectar() {
    const cfg = window.VERAO_CONFIG;
    if (!window.supabase || !cfg) {
      aviso('erro', 'Não foi possível carregar o sistema de acesso. Verifique a conexão com a internet e recarregue a página.');
      renderUsuario(); return;
    }
    S.sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } });
    S.sb.auth.onAuthStateChange((evento) => {
      if (evento === 'SIGNED_OUT' && S.sessao) aoSair();
      if (evento === 'PASSWORD_RECOVERY') { definirModo('novasenha'); mostrarLogin(true); }
    });
    if (/type=recovery/.test(location.hash)) { definirModo('novasenha'); mostrarLogin(true); return; }
    const { data } = await S.sb.auth.getSession();
    if (data && data.session) await aposLogin(data.session);
    else mostrarLogin(true);
  }

  // Modos da tela de acesso: entrar | criar (primeiro acesso) | recuperar | novasenha
  let modo = 'entrar';
  const TXT = {
    entrar: ['Entrar', 'Acesso restrito aos servidores da SDEI que registram inscrições.', 'Entrar', 'Senha'],
    criar: ['Primeiro acesso', 'Use o e-mail que a SDEI liberou. Escolha uma senha (mínimo de 8 caracteres). Você receberá um e-mail para confirmar o endereço.', 'Criar minha senha', 'Nova senha'],
    recuperar: ['Esqueci minha senha', 'Informe o e-mail liberado. Enviaremos um link para você escolher uma nova senha.', 'Enviar link', 'Senha'],
    novasenha: ['Escolha a nova senha', 'Mínimo de 8 caracteres.', 'Salvar nova senha', 'Nova senha'],
  };
  function definirModo(m, msgOk) {
    modo = m;
    const [t, d, b, r] = TXT[m];
    $('l-titulo').textContent = t; $('l-dica').textContent = d; $('l-entrar').textContent = b; $('rot-l-senha').textContent = r;
    $('bloco-l-email').hidden = m === 'novasenha';
    $('bloco-l-senha').hidden = m === 'recuperar';
    $('bloco-l-senha2').hidden = !(m === 'criar' || m === 'novasenha');
    $('l-senha').autocomplete = m === 'entrar' ? 'current-password' : 'new-password';
    $('l-criar').hidden = m !== 'entrar'; $('l-esqueci').hidden = m !== 'entrar'; $('l-voltar').hidden = m === 'entrar' || m === 'novasenha';
    $('l-erro').hidden = true; $('l-ok').hidden = !msgOk; $('l-ok').textContent = msgOk || '';
  }
  const urlDaPagina = () => location.origin + location.pathname;

  async function entrar(ev) {
    ev.preventDefault();
    const email = $('l-email').value.trim(), senha = $('l-senha').value, senha2 = $('l-senha2').value;
    const erro = m => { $('l-ok').hidden = true; mostrarLogin(true, m); $('l-entrar').disabled = false; };
    if (modo !== 'novasenha' && !email) return erro('Informe o e-mail.');
    if (modo !== 'recuperar' && !senha) return erro('Informe a senha.');
    if ((modo === 'criar' || modo === 'novasenha') && (senha.length < 8 || senha !== senha2)) return erro(senha.length < 8 ? 'A senha precisa ter ao menos 8 caracteres.' : 'As duas senhas não são iguais.');
    $('l-entrar').disabled = true;
    try {
      if (modo === 'entrar') {
        const { data, error } = await S.sb.auth.signInWithPassword({ email, password: senha });
        if (error || !data.session) return erro('E-mail ou senha incorretos. Se ainda não criou a senha, use "Primeiro acesso".');
        $('l-senha').value = '';
        await aposLogin(data.session);
      } else if (modo === 'criar') {
        const { data, error } = await S.sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: urlDaPagina() } });
        if (error) return erro('Não foi possível criar o acesso: ' + error.message);
        $('l-senha').value = ''; $('l-senha2').value = '';
        if (data.session) { await aposLogin(data.session); return; }
        definirModo('entrar', 'Enviamos um e-mail para ' + email + '. Abra a mensagem, confirme o endereço e depois entre aqui com a senha que você escolheu. Se não chegar em alguns minutos, olhe a caixa de spam.');
        $('l-entrar').disabled = false;
      } else if (modo === 'recuperar') {
        const { error } = await S.sb.auth.resetPasswordForEmail(email, { redirectTo: urlDaPagina() });
        if (error) return erro('Não foi possível enviar o link: ' + error.message);
        definirModo('entrar', 'Se este e-mail tiver acesso, o link para escolher uma nova senha foi enviado. Olhe também a caixa de spam.');
        $('l-entrar').disabled = false;
      } else {
        const { data, error } = await S.sb.auth.updateUser({ password: senha });
        if (error) return erro('Não foi possível salvar a senha: ' + error.message);
        $('l-senha').value = ''; $('l-senha2').value = '';
        history.replaceState(null, '', urlDaPagina());
        const { data: s } = await S.sb.auth.getSession();
        definirModo('entrar');
        if (s && s.session) await aposLogin(s.session); else { mostrarLogin(true); $('l-entrar').disabled = false; }
      }
    } catch (e) { erro('Não foi possível concluir (' + ((e && e.message) || 'erro') + '). Verifique a conexão e tente de novo.'); }
  }

  // ---------- início ----------
  function iniciar() {
    for (const b of document.querySelectorAll('.abas button')) b.addEventListener('click', () => irPara(b.dataset.aba));
    $('form').addEventListener('submit', aoEnviar);
    $('f-lote').addEventListener('change', () => { S.docsSel = S.editId ? S.docsSel : {}; onLote(); });
    $('f-tipo').addEventListener('change', onTipo);
    $('f-categoria').addEventListener('change', renderDocs);
    for (const id of ['f-tel', 'f-endereco']) $(id).addEventListener('input', verificarNucleo);
    for (const id of ['f-nucleo', 'f-nucleo-indef']) $(id).addEventListener('change', verificarNucleo);
    $('docs').addEventListener('change', e => { if (e.target.type === 'radio') { const id = e.target.name.slice(4); S.docsSel[id] = e.target.value; e.target.closest('.doc').classList.remove('sem-marca'); resumoDocs(); } });
    $('todos-recebidos').addEventListener('click', () => { for (const d of docsAtuais() || []) if (d.grupo !== 'pontuacao' && !d.opcional) S.docsSel[d.id] = 'recebido'; renderDocs(); });
    $('limpar').addEventListener('click', limparForm);
    $('cancelar-edicao').addEventListener('click', limparForm);
    for (const id of ['q', 'filtro-lote', 'filtro-sit']) $(id).addEventListener('input', renderLista);
    $('v-ok').addEventListener('click', aoVerificar);
    $('v-cod').addEventListener('keydown', e => { if (e.key === 'Enter') aoVerificar(); });
    $('exp-completa').addEventListener('click', () => exportar(false));
    $('exp-publica').addEventListener('click', () => exportar(true));
    $('a-salvar').addEventListener('click', salvarAdmin);
    $('form-login').addEventListener('submit', entrar);
    $('l-criar').addEventListener('click', () => definirModo('criar'));
    $('l-esqueci').addEventListener('click', () => definirModo('recuperar'));
    $('l-voltar').addEventListener('click', () => definirModo('entrar'));
    $('sair').addEventListener('click', async () => { await S.sb.auth.signOut(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizarPeriodico(); });
    $('modal-fechar').addEventListener('click', fecharModal);
    $('modal').addEventListener('click', e => { if (e.target === $('modal')) fecharModal(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modal').hidden) fecharModal(); });
    popularLotes(); onLote(); renderTopo(); renderUsuario();
    setInterval(renderTopo, 20000);
    document.querySelector('.abas').hidden = true; document.querySelector('main').hidden = true;
    conectar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
