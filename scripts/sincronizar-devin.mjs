#!/usr/bin/env node
// Fonte da verdade: .claude/ (Claude Code lê direto).
// Devin Desktop lê .claude/skills, AGENTS.md, .mcp.json e .claude/settings.json nativamente,
// mas subagentes ele procura em .devin/agents/. Este script copia os subagentes para lá.
// Rode sempre que editar algo em .claude/agents/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const origem = path.join(RAIZ, '.claude', 'agents');
const destino = path.join(RAIZ, '.devin', 'agents');
fs.mkdirSync(destino, { recursive: true });

const atuais = new Set();
for (const f of fs.readdirSync(origem).filter(f => f.endsWith('.md'))) {
  const txt = fs.readFileSync(path.join(origem, f), 'utf8');
  const aviso = '<!-- GERADO por scripts/sincronizar-devin.mjs a partir de .claude/agents/. Não edite aqui. -->\n';
  // Frontmatter precisa ser a primeira coisa do arquivo: o aviso vai logo depois dele.
  const saida = txt.replace(/^(---\n[\s\S]*?\n---\n)/, `$1${aviso}`);
  fs.writeFileSync(path.join(destino, f), saida, 'utf8');
  atuais.add(f);
  console.log(`copiado: .devin/agents/${f}`);
}
for (const f of fs.readdirSync(destino)) if (!atuais.has(f)) { fs.rmSync(path.join(destino, f)); console.log(`removido: .devin/agents/${f}`); }
