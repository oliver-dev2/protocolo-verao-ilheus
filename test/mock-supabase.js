/* Simulação do supabase-js para testar a tela sem rede. A lógica real (SQL) foi testada no banco. */
(function () {
  const clone = o => JSON.parse(JSON.stringify(o));
  const U = '00000000-0000-0000-0000-0000000000aa';
  const db = { inscricoes: [], contador: 0, config: null };
  let sessao = null, ouvintes = [];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const agora = () => new Date().toISOString();
  window.__db = db;
  function builder(tabela) {
    let filtro = null, single = false;
    const b = {
      select() { return b; }, order() { return b; },
      eq(c, v) { filtro = [c, v]; return b; },
      maybeSingle() { single = true; return b; },
      upsert(o) { db.config = clone(o); return Promise.resolve({ error: null }); },
      then(ok, ko) {
        let data;
        if (tabela === 'verao_equipe') data = [{ user_id: U, nome: 'Servidora Teste', papel: 'editor' }];
        else if (tabela === 'verao_config') data = db.config ? { valor: db.config.valor } : null;
        else data = db.inscricoes.map(r => ({ reg: clone(r) }));
        return wait(30).then(() => ({ data, error: null })).then(ok, ko);
      },
    };
    return b;
  }
  async function rpc(fn, args) {
    await wait(40);
    const V = window.Verao;
    if (fn === 'verao_papel') return { data: 'editor', error: null };
    if (fn === 'verao_equipe_nomes') return { data: [{ user_id: U, nome: 'Servidora Teste', papel: 'editor' }], error: null };
    const limpa = p => { const c = clone(p); for (const k of ['id', 'protocolo', 'versao', 'status', 'registradoEm', 'versaoEm', 'atendenteId', 'historico', 'codigo', 'anulacao']) delete c[k]; return c; };
    if (fn === 'verao_registrar') {
      const doc = V.soDigitos(args.p.documento);
      const ex = db.inscricoes.find(r => r.documento === doc && r.status === 'ativa');
      if (ex) return { data: { ok: false, motivo: 'duplicado', existente: clone(ex) }, error: null };
      db.contador++; const id = String(db.contador).padStart(4, '0'), em = agora();
      const reg = { ...limpa(args.p), documento: doc, id, protocolo: 'VERAO-2026-' + id, versao: 1, status: 'ativa', registradoEm: em, versaoEm: em, atendenteId: U, historico: [] };
      reg.codigo = await V.codigoDoRegistro(reg); db.inscricoes.push(reg);
      return { data: { ok: true, registro: clone(reg) }, error: null };
    }
    if (fn === 'verao_corrigir') {
      const i = db.inscricoes.findIndex(r => r.id === args.p_id), at = db.inscricoes[i];
      const em = agora(), novo = { ...at, ...limpa(args.p) };
      novo.historico = [...at.historico, { versao: at.versao, codigo: at.codigo, em: at.versaoEm, por: U, substituidaEm: em, substituidaPor: U, motivo: args.p_motivo }];
      novo.versao = at.versao + 1; novo.versaoEm = em; novo.codigo = await V.codigoDoRegistro(novo); db.inscricoes[i] = novo;
      return { data: { ok: true, registro: clone(novo) }, error: null };
    }
    if (fn === 'verao_anular') {
      const i = db.inscricoes.findIndex(r => r.id === args.p_id);
      db.inscricoes[i] = { ...db.inscricoes[i], status: 'anulada', anulacao: { em: agora(), por: U, motivo: args.p_motivo } };
      return { data: { ok: true, registro: clone(db.inscricoes[i]) }, error: null };
    }
    return { data: null, error: { message: 'rpc desconhecida' } };
  }
  window.supabase = { createClient() { return {
    from: builder, rpc,
    auth: {
      async getSession() { return { data: { session: sessao } }; },
      onAuthStateChange(cb) { ouvintes.push(cb); },
      async signInWithPassword({ email, password }) { if (password !== 'ok') return { data: {}, error: { message: 'x' } }; sessao = { user: { id: U, email } }; return { data: { session: sessao }, error: null }; },
      async signUp({ email, password }) { window.__signup = { email, password: password.length }; return { data: { session: null }, error: null }; },
      async resetPasswordForEmail(email) { window.__reset = email; return { error: null }; },
      async signOut() { sessao = null; ouvintes.forEach(f => f('SIGNED_OUT')); return { error: null }; },
    },
  }; } };
})();
