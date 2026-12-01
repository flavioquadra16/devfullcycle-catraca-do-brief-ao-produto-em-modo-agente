# Contrato F03

| Item | Como verificar | Critério do PRD |
| --- | --- | --- |
| F03-I1 | Compra web com cartão de 16 dígitos aparece como pendente, com evento e código | CA-F03-1 (R06), CA-F03-4 (R09) |
| F03-I2 | `availableSeats` = lotação − (pendentes + confirmados) | CA-F03-2 (R05) |
| F03-I3 | Duas rajadas de 30 compras em eventos novos de lotação 5 | CA-F03-3 (R07) |
| F03-I4 | Compra contra rascunho não cria linha em `tickets` | CA-F03-X1 (R02) |
