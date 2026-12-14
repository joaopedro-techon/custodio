// Utilidades compartilhadas por todos os comandos do Custódio.
// Sem dependências externas: só Node >= 20.
import { spawnSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// "~/x" → pasta do usuário; relativo → relativo à raiz do agente.
export function resolverCaminho(p) {
  if (p === '~' || /^~[\\/]/.test(p)) return path.join(os.homedir(), p.slice(1));
  return path.resolve(RAIZ, p);
}

export function carregarConfig() {
  // CUSTODIO_CONFIG permite apontar para outra config (usado pelos evals).
  const arq = process.env.CUSTODIO_CONFIG ? path.resolve(process.env.CUSTODIO_CONFIG) : path.join(RAIZ, 'custodio.config.json');
  const cfg = JSON.parse(fs.readFileSync(arq, 'utf8'));
  const ws = resolverCaminho(cfg.workspace);
  cfg.caminhos = {
    workspace: ws,
    repos: path.join(ws, 'repos'),
    memoria: path.join(ws, 'memoria'),
    memoriaRepos: path.join(ws, 'memoria', 'repos'),
    historico: path.join(ws, 'memoria', 'historico'),
    timeline: path.join(ws, 'memoria', 'timeline.md'),
    estado: path.join(ws, 'memoria', 'estado.json'),
    saida: path.join(ws, 'saida'),
  };
  return cfg;
}

// Pastas de saída fixas: o mesmo nome em toda execução.
export const ETAPAS = {
  1: { nome: 'clonar', pasta: '01-sync' },
  2: { nome: 'develop-pull', pasta: '01-sync' },
  3: { nome: 'documentar', pasta: '03-plataforma' },
  4: { nome: 'relatorio-seguranca', pasta: '04-seguranca' },
  5: { nome: 'refinamento', pasta: '05-refinamento' },
  6: { nome: 'implementacao', pasta: '06-implementacao' },
  7: { nome: 'testes', pasta: '07-testes' },
  8: { nome: 'commit', pasta: '08-commits' },
};

export function pastaSaida(cfg, etapa) {
  const p = path.join(cfg.caminhos.saida, ETAPAS[etapa].pasta);
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export function garantirDir(p) { fs.mkdirSync(p, { recursive: true }); return p; }

export function lerJson(arq, padrao = null) {
  try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return padrao; }
}

export function gravarJson(arq, dados) {
  garantirDir(path.dirname(arq));
  // Chaves ordenadas = mesmo arquivo para a mesma entrada (determinismo).
  fs.writeFileSync(arq, JSON.stringify(ordenar(dados), null, 2) + '\n', 'utf8');
}

function ordenar(v) {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])]));
  }
  return v;
}

export function executar(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, ...opts });
  if (r.error && r.error.code === 'ENOENT') {
    return { ok: false, codigo: -1, saida: '', erro: `comando não encontrado: ${cmd}` };
  }
  return { ok: r.status === 0, codigo: r.status, saida: (r.stdout || '').trim(), erro: (r.stderr || '').trim() };
}

export function executarAsync(cmd, args, opts = {}) {
  return new Promise(resolve => {
    const p = spawn(cmd, args, { ...opts });
    let saida = '', erro = '';
    p.stdout?.on('data', d => (saida += d));
    p.stderr?.on('data', d => (erro += d));
    p.on('error', e => resolve({ ok: false, codigo: -1, saida: '', erro: e.message }));
    p.on('close', c => resolve({ ok: c === 0, codigo: c, saida: saida.trim(), erro: erro.trim() }));
  });
}

export async function emPool(itens, limite, fn) {
  const resultados = new Array(itens.length);
  let i = 0;
  const trabalhadores = Array.from({ length: Math.max(1, limite) }, async () => {
    while (i < itens.length) { const atual = i++; resultados[atual] = await fn(itens[atual], atual); }
  });
  await Promise.all(trabalhadores);
  return resultados;
}

export function classificarRepo(cfg, nome) {
  const m = new RegExp(cfg.nomenclatura.regex, 'i').exec(nome);
  if (!m) return { sigla: cfg.nomenclatura.pastaSemPadrao, tipo: 'outros', projeto: nome, padrao: false };
  return { sigla: m.groups.sigla.toLowerCase(), tipo: m.groups.tipo.toLowerCase(), projeto: m.groups.nome, padrao: true };
}

export function caminhoRepo(cfg, nome) {
  const c = classificarRepo(cfg, nome);
  return path.join(cfg.caminhos.repos, c.sigla, c.tipo, nome);
}

export function listarReposLocais(cfg) {
  const out = [];
  const base = cfg.caminhos.repos;
  if (!fs.existsSync(base)) return out;
  for (const sigla of fs.readdirSync(base).sort()) {
    const ps = path.join(base, sigla);
    if (!fs.statSync(ps).isDirectory()) continue;
    for (const tipo of fs.readdirSync(ps).sort()) {
      const pt = path.join(ps, tipo);
      if (!fs.statSync(pt).isDirectory()) continue;
      for (const nome of fs.readdirSync(pt).sort()) {
        const pr = path.join(pt, nome);
        if (fs.existsSync(path.join(pr, '.git'))) out.push({ nome, sigla, tipo, caminho: pr });
      }
    }
  }
  return out;
}

export function hashCurto(...partes) {
  return createHash('sha256').update(partes.join('|')).digest('hex').slice(0, 8);
}

export function slug(t, max = 40) {
  return String(t).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, max).replace(/-$/, '');
}

export function hojeISO() { return new Date().toISOString(); }
export function hojeData() { return new Date().toISOString().slice(0, 10); }

export function log(msg) { process.stderr.write(`[custodio] ${msg}\n`); }

export function* percorrerArquivos(dir, filtro, ignorar = /(^|[\\/])(\.git|node_modules|target|build|\.terraform|\.gradle|\.idea|dist)([\\/]|$)/) {
  let entradas;
  try { entradas = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entradas) {
    const p = path.join(dir, e.name);
    if (ignorar.test(p)) continue;
    if (e.isDirectory()) yield* percorrerArquivos(p, filtro, ignorar);
    else if (!filtro || filtro(p)) yield p;
  }
}
