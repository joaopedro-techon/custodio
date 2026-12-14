// Verifica o ambiente antes de qualquer execução. Não altera nada.
import fs from 'node:fs';
import path from 'node:path';
import { carregarConfig, executar, RAIZ } from './comum.mjs';

const WIN = process.platform === 'win32';
const DRAWIO_WIN = ['C:/Program Files/draw.io/draw.io.exe', `${process.env.LOCALAPPDATA}/Programs/draw.io/draw.io.exe`];

function checar(nome, cmd, args, dica, obrigatorio = true) {
  const r = executar(cmd, args);
  const ok = r.ok || (r.codigo === 0);
  const versao = (r.saida || r.erro).split('\n')[0].slice(0, 80);
  return { nome, ok, obrigatorio, detalhe: ok ? versao : dica };
}

export function doctor() {
  const cfg = carregarConfig();
  const itens = [
    checar('node', 'node', ['--version'], 'instale Node 20+'),
    checar('git', 'git', ['--version'], WIN ? 'winget install Git.Git' : 'brew install git'),
    checar('gh', 'gh', ['--version'], WIN ? 'winget install GitHub.cli' : 'brew install gh'),
    checar('gh auth', 'gh', ['auth', 'status'], 'rode: gh auth login'),
    checar('aws cli', 'aws', ['--version'], WIN ? 'winget install Amazon.AWSCLI' : 'brew install awscli'),
    checar('python3 (drawio-skill)', WIN ? 'python' : 'python3', ['--version'], WIN ? 'winget install Python.Python.3.12' : 'brew install python', false),
    checar('uv (AWS MCP)', 'uv', ['--version'], WIN ? 'winget install astral-sh.uv' : 'brew install uv', false),
  ];
  const drawio = WIN ? DRAWIO_WIN.find(p => p && fs.existsSync(p)) : null;
  itens.push(drawio ? { nome: 'draw.io desktop', ok: true, obrigatorio: false, detalhe: drawio }
    : checar('draw.io desktop', 'drawio', ['--version'], WIN ? 'winget install JGraph.Draw (exporta PNG)' : 'brew install --cask drawio', false));

  for (const p of cfg.aws.perfis) {
    const r = executar('aws', ['sts', 'get-caller-identity', '--profile', p.nome, '--output', 'json']);
    itens.push({ nome: `aws perfil ${p.nome}`, ok: r.ok, obrigatorio: false, detalhe: r.ok ? `conta ${JSON.parse(r.saida).Account}` : `rode: aws configure sso --profile ${p.nome}  (depois: aws sso login --profile ${p.nome})` });
  }
  for (const f of cfg.github.fontes) itens.push({ nome: `fonte ${f}`, ok: /github\.com\/[\w.-]+\/[\w.-]*\*?$|^[\w.-]+\/[\w.-]*\*?$/.test(f), obrigatorio: true, detalhe: 'formato: https://github.com/<owner>/<prefixo>*' });

  for (const s of ['custodio', 'custodio-autogrill', 'aws-architecture-diagram', 'drawio-skill', 'grilling']) {
    const ok = fs.existsSync(path.join(RAIZ, '.claude', 'skills', s, 'SKILL.md'));
    itens.push({ nome: `skill ${s}`, ok, obrigatorio: s.startsWith('custodio'), detalhe: ok ? 'instalada' : 'faltando (veja docs/GUIA.md §5)' });
  }

  let falhaObrig = false;
  for (const i of itens) {
    console.log(`${i.ok ? 'OK  ' : i.obrigatorio ? 'FALHA' : 'AVISO'}  ${i.nome.padEnd(28)} ${i.detalhe}`);
    if (!i.ok && i.obrigatorio) falhaObrig = true;
  }
  if (falhaObrig) { console.log('\nCorrija os itens FALHA antes de rodar o workflow.'); process.exitCode = 1; }
  else console.log('\nAmbiente pronto.');
}
