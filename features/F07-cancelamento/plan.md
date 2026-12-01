# Plano F07

1. Atualizar evento e ingressos na mesma transação imediata.
2. Recusar edição quando `status = cancelled`.
3. Garantir que `applyDuePayments` não sobrescreve `cancelled` nem `refunded`.
