/* Núcleo do sistema de protocolo do Chamamento Projeto Verão Ilhéus 2026/2027.
   Sem acesso à tela: roda no navegador (global `Verao`) e no Node (testes).
   Dados dos lotes e documentos: Edital itens 1, 3 e 4 e Decreto art. 4º. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Verao = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PREFIXO = 'VERAO-2026-';
  const TZ = 'America/Bahia';

  const TIPOS = {
    pf: 'Pessoa física',
    mei: 'MEI',
    pj: 'Pessoa jurídica',
    coletivo: 'Associação, cooperativa ou coletivo',
  };

  const CAT_ALIMENTO = ['Alimentos', 'Churrasquinho', 'Salgados', 'Sorvete', 'Frutas'];
  const CAT_GERAL = ['Alimentos', 'Artesanato', 'Serviços'];

  // Edital item 1.1 e Decreto art. 4º (lotes 1 a 7) e C.I. nº 114/2026 (lote 8). O administrador pode ajustar polos e ativar/desativar lotes.
  const LOTES = [
    { n: 1, nome: 'Ruas do Centro', vagas: 70, tipos: ['pf', 'mei'], categorias: ['Frutas', 'Variedades'], polos: ['Ruas do Centro'] },
    { n: 2, nome: 'Praça de Alimentação da Av. 2 de Julho', vagas: 13, tipos: ['pf', 'mei'], categorias: ['Churrasquinho', 'Salgados', 'Sorvete'], polos: ['Praça de Alimentação da Av. 2 de Julho'] },
    { n: 3, nome: 'Praça Misael Tavares', vagas: 28, tipos: ['pf', 'mei'], categorias: CAT_GERAL, polos: ['Praça Misael Tavares'] },
    { n: 4, nome: 'Praça Rui Barbosa', vagas: 34, tipos: ['pf', 'mei'], categorias: CAT_GERAL, polos: ['Praça Rui Barbosa'] },
    { n: 5, nome: 'Praias da Zona Sul (itinerante)', vagas: 50, tipos: ['pf', 'mei'], categorias: ['Alimentos', 'Artesanato', 'Variedades'], polos: ['Praias da Zona Sul'] },
    { n: 6, nome: 'Recreação e lazer', vagas: 3, tipos: ['mei', 'pj'], categorias: ['Brinquedo inflável', 'Touro mecânico', 'Brinquedo mecânico', 'Brinquedo eletrônico', 'Cama elástica', 'Carrinho elétrico infantil', 'Outro equipamento'], polos: ['Praça Misael Tavares', 'Sapetinga', 'Praça da Mangueira'] },
    { n: 7, nome: 'Coletivo de economia criativa', vagas: 1, tipos: ['coletivo'], categorias: ['Economia criativa'], polos: ['Em frente ao Food Park'] },
    { n: 8, nome: 'Avenida Soares Lopes (itinerante)', vagas: 25, tipos: ['pf', 'mei'], categorias: ['Alimentos', 'Variedades'], polos: ['Avenida Soares Lopes'] },
    // Lotes 9 e 10: vagas ainda não definidas (null aparece como "a definir").
    { n: 9, nome: 'Expo Ilhéus', vagas: null, tipos: ['pf', 'mei', 'pj', 'coletivo'], categorias: CAT_GERAL, polos: ['Expo Ilhéus'] },
    { n: 10, nome: 'Litorânea', vagas: null, tipos: ['pf', 'mei'], categorias: CAT_GERAL, polos: ['Litorânea'] },
  ];

  // ---------- documentos e números ----------
  function soDigitos(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }

  function _dvCpf(base9) {
    const calc = (b, peso) => { let s = 0; for (let i = 0; i < b.length; i++) s += Number(b[i]) * (peso - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
    const d1 = calc(base9, 10);
    const d2 = calc(base9 + d1, 11);
    return '' + d1 + d2;
  }
  function validarCpf(v) {
    const d = soDigitos(v);
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    return _dvCpf(d.slice(0, 9)) === d.slice(9);
  }
  function validarCnpj(v) {
    const d = soDigitos(v);
    if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
    const dv = (b) => {
      const pesos = b.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      let s = 0; for (let i = 0; i < b.length; i++) s += Number(b[i]) * pesos[i];
      const r = s % 11; return r < 2 ? 0 : 11 - r;
    };
    const d1 = dv(d.slice(0, 12));
    const d2 = dv(d.slice(0, 12) + d1);
    return d.slice(12) === '' + d1 + d2;
  }
  function formatarDoc(v) {
    const d = soDigitos(v);
    if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    return String(v || '');
  }
  // Edital 11.2: listas publicadas trazem o CPF parcialmente oculto.
  function mascararDoc(v) {
    const d = soDigitos(v);
    if (d.length === 11) return '***.' + d.slice(3, 6) + '.' + d.slice(6, 9) + '-**';
    if (d.length === 14) return '**.' + d.slice(2, 5) + '.' + d.slice(5, 8) + '/****-**';
    return '';
  }

  // ---------- lotes e documentos exigidos (Edital item 3) ----------
  function lotePorNumero(n, lotes) { return (lotes || LOTES).find(l => l.n === Number(n)); }
  function ehAlimento(lote, categoria) { return Number(lote) === 2 || CAT_ALIMENTO.includes(categoria); }

  function docsExigidos(lote, tipo, categoria) {
    const L = Number(lote);
    const out = [];
    const add = (id, rotulo, grupo) => out.push({ id, rotulo, grupo: grupo || 'habilitacao' });

    if (tipo === 'pj' || tipo === 'coletivo') {
      add('cnpj-ato', 'CNPJ e ato constitutivo');
      add('doc-representante', 'Documento oficial com foto e CPF do representante');
      add('comprovante-sede', 'Comprovante de sede');
    } else {
      add('id-foto', 'Documento oficial com foto e CPF');
      add('comprovante-endereco', 'Comprovante de residência');
    }
    add('cert-fiscal', 'Certidão de regularidade fiscal municipal ou declaração de inexistência de débitos');
    add('anexo-i', 'Ficha de inscrição e declarações (Anexo I) assinada');
    add('foto-equipamento', 'Fotografia do equipamento, barraca ou carrinho (ou pedido de barraca municipal)');
    add('auxiliar', 'Relação do auxiliar, com documento e CPF (quando houver)');
    if (tipo === 'mei') add('ccmei', 'Certificado da Condição de Microempreendedor Individual (CCMEI)');

    if (ehAlimento(L, categoria)) {
      add('licenca-sanitaria', 'Cadastro ou licença sanitária (ou protocolo do pedido)', 'alimentos');
      add('boas-praticas', 'Certificado de boas práticas de manipulação ou compromisso de capacitação', 'alimentos');
      out[out.length - 1].opcional = true; // não é obrigatório: nunca conta como pendência
    }
    if (L === 6) {
      add('memorial', 'Memorial com relação, medidas e fotografias dos equipamentos', 'lote6');
      add('laudo-art', 'Laudo técnico e ART de profissional habilitado', 'lote6');
      add('seguro', 'Apólice de seguro de responsabilidade civil e acidentes pessoais (ou proposta)', 'lote6');
      add('plano-seguranca', 'Plano de segurança, evacuação e interrupção por vento ou chuva', 'lote6');
      add('bombeiros', 'Atendimento às exigências do Corpo de Bombeiros Militar da Bahia', 'lote6');
      add('preco-ingresso', 'Preço do ingresso proposto', 'lote6');
    }
    if (L === 7) {
      add('ata-estatuto', 'Ata, estatuto ou termo de constituição do coletivo', 'lote7');
      add('responsavel', 'Indicação do responsável', 'lote7');
      add('expositores', 'Relação dos expositores com CPF', 'lote7');
      add('plano-ocupacao', 'Plano de ocupação, rodízio, curadoria e padrão visual', 'lote7');
    }
    if ((L >= 1 && L <= 5) || L === 8 || L === 10) {
      add('pontuacao-atividade', 'Comprovação de atividade em Ilhéus há 12 meses ou mais', 'pontuacao');
      add('pontuacao-cadunico', 'Folha resumo do CadÚnico atualizado', 'pontuacao');
      add('pontuacao-residencia', 'Comprovantes de residência em Ilhéus há 12 meses ou mais', 'pontuacao');
      add('pontuacao-prioridade', 'Laudo ou documento (pessoa com deficiência, 60 anos ou mais, mulher responsável pelo sustento)', 'pontuacao');
      add('pontuacao-capacitacao', 'Certificado de capacitação em boas práticas, atendimento ou gestão', 'pontuacao');
    }
    return out;
  }

  // ---------- código de verificação ----------
  // Mesmo texto que a função verao_codigo do banco (banco/001_protocolo.sql).
  function _canonico(r) {
    const docs = Object.keys(r.docs || {}).sort().map(k => k + '=' + r.docs[k]).join('\u001f');
    return [r.protocolo, r.versao, r.em, Number(r.lote), r.tipo, r.nome, soDigitos(r.documento), (r.polos || []).join('\u001f'), docs, r.atendenteId || ''].join('\u001e');
  }
  async function _sha256hex(texto) {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  async function codigoVerificacao(r) {
    const h = (await _sha256hex(_canonico(r))).slice(0, 16).toUpperCase();
    return h.match(/.{4}/g).join('-');
  }
  function _paraCodigo(reg) {
    return { protocolo: reg.protocolo, versao: reg.versao, em: reg.versaoEm, lote: reg.lote, tipo: reg.tipo, nome: reg.nome, documento: reg.documento, polos: reg.polos, docs: reg.docs, atendenteId: reg.atendenteId };
  }
  const codigoDoRegistro = reg => codigoVerificacao(_paraCodigo(reg));
  function normalizarCodigo(c) {
    const h = String(c || '').toUpperCase().replace(/[^0-9A-F]/g, '');
    return h.length === 16 ? h.match(/.{4}/g).join('-') : h;
  }

  const protocoloDe = id => PREFIXO + id;

  async function verificar(reg, codigoDigitado) {
    const informado = normalizarCodigo(codigoDigitado);
    const recalculado = await codigoVerificacao(_paraCodigo(reg));
    const integro = recalculado === reg.codigo;
    let estado = 'invalido';
    if (informado === reg.codigo) estado = reg.status === 'anulada' ? 'anulada' : 'valido';
    else if ((reg.historico || []).some(h => h.codigo === informado)) estado = reg.status === 'anulada' ? 'anulada' : 'substituido';
    return { estado, integro, versaoAtual: reg.versao };
  }

  // ---------- datas ----------
  function formatarDataHora(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  function dentroDoPrazo(janela, data) {
    if (!janela || !janela.inicio || !janela.fim) return true;
    const t = data.getTime();
    // datetime-local sem fuso: interpretado no horário de Salvador (UTC-3, sem horário de verão)
    return t >= new Date(janela.inicio + ':00-03:00').getTime() && t <= new Date(janela.fim + ':59-03:00').getTime();
  }

  // ---------- painel ----------
  const temPendencia = r => docsExigidos(r.lote, r.tipo, r.categoria).some(d => !d.opcional && (r.docs || {})[d.id] === 'pendente');
  // Mesmas contas da aba Relatórios, para a aba Dashboard.
  function painel(registros) {
    const validas = registros.filter(r => r.status !== 'anulada');
    const ativas = validas.filter(r => !r.indeferimento);
    const pendentes = ativas.filter(temPendencia).length;
    const por = {};
    for (const r of registros) por[r.atendenteId] = (por[r.atendenteId] || 0) + 1;
    return {
      ativas: ativas.length, indeferidas: validas.length - ativas.length, anuladas: registros.length - validas.length,
      pendentes, completas: ativas.length - pendentes,
      foraDoPrazo: ativas.filter(r => r.foraDoPrazo).length, corrigidas: ativas.filter(r => r.versao > 1).length,
      lotes: LOTES.map(l => { const rs = ativas.filter(r => r.lote === l.n); return { n: l.n, nome: l.nome, vagas: l.vagas, total: rs.length, pendentes: rs.filter(temPendencia).length }; }),
      atendentes: Object.entries(por).sort((a, b) => b[1] - a[1]),
    };
  }

  // ---------- exportação ----------
  function _csv(valor) {
    const s = valor == null ? '' : String(valor);
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function paraCsv(registros, nomes, opcoes) {
    const o = opcoes || {};
    const sit = r => (r.status === 'anulada' ? 'Anulada' : r.indeferimento ? 'Indeferida' : 'Ativa');
    const linhas = [];
    if (o.publicavel) {
      linhas.push(['Protocolo', 'Lote', 'Nome', 'CPF/CNPJ', 'Situação']);
      for (const r of registros) linhas.push([r.protocolo, r.lote, r.nome, mascararDoc(r.documento), sit(r)]);
    } else {
      linhas.push(['Protocolo', 'Data e hora', 'Lote', 'Tipo', 'Categoria', 'Nome ou razão social', 'Nome social ou fantasia', 'CPF ou CNPJ', 'CNPJ do MEI', 'RG e órgão emissor', 'Data de nascimento', 'Endereço', 'Telefone', 'E-mail', 'Polo 1', 'Polo 2', 'Polo 3', 'Atividade e produtos', 'Dimensões do equipamento', 'Solicita barraca municipal', 'Auxiliar', 'Vaga para pessoa com deficiência', 'Representante', 'CPF do representante', 'Documentos pendentes', 'Situação', 'Versão', 'Atendente', 'Fora do prazo', 'Motivo (prazo)', 'Motivo do indeferimento', 'Código de verificação']);
      for (const r of registros) {
        const exig = docsExigidos(r.lote, r.tipo, r.categoria);
        const pend = exig.filter(d => !d.opcional && (r.docs || {})[d.id] === 'pendente').map(d => d.rotulo).join(' | ');
        const p = r.polos || [];
        linhas.push([r.protocolo, formatarDataHora(r.registradoEm), r.lote, TIPOS[r.tipo] || r.tipo, r.categoria, r.nome, r.fantasia, formatarDoc(r.documento), formatarDoc(r.cnpj), r.rg, r.nascimento, r.endereco, r.telefone, r.email, p[0], p[1], p[2], r.atividade, r.dimensoes, r.barracaMunicipal, r.auxiliar, r.pcd, r.repNome, r.repCpf, pend, sit(r), r.versao, (nomes || {})[r.atendenteId] || r.atendenteId, r.foraDoPrazo ? 'Sim' : 'Não', r.motivoPrazo, r.indeferimento, r.codigo]);
      }
    }
    return linhas.map(l => l.map(_csv).join(';')).join('\n');
  }

  return {
    PREFIXO, TIPOS, LOTES, CAT_ALIMENTO,
    soDigitos, validarCpf, validarCnpj, formatarDoc, mascararDoc, _dvCpf,
    lotePorNumero, ehAlimento, docsExigidos,
    codigoVerificacao, normalizarCodigo, protocoloDe,
    codigoDoRegistro, verificar,
    formatarDataHora, dentroDoPrazo, paraCsv, painel,
  };
});
