

Projeto Hospedado no Render:
https://analista-5tfe.onrender.com

## Configuração do Supabase

Execute o conteúdo de `supabase/migrations/20261204144700_create_app_tables.sql`
no SQL Editor do projeto Supabase. O script cria `worlds` e `libraries` somente
se ainda não existirem e habilita políticas para que cada usuário acesse apenas
seus próprios registros. As contas são gerenciadas pelo Supabase Auth
(`auth.users`); não é necessário criar uma tabela de usuários separada.
