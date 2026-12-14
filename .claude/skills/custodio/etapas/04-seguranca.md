# Etapa 4 — Relatório de segurança

## 4.1 Achados determinísticos (scripts)

```
node scripts/custodio.mjs gate 4
node scripts/custodio.mjs aws-snapshot     # pule se doctor avisou que não há credencial AWS; registre em analise.md
node scripts/custodio.mjs aws-avaliar      # → parciais/aws.json
node scripts/custodio.mjs estatico         # → parciais/estatico.json (Terraform + Java)
```

## 4.2 Achados do agente (negócio + arquitetura)

1. Chame o subagente **`custodio-auditor-negocio`** (em paralelo, máx. 6 por lote):
   - **modo `sigla`**, um por sigla: os resumos de memória da sigla + o trecho dela em `regras-negocio.md`.
   - **modo `costuras`**, um só: `inventario.json` + a seção "costuras" de `regras-negocio.md` + os resumos dos repos que participam de alguma integração entre siglas.
   Cada um devolve `{achados, invariantes, duvidas}`. Junte as listas `invariantes` em `04-seguranca/invariantes.md` (tabela fluxo · invariante · status · onde) e as `duvidas` na seção "Pendências" de `analise.md`. **Não descarte** um achado só porque não envolve dinheiro.
2. Você adiciona achados `ARQ-*` olhando o desenho e o inventário: integrações sem autenticação, fila sem DLQ consumida por fluxo financeiro, segredo compartilhado entre siglas, dependência `dep` desatualizada usada por muitos apps, recurso AWS sem repo `infra` dono (shadow IT).
3. Valide os achados dos scripts que forem duvidosos (abra só o arquivo citado). Falso positivo comprovado → registre em `memoria/supressoes.json` como `{ "<id>": "motivo + evidência" }`.
4. Grave todos os achados do agente em `04-seguranca/parciais/agente.json` no formato de `referencias/formato-achado.md`.
5. Correlacione achados AWS com a sigla/repo dono (tag, nome do recurso ou Terraform do repo `infra`). Para enriquecer um achado de script, coloque em `agente.json` um objeto com o **mesmo `id`** e só os campos alterados (`sigla`, `repo`, `severidade`…): na consolidação a versão do agente sobrescreve a do script.

## 4.3 Consolidar

Escreva `04-seguranca/analise.md` (máx. 25 linhas): 3–5 riscos sistêmicos, o que mudou desde a última execução (use `resolvidosDesdeAnterior` e status `novo`), pendências (repos sem develop, perfis AWS sem acesso).

```
node scripts/custodio.mjs consolidar      # gera achados.json + relatorio.md (formato fixo)
node scripts/custodio.mjs concluir 4
```

Prioridade: **URGENTE** = CRITICA/ALTA explorável agora (exposto à internet, dinheiro, dados pessoais, credencial). **PLANEJAR** = o resto. Você pode rebaixar/elevar com justificativa na evidência.
