# Protocolo de inscrições — Chamamento Projeto Verão Ilhéus 2026/2027

Sistema interno da SDEI (Prefeitura de Ilhéus) para registrar as inscrições feitas presencialmente e emitir o comprovante com número de protocolo.

- Página estática (`index.html`, `style.css`, `app.js`, `lib.js`), publicada no GitHub Pages.
- Dados e login no Supabase. O acesso é restrito à equipe cadastrada na tabela `verao_equipe`; a chave em `config.js` é a chave pública (publishable) e não dá acesso aos dados sem login.
- `banco/001_protocolo.sql`: tabelas, regras de acesso (RLS) e funções que numeram o protocolo em sequência, carimbam a hora do servidor e calculam o código de verificação.
- Testes da lógica: `node --test test/`.

## Liberar um servidor
1. No painel do Supabase: Authentication, Users, Add user (e-mail e senha, marcando confirmar e-mail).
2. Cadastrar na equipe (SQL Editor):

```sql
insert into public.verao_equipe (user_id, nome, papel)
select id, 'Nome da pessoa', 'atendente'   -- ou 'editor'
from auth.users where email = 'email@exemplo.gov.br';
```
`editor` também anula inscrições e altera o prazo, o cabeçalho e os polos.
