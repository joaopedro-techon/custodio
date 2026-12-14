#!/usr/bin/env node
// CLI única do Custódio. O agente chama só isto; cada comando é determinístico.
//   node scripts/custodio.mjs <comando> [args]
import { iniciar, mostrarEstado, gate, concluir, branch, commit } from './lib/fluxo.mjs';
import { sync } from './lib/sync.mjs';
import { inventario, memorizar } from './lib/inventario.mjs';
import { snapshot, avaliarAws } from './lib/aws.mjs';
import { avaliarEstatico } from './lib/estatico.mjs';
import { consolidar } from './lib/relatorio.mjs';
import { doctor } from './lib/doctor.mjs';

const AJUDA = `
Custódio — comandos (em ordem de uso)

  doctor                     verifica ferramentas, login e config
  iniciar                    abre uma nova execução do workflow
  estado                     mostra etapa atual e próxima
  gate <n>                   libera a etapa n (falha se a anterior não terminou)
  concluir <n>               valida os artefatos da etapa n e marca como concluída

  sync                       etapas 1-2: descobre, clona, develop, pull
  inventario                 etapa 3: fatos de cada repo + pendentes de análise
  memorizar <repo> <json>    etapa 3: grava o resumo analisado de um repo na memória
  aws-snapshot               etapa 4: foto read-only da AWS (perfis do config)
  aws-avaliar                etapa 4: regras determinísticas sobre o snapshot
  estatico                   etapa 4: regras em Terraform e Java
  consolidar                 etapa 4: junta achados e gera relatorio.md
  branch <tarefa>            etapa 6: cria/troca para a branch da tarefa
  commit <tarefa>            etapa 8: commit padronizado e registrado
`;

const [cmd, ...args] = process.argv.slice(2);
const comandos = {
  doctor, iniciar, estado: mostrarEstado,
  gate: () => gate(Number(args[0])), concluir: () => concluir(Number(args[0])),
  sync, inventario, memorizar: () => memorizar(args[0], args[1]),
  'aws-snapshot': snapshot, 'aws-avaliar': avaliarAws, estatico: avaliarEstatico, consolidar,
  branch: () => branch(args[0]), commit: () => commit(args[0]),
};

if (!cmd || !comandos[cmd]) { console.log(AJUDA); process.exit(cmd ? 1 : 0); }
try { await comandos[cmd](); }
catch (e) { console.error(`[custodio] erro: ${e.message}`); process.exit(1); }
