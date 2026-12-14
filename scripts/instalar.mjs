#!/usr/bin/env node
// Instala (ou atualiza) o Custódio na pasta padrão do usuário: ~/custodio
//   node scripts/instalar.mjs
// Esta pasta (onde você edita o agente) é a FONTE. ~/custodio é onde ele RODA.
//
// ~/custodio/
// ├── AGENTS.md, CLAUDE.md, .mcp.json, .claude/, .devin/, scripts/, evals/, docs/   ← substituídos a cada instalação
// ├── custodio.config.json   ← criado só na 1ª vez; depois é SEU (nunca sobrescrito)
// └── workspace/             ← repos, memória e relatórios; o instalador NUNCA toca aqui
//
// CUSTODIO_HOME muda o destino (ex.: testes).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FONTE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESTINO = path.resolve(process.env.CUSTODIO_HOME || path.join(os.homedir(), 'custodio'));

if (path.resolve(FONTE).toLowerCase() === DESTINO.toLowerCase()) {
  console.error('A fonte já é o destino; nada a fazer.');
  process.exit(1);
}

// 1. Subagentes do Devin gerados a partir de .claude/agents.
spawnSync(process.execPath, [path.join(FONTE, 'scripts', 'sincronizar-devin.mjs')], { stdio: 'inherit' });

// 2. Itens gerenciados: removidos e copiados de novo (sem sobras de versões antigas).
//    dereference: copia o conteúdo real de links simbólicos (ex.: .claude/skills/grill-me).
const GERENCIADOS = ['AGENTS.md', 'CLAUDE.md', '.mcp.json', '.gitignore', 'skills-lock.json',
  '.claude/skills', '.claude/agents', '.claude/settings.json', '.devin', 'scripts', 'evals/fixtures', 'evals/esperado.json', 'docs/GUIA.md', 'docs/MANUAL.md'];

fs.mkdirSync(DESTINO, { recursive: true });
for (const item of GERENCIADOS) {
  const de = path.join(FONTE, item);
  const para = path.join(DESTINO, item);
  if (!fs.existsSync(de)) { console.log(`pulado (não existe na fonte): ${item}`); continue; }
  fs.rmSync(para, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(para), { recursive: true });
  fs.cpSync(de, para, { recursive: true, dereference: true });
  console.log(`instalado: ${item}`);
}

// 3. Configuração: só na primeira vez. Depois disso é do usuário.
const cfgDestino = path.join(DESTINO, 'custodio.config.json');
if (!fs.existsSync(cfgDestino)) {
  const cfg = JSON.parse(fs.readFileSync(path.join(FONTE, 'custodio.config.json'), 'utf8'));
  cfg.workspace = './workspace';
  fs.writeFileSync(cfgDestino, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  console.log('criado: custodio.config.json (edite as fontes e perfis AWS aqui)');
} else {
  console.log('mantido: custodio.config.json (já existia; compare com a fonte se houver campos novos)');
}

// 4. Workspace: só garante que existe.
fs.mkdirSync(path.join(DESTINO, 'workspace'), { recursive: true });

fs.writeFileSync(path.join(DESTINO, 'INSTALACAO.json'), JSON.stringify({ fonte: FONTE, instaladoEm: new Date().toISOString() }, null, 2) + '\n');
console.log(`\nCustódio instalado em ${DESTINO}`);
console.log(`Abra o Claude Code ou o Devin Desktop nessa pasta e rode /custodio.`);
