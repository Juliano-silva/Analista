


Projeto Hospedado no Render:
https://analista-5tfe.onrender.com

## Configuração do Supabase

Execute o conteúdo de `supabase/migrations/20261204144700_create_app_tables.sql`
no SQL Editor do projeto Supabase. O script cria `users`, `worlds` e `libraries`
somente se ainda não existirem e habilita políticas para que cada usuário acesse
apenas seus próprios registros.

A autenticação é feita diretamente pela tabela `public.users`: o cadastro grava
o e-mail e o hash da senha (Werkzeug) e o login valida essas credenciais, sem usar
o Supabase Auth. Por isso a tabela `users` precisa ter as colunas `id`, `email`
e `password_hash`.
