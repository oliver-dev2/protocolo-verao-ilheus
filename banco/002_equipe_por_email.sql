-- A equipe é cadastrada por e-mail. Cada pessoa cria a própria senha no primeiro acesso;
-- só vale depois de confirmar o e-mail (email_confirmed_at), então ninguém entra com e-mail alheio.
alter table public.verao_equipe drop constraint verao_equipe_pkey;
alter table public.verao_equipe drop column user_id;
alter table public.verao_equipe add column email text not null;
alter table public.verao_equipe add constraint verao_equipe_pkey primary key (email);
alter table public.verao_equipe add constraint verao_equipe_email_minusculo check (email = lower(email));

create or replace function public.verao_papel() returns text
language sql stable security definer set search_path = public as $$
  select e.papel
  from public.verao_equipe e
  join auth.users u on lower(u.email) = e.email
  where u.id = auth.uid() and u.email_confirmed_at is not null
  limit 1
$$;

create function public.verao_equipe_nomes() returns table (user_id uuid, nome text, papel text)
language sql stable security definer set search_path = public as $$
  select u.id, e.nome, e.papel
  from public.verao_equipe e
  join auth.users u on lower(u.email) = e.email
  where public.verao_papel() is not null
$$;
revoke all on function public.verao_equipe_nomes() from public, anon;
grant execute on function public.verao_equipe_nomes() to authenticated;

-- Para liberar mais alguém (o e-mail em minúsculas):
-- insert into public.verao_equipe (email, nome, papel) values ('email@exemplo.com', 'Nome', 'atendente'); -- ou 'editor'
