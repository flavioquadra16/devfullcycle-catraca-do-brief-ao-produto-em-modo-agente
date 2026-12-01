# F06 — Check-in

## Decisões

- Formulário na página de gestão. A mensagem sai na primeira condição verdadeira de R10.
- `checkedIn` é coluna à parte, não um status.
- Código de outro evento cai em `Ingresso inválido para este evento` antes de olhar cancelamento.

## Plano

1. Normalizar o código para maiúsculas.
2. Aplicar a lista de R10 dentro da transação.
3. Marcar `checked_in` só na liberação.

## Contrato

| Item | Verificação | Critérios |
| --- | --- | --- |
| F06-I1 | As cinco mensagens de R10 aparecem literais nos casos do fluxo | CA-F06-1 |
| F06-I2 | O mesmo código confirmado libera e, na sequência, diz que já foi utilizado | CA-F06-X1 |
| F06-I3 | Código confirmado depois estornado, em evento cancelado, resulta em `Evento cancelado` | CA-F06-X2 |
