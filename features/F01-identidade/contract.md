# Contrato F01

Ambiente: Node 22+, dependências instaladas, `GATEWAY_FAST` só nos testes. Seed já carregada na subida.

| Item | Como verificar | Critério do PRD |
| --- | --- | --- |
| F01-I1 | Cadastrar participante pela interface e receber cookie de sessão | CA-F01-1 |
| F01-I2 | Entrar com a senha da seed e sair; a sessão deixa de valer | CA-F01-1 |
| F01-I3 | Visitante e participante em `/organizer/events/{id}` recebem 403 sem nome, números ou ingressos do evento | CA-F01-2 (R13) |
