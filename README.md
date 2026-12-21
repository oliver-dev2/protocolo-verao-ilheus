# Protocolo de inscrições — Chamamento Projeto Verão Ilhéus 2026/2027

Sistema interno da SDEI (Prefeitura de Ilhéus) para registrar as inscrições feitas presencialmente e emitir o comprovante com número de protocolo.

- Página estática (`index.html`, `style.css`, `app.js`, `lib.js`), publicada no GitHub Pages.
- Dados e login no Supabase. O acesso é restrito à equipe cadastrada na tabela `verao_equipe`; a chave em `config.js` é a chave pública (publishable) e não dá acesso aos dados sem login.
- `banco/001_protocolo.sql`: tabelas, regras de acesso (RLS) e funções que numeram o protocolo em sequência, carimbam a hora do servidor e calculam o código de verificação.
- Testes da lógica: `node --test test/`.

## Liberar um servidor
A equipe fica na tabela `verao_equipe`, por e-mail (minúsculas). Cada pessoa abre a página, usa **Primeiro acesso: criar minha senha**, confirma o e-mail e entra.

```sql
insert into public.verao_equipe (email, nome, papel) values ('email@exemplo.com', 'Nome', 'atendente'); -- ou 'editor'
```
`editor` também anula inscrições e altera o prazo, o cabeçalho e os polos.

No Supabase, em Authentication, URL Configuration, deixe o **Site URL** igual ao endereço desta página, para o link do e-mail de confirmação voltar para cá.
