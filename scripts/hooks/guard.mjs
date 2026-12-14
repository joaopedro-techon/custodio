#!/usr/bin/env node
// Hook PreToolUse (Claude Code e Devin). Roda ANTES de cada ferramenta.
// Saída 2 = bloqueia e devolve o motivo ao modelo (a mensagem "ensina" o caminho certo).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let entrada = {};
try { entrada = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { process.exit(0); }

// Formatos diferentes entre ferramentas: procura o comando/arquivo em qualquer lugar.
const ti = entrada.tool_input || entrada.toolInput || entrada.input || entrada;
const comando = String(ti.command || ti.cmd || ti.commandLine || '');
const arquivo = String(ti.file_path || ti.filePath || ti.path || ti.notebook_path || '');

function bloquear(motivo) { process.stderr.write(`[custodio-guard] BLOQUEADO: ${motivo}\n`); process.exit(2); }

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(process.env.CUSTODIO_CONFIG || path.join(RAIZ, 'custodio.config.json'), 'utf8')); } catch {}
const permitirPush = cfg?.correcao?.permitirPush === true;

if (comando) {
  const c = comando.replace(/\s+/g, ' ');
  const regras = [
    [/\bgit\b[^|;&]*\bpush\b[^|;&]*(--force\b|-f\b|--force-with-lease)/, 'push forçado é proibido.'],
    [/\bgit\b[^|;&]*\bpush\b[^|;&]*\b(origin\s+)?(main|master|develop)\b(?!-)/, 'push direto para main/master/develop é proibido. Use a branch feature/security-custodia-*.'],
    [!permitirPush && /\bgit\b[^|;&]*\bpush\b/, 'push desativado (custodio.config.json → correcao.permitirPush=false). O humano revisa e faz o push.'],
    [/\baws\s+[\w-]+\s+(create|delete|put|update|modify|attach|detach|authorize|revoke|terminate|run|start|stop|reboot|remove|add|set|tag|untag|enable|disable|register|deregister|associate|disassociate|import|restore|reset|replace|send|publish|invoke|deploy|apply|upload|copy|cancel|accept|reject|purge)-/i, 'a AWS é somente leitura para o Custódio (use describe/list/get).'],
    [/\baws\s+s3\s+(rm|mv|sync|cp)\b/i, 'escrita em S3 é proibida.'],
    [/\b(terraform|tofu|terragrunt)\s+(apply|destroy|import|taint|untaint|state\s+(rm|mv|push))\b/, 'terraform só com fmt/validate/plan.'],
    [/\bgh\s+(repo\s+(delete|edit|archive|rename)|pr\s+merge|release\s+(create|delete)|secret|variable)\b/, 'operação de GitHub fora do escopo do Custódio.'],
    [/(cat|type|Get-Content|more|less)\s+[^|;&]*(\.aws[\\/]credentials|\.env\b|id_rsa)/i, 'leitura de arquivo de credenciais.'],
    [/\b(printenv|env)\b\s*($|\|)|\bset\s*$|Get-ChildItem\s+env:/i, 'despejar variáveis de ambiente pode vazar segredos.'],
  ];
  for (const [re, motivo] of regras) if (re && re.test(c)) bloquear(motivo);
}

if (arquivo) {
  // Edição em repositório clonado só fora das branches protegidas.
  const wsCfg = cfg.workspace || './workspace';
  const ws = /^~([\\/]|$)/.test(wsCfg) ? path.join(os.homedir(), wsCfg.slice(1), 'repos') : path.resolve(RAIZ, wsCfg, 'repos');
  const abs = path.resolve(arquivo);
  if (abs.toLowerCase().startsWith(ws.toLowerCase() + path.sep)) {
    const partes = path.relative(ws, abs).split(path.sep);
    if (partes.length >= 4) {
      const repoDir = path.join(ws, partes[0], partes[1], partes[2]);
      const r = spawnSync('git', ['-C', repoDir, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' });
      const br = (r.stdout || '').trim();
      if (['develop', 'main', 'master', 'HEAD'].includes(br)) {
        bloquear(`${partes[2]} está na branch "${br}". Antes de editar rode: node scripts/custodio.mjs branch <tarefa>`);
      }
    }
  }
}
process.exit(0);
