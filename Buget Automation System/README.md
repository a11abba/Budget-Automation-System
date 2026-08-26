# Budget Automation System — Multi-account Local Edition

Migração Git-first dos dois modelos Google Sheets da agência para CSV + Python + Excel gerado.

## Estrutura

- `config/accounts.csv`: cadastro central de contas, orçamento, KPI e regra de dias.
- `config/team_assignments.csv`: responsáveis por conta (e-mails aguardam preenchimento).
- `data/input/production_*_raw.csv`: snapshots das fontes compartilhadas do modelo em produção.
- `data/input/campaign_metrics_production.csv`: fonte normalizada e classificada por conta.
- `data/input/campaign_overrides.csv`: ajustes gerenciais por conta + campanha.
- `src/budget_automation/`: motor determinístico e testável.
- `outputs/local-budget-automation/budget_automation_system.xlsx`: workbook operacional gerado.

O arquivo final é `.xlsx`, não `.xlsm`: a automação fica em Python/JavaScript textual e revisável no Git, sem VBA binário escondido.

## Regras oficiais

1. `Budget Weight` é a distribuição direta pelo KPI selecionado em cada conta (`conversions`, `conv_value` ou `clicks`).
2. `Manual Budget Weight` é um overwrite secundário, aceito apenas quando a conta totaliza 100%.
3. Toda campanha ativa recebe no mínimo US$ 1 em `Final Budget` e `Daily Budget`.
4. O orçamento final reconcilia separadamente por conta.
5. Quando o mês atual está incompleto, o motor usa a janela disponível seguinte e registra o fallback.
6. `Segment Split` é relatório; `Platform Split` está fora do cálculo até futura implementação.

## Atualização completa

```powershell
powershell -ExecutionPolicy Bypass -File scripts/refresh_production_data.ps1
```

Esse comando baixa as duas abas compartilhadas do modelo em produção, normaliza os dados, executa testes, calcula as recomendações e gera o Excel.

## Execução manual

```powershell
$env:PYTHONPATH = "$PWD\src"
python scripts/import_production_sheet.py --last-run 2026-07-01
python -m budget_automation.cli
python -m unittest discover -s tests -v
node scripts/build_workbook.mjs
```

## Colaboração da equipe

- Uma alteração por branch (`codex/...` ou `feature/...`).
- Evite editar o `.xlsx` gerado como fonte oficial; altere CSV/JSON e reconstrua.
- Pull requests devem incluir testes e mudanças de orçamento/override claramente descritas.
- Preencha `config/team_assignments.csv` com os e-mails reais antes de usar atribuição operacional.

## Legado

Os scripts Google existentes na raiz permanecem como referência histórica. O novo fluxo não depende deles.
