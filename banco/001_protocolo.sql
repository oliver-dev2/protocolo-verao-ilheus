-- Protocolo de inscrições do Chamamento Projeto Verão Ilhéus 2026/2027
-- Tabelas com RLS. Só a equipe cadastrada lê; toda gravação passa pelas funções abaixo,
-- que numeram em sequência (sem lacunas), carimbam a hora do servidor e calculam o código de verificação.

create extension if not exists pgcrypto with schema extensions;

create table public.verao_equipe (
  user_id uuid primary key,
  nome text not null,
  papel text not null check (papel in ('atendente', 'editor'))
);

create table public.verao_contador (
  id int primary key check (id = 1),
  ultimo int not null default 0
);
insert into public.verao_contador (id, ultimo) values (1, 0);

create table public.verao_inscricoes (
  id text primary key,
  documento text not null,
  status text not null default 'ativa' check (status in ('ativa', 'anulada')),
  reg jsonb not null,
  criado_em timestamptz not null default now()
);
-- Edital 4.3: um único lote por CPF/CNPJ. Anulada libera o documento.
create unique index verao_inscricoes_doc_ativa on public.verao_inscricoes (documento) where status = 'ativa';

create table public.verao_config (
  chave text primary key,
  valor jsonb not null
);

alter table public.verao_equipe enable row level security;
alter table public.verao_contador enable row level security;
alter table public.verao_inscricoes enable row level security;
alter table public.verao_config enable row level security;

revoke all on public.verao_equipe, public.verao_contador, public.verao_inscricoes, public.verao_config from anon, authenticated;

-- papel do usuário logado (null = não é da equipe)
create function public.verao_papel() returns text
language sql stable security definer set search_path = public as $$
  select papel from public.verao_equipe where user_id = auth.uid()
$$;

grant select on public.verao_equipe, public.verao_inscricoes, public.verao_config to authenticated;
grant insert, update on public.verao_config to authenticated;

create policy equipe_le on public.verao_equipe for select to authenticated using (public.verao_papel() is not null);
create policy inscricoes_le on public.verao_inscricoes for select to authenticated using (public.verao_papel() is not null);
create policy config_le on public.verao_config for select to authenticated using (public.verao_papel() is not null);
create policy config_grava on public.verao_config for insert to authenticated with check (public.verao_papel() = 'editor');
create policy config_altera on public.verao_config for update to authenticated using (public.verao_papel() = 'editor') with check (public.verao_papel() = 'editor');

-- Código de verificação. O texto canônico é o mesmo de lib.js (_canonico):
-- protocolo, versão, data/hora da versão, lote, tipo, nome, documento, polos, documentos e atendente,
-- separados por chr(30); itens de lista separados por chr(31); documentos em ordem "C" por id.
create function public.verao_codigo(r jsonb) returns text
language sql immutable set search_path = public, extensions as $$
  select regexp_replace(
    upper(substr(encode(digest(
      concat_ws(chr(30),
        coalesce(r->>'protocolo', ''), coalesce(r->>'versao', ''), coalesce(r->>'versaoEm', ''),
        coalesce(r->>'lote', ''), coalesce(r->>'tipo', ''), coalesce(r->>'nome', ''), coalesce(r->>'documento', ''),
        coalesce((select string_agg(x, chr(31) order by i) from jsonb_array_elements_text(coalesce(r->'polos', '[]'::jsonb)) with ordinality as t(x, i)), ''),
        coalesce((select string_agg(k || '=' || v, chr(31) order by k collate "C") from jsonb_each_text(coalesce(r->'docs', '{}'::jsonb)) as e(k, v)), ''),
        coalesce(r->>'atendenteId', '')
      ), 'sha256'), 'hex'), 1, 16)),
    '(.{4})(.{4})(.{4})(.{4})', '\1-\2-\3-\4');
$$;

create function public.verao_agora() returns text
language sql volatile as $$
  select to_char(date_trunc('milliseconds', clock_timestamp()) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

-- campos que só o servidor define
create function public.verao_limpa(p jsonb) returns jsonb
language sql immutable as $$
  select p - 'id' - 'protocolo' - 'versao' - 'status' - 'registradoEm' - 'versaoEm' - 'atendenteId' - 'historico' - 'codigo' - 'anulacao'
$$;

create function public.verao_registrar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  n int; v_id text; doc text; em text; r jsonb; ex jsonb;
begin
  if public.verao_papel() is null then raise exception 'nao_autorizado' using errcode = '42501'; end if;
  doc := regexp_replace(coalesce(p->>'documento', ''), '\D', '', 'g');
  if length(doc) not in (11, 14) then raise exception 'documento_invalido'; end if;
  -- trava a numeração: uma inscrição por vez, sem lacunas
  select ultimo into n from public.verao_contador where id = 1 for update;
  select reg into ex from public.verao_inscricoes where documento = doc and status = 'ativa';
  if found then return jsonb_build_object('ok', false, 'motivo', 'duplicado', 'existente', ex); end if;
  n := n + 1;
  v_id := lpad(n::text, 4, '0');
  em := public.verao_agora();
  r := public.verao_limpa(p) || jsonb_build_object(
    'documento', doc, 'lote', (p->>'lote')::int, 'id', v_id, 'protocolo', 'VERAO-2026-' || v_id,
    'versao', 1, 'status', 'ativa', 'registradoEm', em, 'versaoEm', em,
    'atendenteId', auth.uid()::text, 'historico', '[]'::jsonb);
  r := r || jsonb_build_object('codigo', public.verao_codigo(r));
  insert into public.verao_inscricoes (id, documento, status, reg) values (v_id, doc, 'ativa', r);
  update public.verao_contador set ultimo = n where id = 1;
  return jsonb_build_object('ok', true, 'registro', r);
end $$;

create function public.verao_corrigir(p_id text, p jsonb, p_motivo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  atual jsonb; novo jsonb; doc text; em text; ex jsonb; st text;
begin
  if public.verao_papel() is null then raise exception 'nao_autorizado' using errcode = '42501'; end if;
  select reg, status into atual, st from public.verao_inscricoes where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'inexistente'); end if;
  if st = 'anulada' then return jsonb_build_object('ok', false, 'motivo', 'anulada'); end if;
  novo := atual || public.verao_limpa(p);
  doc := regexp_replace(coalesce(novo->>'documento', ''), '\D', '', 'g');
  if length(doc) not in (11, 14) then raise exception 'documento_invalido'; end if;
  if doc <> atual->>'documento' then
    select reg into ex from public.verao_inscricoes where documento = doc and status = 'ativa' and id <> p_id;
    if found then return jsonb_build_object('ok', false, 'motivo', 'duplicado', 'existente', ex); end if;
  end if;
  em := public.verao_agora();
  novo := novo || jsonb_build_object(
    'documento', doc, 'lote', (novo->>'lote')::int,
    'versao', (atual->>'versao')::int + 1, 'versaoEm', em, 'atendenteId', auth.uid()::text,
    'historico', coalesce(atual->'historico', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'versao', (atual->>'versao')::int, 'codigo', atual->>'codigo', 'em', atual->>'versaoEm', 'por', atual->>'atendenteId',
      'substituidaEm', em, 'substituidaPor', auth.uid()::text, 'motivo', coalesce(p_motivo, ''))));
  novo := novo || jsonb_build_object('codigo', public.verao_codigo(novo));
  update public.verao_inscricoes set documento = doc, reg = novo where id = p_id;
  return jsonb_build_object('ok', true, 'registro', novo);
end $$;

create function public.verao_anular(p_id text, p_motivo text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare atual jsonb; novo jsonb; st text;
begin
  if public.verao_papel() is distinct from 'editor' then raise exception 'nao_autorizado' using errcode = '42501'; end if;
  select reg, status into atual, st from public.verao_inscricoes where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'inexistente'); end if;
  if st = 'anulada' then return jsonb_build_object('ok', false, 'motivo', 'anulada'); end if;
  novo := atual || jsonb_build_object('status', 'anulada',
    'anulacao', jsonb_build_object('em', public.verao_agora(), 'por', auth.uid()::text, 'motivo', coalesce(p_motivo, '')));
  update public.verao_inscricoes set status = 'anulada', reg = novo where id = p_id;
  return jsonb_build_object('ok', true, 'registro', novo);
end $$;

revoke all on function public.verao_papel(), public.verao_codigo(jsonb), public.verao_agora(), public.verao_limpa(jsonb),
  public.verao_registrar(jsonb), public.verao_corrigir(text, jsonb, text), public.verao_anular(text, text) from public, anon;
grant execute on function public.verao_papel(), public.verao_registrar(jsonb), public.verao_corrigir(text, jsonb, text), public.verao_anular(text, text) to authenticated;

alter function public.verao_agora() set search_path = public;
alter function public.verao_limpa(jsonb) set search_path = public;
