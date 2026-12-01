# F01 — Identidade e sessão

## Decisões

- Participante se cadastra por nome, e-mail e senha. Organizador não se cadastra: vem da seed.
- Senha com scrypt. Sessão em cookie `catraca_session` (HttpOnly), token na tabela `sessions`.
- Papéis: `participant` e `organizer`. A área `/organizer` exige o segundo.

## Plano

1. Tabelas `users` e `sessions`, seed idempotente.
2. Rotas de cadastro, login e logout.
3. Middleware que recusa participante e visitante na área do organizador sem renderizar dados de evento.

## Contrato

Pré-requisito: `npm test` com o app de `createApp` em memória, ou o produto no ar via `./scripts/up.sh`.

| Item | Verificação | Critérios |
| --- | --- | --- |
| F01-I1 | POST `/signup` com nome, e-mail e senha cria sessão e abre Meus ingressos | CA-F01-1 |
| F01-I2 | POST `/login` e POST `/logout` entram e saem | CA-F01-1 |
| F01-I3 | GET `/organizer` e GET `/organizer/events/:id` sem sessão, ou com participante, respondem 403 e o HTML não contém o nome do evento | CA-F01-2 |
