---
name: custodio-autogrill
description: Auto-interrogatório do Custódio. Adapta a skill grilling (mattpocock) para o agente se perguntar e se responder com evidência antes de decidir uma correção, um achado ou um desenho. Use na etapa 5 (refinamento) e sempre que houver decisão ambígua.
---

# Auto-grill: pergunte, procure a evidência, responda

Mesma mecânica da skill `grilling` (árvore de decisões em rodadas), com uma diferença: **quem responde é você**, com evidência. O humano só recebe o que não pode ser descoberto.

## Como fazer

1. Monte a **árvore de decisões** do assunto (ex.: a tarefa SG2-001). A **fronteira** = decisões cujas pré-condições já estão resolvidas.
2. Para cada pergunta da fronteira, escreva sua resposta recomendada e **busque a evidência** (memória → código → snapshot AWS, nessa ordem). Se precisar ler muito, delegue a um subagente e receba só o resumo.
3. Classifique a resposta:
   - ✅ **Confirmada**: evidência encontrada (cite `arquivo:linha`/ARN).
   - ⚠️ **Assumida**: sem evidência, mas há padrão seguro (ex.: limite configurável). Vale seguir, mas marque para o time confirmar.
   - ❓ **Aberta**: decisão de negócio sem padrão seguro. Vira bloqueio.
4. Recalcule a fronteira e faça a próxima rodada. Pare quando a fronteira estiver vazia ou após **4 rodadas**.

## Perguntas que sempre entram na primeira rodada

- O problema existe mesmo na `develop` atual? (reproduza mentalmente com o código)
- Qual o impacto concreto (quem explora, o que ganha, quanto custa)?
- Existe controle compensatório em outra camada (gateway, WAF, outra sigla)?
- Qual a menor mudança que fecha o risco sem quebrar contrato com consumidores?
- Quem consome o que vou mudar? (use a memória: integrações da sigla)
- Como provo com teste que corrigi?

## Formato de saída (cole no campo `autogrill` da tarefa)

```
R1
Q1 <pergunta> → <resposta> [✅ <evidência> | ⚠️ <premissa> | ❓]
Q2 ...
R2
...
Abertas: <lista ou "nenhuma">
```

Seja curto: uma linha por pergunta.
