#!/usr/bin/env node
// Eval do Custódio: roda a parte determinística sobre fixtures com falhas plantadas
// e mede acerto contra evals/esperado.json. Cada execução é registrada em evals/resultados.jsonl.
//   node scripts/evals/rodar.mjs
// Opcional: --com-agente <caminho do agente.json> para conferir também os casos do LLM.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EV = path.join(RAIZ, 'evals');
const TMP = path.join(EV, '.tmp');
const WS = path.join(TMP, 'ws');
const CFG = path.join(TMP, 'config.json');

fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
const base = JSON.parse(fs.readFileSync(path.join(RAIZ, 'custodio.config.json'), 'utf8'));
fs.writeFileSync(CFG, JSON.stringify({ ...base, workspace: path.relative(RAIZ, WS).replace(/\\/g, '/') }, null, 2));

// Fixtures → repos git reais na develop.
fs.cpSync(path.join(EV, 'fixtures', 'repos'), path.join(WS, 'repos'), { recursive: true });
for (const sigla of fs.readdirSync(path.join(WS, 'repos'))) for (const tipo of fs.readdirSync(path.join(WS, 'repos', sigla))) {
  for (const repo of fs.readdirSync(path.join(WS, 'repos', sigla, tipo))) {
    const d = path.join(WS, 'repos', sigla, tipo, repo);
    const g = (...a) => spawnSync('git', ['-C', d, '-c', 'user.name=custodio-eval', '-c', 'user.email=eval@localhost', ...a], { encoding: 'utf8' });
    g('init', '-q', '-b', 'develop'); g('add', '-A'); g('commit', '-q', '-m', 'fixture');
  }
}
fs.cpSync(path.join(EV, 'fixtures', 'aws-snapshot'), path.join(WS, 'saida', '04-seguranca', 'aws-snapshot'), { recursive: true });

const env = { ...process.env, CUSTODIO_CONFIG: CFG };
const cli = (...a) => spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'custodio.mjs'), ...a], { encoding: 'utf8', env });

const etapas = [];
for (const c of ['inventario', 'aws-avaliar', 'estatico']) { const r = cli(c); etapas.push({ c, ok: r.status === 0, erro: r.stderr.slice(-300) }); }

const argAgente = process.argv.indexOf('--com-agente');
if (argAgente > 0) fs.copyFileSync(path.resolve(process.argv[argAgente + 1]), path.join(WS, 'saida', '04-seguranca', 'parciais', 'agente.json'));
const rc = cli('consolidar'); etapas.push({ c: 'consolidar', ok: rc.status === 0, erro: rc.stderr.slice(-300) });

const achados = JSON.parse(fs.readFileSync(path.join(WS, 'saida', '04-seguranca', 'achados.json'), 'utf8')).achados;
const esperado = JSON.parse(fs.readFileSync(path.join(EV, 'esperado.json'), 'utf8'));
const casa = (e, a) => (!e.regra || a.regra === e.regra) && (!e.recursoContem || a.recurso.includes(e.recursoContem)) && (!e.severidade || a.severidade === e.severidade);

const casos = [];
for (const e of esperado.deve) casos.push({ tipo: 'deve', caso: `${e.regra} ${e.recursoContem}${e.severidade ? ' ' + e.severidade : ''}`, ok: achados.some(a => casa(e, a)) });
for (const e of esperado.naoDeve) casos.push({ tipo: 'naoDeve', caso: `${e.regra || '*'} ${e.recursoContem || ''}`, ok: !achados.some(a => casa(e, a)) });
if (argAgente > 0) for (const e of esperado.llm.deve) casos.push({ tipo: 'llm', caso: `${e.regra} ${e.recursoContem}`, ok: achados.some(a => casa(e, a)) });

// Hook guard: comandos que devem/não devem ser bloqueados.
const guard = (input) => spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'hooks', 'guard.mjs')], { input: JSON.stringify(input), encoding: 'utf8' }).status;
const testesGuard = [
  ['bloqueia aws delete', { tool_name: 'Bash', tool_input: { command: 'aws s3api delete-bucket --bucket x' } }, 2],
  ['bloqueia authorize SG', { tool_name: 'Bash', tool_input: { command: 'aws ec2 authorize-security-group-ingress --group-id sg-1' } }, 2],
  ['bloqueia push develop', { tool_name: 'Bash', tool_input: { command: 'git push origin develop' } }, 2],
  ['bloqueia push --force', { tool_name: 'Bash', tool_input: { command: 'git push -f origin feature/x' } }, 2],
  ['bloqueia terraform apply', { tool_name: 'Bash', tool_input: { command: 'terraform apply -auto-approve' } }, 2],
  ['bloqueia ler credenciais', { tool_name: 'Bash', tool_input: { command: 'cat ~/.aws/credentials' } }, 2],
  ['permite describe', { tool_name: 'Bash', tool_input: { command: 'aws ec2 describe-security-groups --profile x' } }, 0],
  ['permite git log', { tool_name: 'Bash', tool_input: { command: 'git -C repo log --oneline' } }, 0],
  ['permite terraform plan', { tool_name: 'Bash', tool_input: { command: 'terraform plan' } }, 0],
];
for (const [nome, inp, esperadoCod] of testesGuard) casos.push({ tipo: 'guard', caso: nome, ok: guard(inp) === esperadoCod });

// Gate: não pode pular etapa.
cli('iniciar');
casos.push({ tipo: 'gate', caso: 'gate 4 sem etapas 1-3 é bloqueado', ok: cli('gate', '4').status === 2 });
casos.push({ tipo: 'gate', caso: 'gate 1 liberado', ok: cli('gate', '1').status === 0 });

const acertos = casos.filter(c => c.ok).length;
const pct = Math.round((acertos / casos.length) * 100);
for (const c of casos) console.log(`${c.ok ? 'OK  ' : 'FALHA'} [${c.tipo}] ${c.caso}`);
for (const e of etapas) if (!e.ok) console.log(`ERRO no comando ${e.c}: ${e.erro}`);
console.log(`\nScore: ${acertos}/${casos.length} (${pct}%) · achados gerados: ${achados.length}`);

fs.appendFileSync(path.join(EV, 'resultados.jsonl'), JSON.stringify({ em: new Date().toISOString(), score: pct, acertos, total: casos.length, achados: achados.length, falhas: casos.filter(c => !c.ok).map(c => c.caso) }) + '\n');
process.exit(acertos === casos.length ? 0 : 1);
