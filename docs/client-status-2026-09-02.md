# Status do Sistema — 02/09/2026

## Resumo executivo

O Budget Automation System está estruturado como um motor de alocação por conta, com regras de KPI, orçamento mínimo, substituição manual, promoções e diagnóstico de dados. A V7 da planilha Google continua sendo a interface de validação operacional; este repositório passa a registrar a lógica do sistema de forma versionada e testável.

## O que foi verificado na V7

- A planilha `DSL New Model - Draft Tests` está usando dados importados em 02/09/2026.
- O período selecionado é de 90 dias e o KPI principal é Conversion Value.
- As abas de dashboard, cálculo, dados consolidados e controles manuais estão presentes e com valores calculados nas faixas revisadas.
- Não foram observados erros de fórmula expostos nas áreas verificadas.

## Regra de campanhas pausadas

Regra aprovada para o sistema:

- A campanha pausada permanece visível nas tabelas, dashboards e métricas históricas.
- Ela não participa da distribuição de orçamento.
- Seu peso, orçamento final e orçamento diário devem ser zero.
- O gasto já realizado permanece considerado no total da conta e no cálculo de orçamento remanescente.

O repositório agora implementa e testa esta regra. Na V7, a visibilidade e o peso de KPI já foram ajustados; a fórmula de orçamento final/diário da planilha ainda precisa receber a mesma regra antes de tratá-la como versão produtiva.

## Próximo passo para produção

Aplicar a regra de status à fórmula de `Final Budget` e `Daily Budget` em uma cópia de teste da V7, inserir uma campanha `PAUSED` com histórico e validar: visibilidade preservada, orçamento recomendado igual a zero e reconciliação do total da conta.
