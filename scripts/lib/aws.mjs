// Etapa 4 (parte determinística): foto read-only da conta AWS + regras de segurança.
// Só usa operações de leitura (describe/list/get). O hook guard bloqueia mutações.
import fs from 'node:fs';
import path from 'node:path';
import { carregarConfig, executar, gravarJson, lerJson, pastaSaida, garantirDir, hojeISO, hashCurto, log } from './comum.mjs';

function aws(perfil, regiao, ...args) {
  const r = executar('aws', [...args, '--profile', perfil, '--region', regiao, '--output', 'json', '--no-cli-pager']);
  if (!r.ok) return { __erro: r.erro.split('\n').slice(-1)[0].slice(0, 300) };
  try { return JSON.parse(r.saida || '{}'); } catch { return { __erro: 'saída não-JSON' }; }
}

export function snapshot() {
  const cfg = carregarConfig();
  const base = path.join(pastaSaida(cfg, 4), 'aws-snapshot');
  const resumo = [];
  for (const { nome: perfil, regioes } of cfg.aws.perfis) {
    const reg0 = regioes[0];
    const id = aws(perfil, reg0, 'sts', 'get-caller-identity');
    if (id.__erro) { log(`perfil ${perfil}: sem credencial (${id.__erro}). Rode: aws sso login --profile ${perfil}`); resumo.push({ perfil, erro: id.__erro }); continue; }
    const dirG = garantirDir(path.join(base, perfil, 'global'));
    log(`perfil ${perfil} → conta ${id.Account}`);
    gravarJson(path.join(dirG, 'identidade.json'), id);
    gravarJson(path.join(dirG, 'iam.json'), aws(perfil, reg0, 'iam', 'get-account-authorization-details', '--filter', 'User', 'Role', 'Group', 'LocalManagedPolicy'));

    const buckets = aws(perfil, reg0, 's3api', 'list-buckets').Buckets || [];
    gravarJson(path.join(dirG, 's3.json'), buckets.map(b => {
      const pol = aws(perfil, reg0, 's3api', 'get-bucket-policy', '--bucket', b.Name);
      return {
        nome: b.Name,
        politica: pol.Policy ? JSON.parse(pol.Policy) : null,
        bloqueioPublico: aws(perfil, reg0, 's3api', 'get-public-access-block', '--bucket', b.Name).PublicAccessBlockConfiguration || null,
        criptografia: aws(perfil, reg0, 's3api', 'get-bucket-encryption', '--bucket', b.Name).ServerSideEncryptionConfiguration || null,
        tags: aws(perfil, reg0, 's3api', 'get-bucket-tagging', '--bucket', b.Name).TagSet || [],
      };
    }));
    gravarJson(path.join(dirG, 'cloudtrail.json'), aws(perfil, reg0, 'cloudtrail', 'describe-trails', '--include-shadow-trails'));

    for (const regiao of regioes) {
      const d = garantirDir(path.join(base, perfil, regiao));
      log(`  ${regiao}`);
      gravarJson(path.join(d, 'security-groups.json'), aws(perfil, regiao, 'ec2', 'describe-security-groups'));
      gravarJson(path.join(d, 'ec2.json'), aws(perfil, regiao, 'ec2', 'describe-instances', '--query', 'Reservations[].Instances[].{id:InstanceId,ip:PublicIpAddress,imds:MetadataOptions.HttpTokens,sgs:SecurityGroups[].GroupId,tags:Tags}'));
      const filas = aws(perfil, regiao, 'sqs', 'list-queues').QueueUrls || [];
      gravarJson(path.join(d, 'sqs.json'), filas.map(url => ({ url, ...(aws(perfil, regiao, 'sqs', 'get-queue-attributes', '--queue-url', url, '--attribute-names', 'Policy', 'KmsMasterKeyId', 'SqsManagedSseEnabled', 'QueueArn').Attributes || {}) })));
      const topicos = aws(perfil, regiao, 'sns', 'list-topics').Topics || [];
      gravarJson(path.join(d, 'sns.json'), topicos.map(t => aws(perfil, regiao, 'sns', 'get-topic-attributes', '--topic-arn', t.TopicArn).Attributes || { TopicArn: t.TopicArn }));
      gravarJson(path.join(d, 'rds.json'), aws(perfil, regiao, 'rds', 'describe-db-instances', '--query', 'DBInstances[].{id:DBInstanceIdentifier,publico:PubliclyAccessible,cripto:StorageEncrypted,engine:Engine,sgs:VpcSecurityGroups[].VpcSecurityGroupId}'));
      gravarJson(path.join(d, 'lambda.json'), aws(perfil, regiao, 'lambda', 'list-functions', '--query', 'Functions[].{nome:FunctionName,runtime:Runtime,role:Role}'));
      gravarJson(path.join(d, 'msk.json'), aws(perfil, regiao, 'kafka', 'list-clusters-v2'));
      gravarJson(path.join(d, 'apigateway.json'), aws(perfil, regiao, 'apigateway', 'get-rest-apis'));
      gravarJson(path.join(d, 'elbv2.json'), aws(perfil, regiao, 'elbv2', 'describe-load-balancers', '--query', 'LoadBalancers[].{nome:LoadBalancerName,esquema:Scheme,tipo:Type,sgs:SecurityGroups}'));
      gravarJson(path.join(d, 'guardduty.json'), aws(perfil, regiao, 'guardduty', 'list-detectors'));
    }
    resumo.push({ perfil, conta: id.Account, regioes });
  }
  gravarJson(path.join(base, 'resumo.json'), { geradoEm: hojeISO(), perfis: resumo });
  console.log(JSON.stringify(resumo, null, 2));
}

// ---------- Regras ----------
const lista = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
const statements = doc => lista(doc?.Statement);
const principalAberto = p => p === '*' || lista(p?.AWS).includes('*') || lista(p?.Service).includes('*');

export function achado(regra, severidade, recurso, titulo, evidencia, recomendacao, extra = {}) {
  return {
    id: `${regra}-${hashCurto(regra, recurso)}`, regra, origem: regra.split('-')[0].toLowerCase(),
    severidade, prioridade: ['CRITICA', 'ALTA'].includes(severidade) ? 'URGENTE' : 'PLANEJAR',
    recurso, titulo, evidencia, recomendacao, sigla: extra.sigla ?? null, repo: extra.repo ?? null, conta: extra.conta ?? null, regiao: extra.regiao ?? null,
  };
}

function siglaPorTags(tags) {
  const t = lista(tags).find(x => /^(sigla|team|equipe)$/i.test(x.Key));
  return t ? String(t.Value).toLowerCase() : null;
}

export function avaliarSnapshot(dirSnapshot, portasCriticas) {
  const out = [];
  if (!fs.existsSync(dirSnapshot)) return out;
  for (const perfil of fs.readdirSync(dirSnapshot)) {
    const dp = path.join(dirSnapshot, perfil);
    if (!fs.statSync(dp).isDirectory()) continue;
    const conta = lerJson(path.join(dp, 'global', 'identidade.json'), {})?.Account || perfil;
    const ctx = { conta };

    // IAM
    const iam = lerJson(path.join(dp, 'global', 'iam.json'), {});
    const docs = [];
    for (const r of iam.RoleDetailList || []) {
      for (const p of r.RolePolicyList || []) docs.push({ dono: `role/${r.RoleName}`, nome: p.PolicyName, doc: p.PolicyDocument });
      for (const s of statements(r.AssumeRolePolicyDocument)) {
        if (s.Effect === 'Allow' && principalAberto(s.Principal) && !s.Condition) {
          out.push(achado('AWS-IAM-TRUST-ABERTA', 'CRITICA', `${conta}:role/${r.RoleName}`, 'Role pode ser assumida por qualquer principal', JSON.stringify(s).slice(0, 300), 'Restringir Principal à conta/serviço necessário e exigir Condition (ExternalId, aws:PrincipalOrgID).', ctx));
        }
      }
      for (const a of r.AttachedManagedPolicies || []) if (a.PolicyArn.endsWith('/AdministratorAccess')) {
        out.push(achado('AWS-IAM-ADMIN-ANEXADA', 'ALTA', `${conta}:role/${r.RoleName}`, 'Role com AdministratorAccess', a.PolicyArn, 'Substituir por política de menor privilégio gerada a partir do uso real (IAM Access Analyzer).', ctx));
      }
    }
    for (const u of iam.UserDetailList || []) {
      for (const p of u.UserPolicyList || []) docs.push({ dono: `user/${u.UserName}`, nome: p.PolicyName, doc: p.PolicyDocument });
      for (const a of u.AttachedManagedPolicies || []) if (a.PolicyArn.endsWith('/AdministratorAccess')) {
        out.push(achado('AWS-IAM-ADMIN-ANEXADA', 'ALTA', `${conta}:user/${u.UserName}`, 'Usuário IAM com AdministratorAccess', a.PolicyArn, 'Remover usuário IAM de longa duração; usar SSO com permission set mínimo.', ctx));
      }
    }
    for (const p of iam.Policies || []) {
      const v = (p.PolicyVersionList || []).find(x => x.IsDefaultVersion);
      if (v && p.AttachmentCount > 0) docs.push({ dono: `policy/${p.PolicyName}`, nome: p.PolicyName, doc: v.Document });
    }
    for (const { dono, nome, doc } of docs) {
      for (const s of statements(doc)) {
        if (s.Effect !== 'Allow') continue;
        const acoes = lista(s.Action), recursos = lista(s.Resource);
        const recursoTotal = recursos.includes('*');
        if (acoes.includes('*') && recursoTotal) {
          out.push(achado('AWS-IAM-ADMIN-INLINE', 'CRITICA', `${conta}:${dono}:${nome}`, 'Política concede *:* (admin total)', JSON.stringify(s).slice(0, 300), 'Listar só as ações e ARNs usados de fato.', ctx));
        } else if (recursoTotal && acoes.some(a => /^[\w-]+:\*$/.test(a))) {
          out.push(achado('AWS-IAM-SERVICO-CURINGA', 'ALTA', `${conta}:${dono}:${nome}`, `Política com ${acoes.filter(a => a.endsWith(':*')).join(', ')} em Resource *`, JSON.stringify(s).slice(0, 300), 'Trocar curinga por ações específicas e ARNs dos recursos do projeto.', ctx));
        }
        if (recursoTotal && acoes.some(a => /^iam:(PassRole|\*)$/i.test(a))) {
          out.push(achado('AWS-IAM-PASSROLE-ABERTO', 'ALTA', `${conta}:${dono}:${nome}`, 'iam:PassRole em Resource * (escalada de privilégio)', JSON.stringify(s).slice(0, 300), 'Restringir PassRole aos ARNs das roles necessárias e usar condition iam:PassedToService.', ctx));
        }
      }
    }

    // S3
    for (const b of lerJson(path.join(dp, 'global', 's3.json'), []) || []) {
      const c = { ...ctx, sigla: siglaPorTags(b.tags) };
      for (const s of statements(b.politica)) {
        if (s.Effect === 'Allow' && principalAberto(s.Principal)) {
          out.push(achado('AWS-S3-POLITICA-PUBLICA', s.Condition ? 'MEDIA' : 'CRITICA', `s3://${b.nome}`, s.Condition ? 'Bucket com Principal * (com condição — validar)' : 'Bucket com Principal * sem condição', JSON.stringify(s).slice(0, 300), 'Restringir Principal a roles específicas; negar acesso fora da VPC/Org via aws:SourceVpce / aws:PrincipalOrgID.', c));
        }
      }
      const bpa = b.bloqueioPublico;
      if (!bpa || !bpa.BlockPublicAcls || !bpa.BlockPublicPolicy || !bpa.IgnorePublicAcls || !bpa.RestrictPublicBuckets) {
        out.push(achado('AWS-S3-SEM-BLOQUEIO-PUBLICO', 'ALTA', `s3://${b.nome}`, 'Block Public Access incompleto', JSON.stringify(bpa), 'Ativar as 4 flags de Block Public Access no bucket e na conta.', c));
      }
      if (!b.criptografia) out.push(achado('AWS-S3-SEM-CRIPTOGRAFIA', 'MEDIA', `s3://${b.nome}`, 'Bucket sem criptografia padrão configurada', '-', 'Configurar SSE-KMS com chave gerenciada pelo time.', c));
    }

    // CloudTrail
    const trails = lerJson(path.join(dp, 'global', 'cloudtrail.json'), {});
    if (!trails.__erro && !(trails.trailList || []).length) out.push(achado('AWS-CLOUDTRAIL-AUSENTE', 'ALTA', `${conta}`, 'Nenhuma trilha do CloudTrail', '-', 'Criar trail multi-região com validação de log e bucket protegido.', ctx));

    // Regionais
    for (const regiao of fs.readdirSync(dp).filter(x => x !== 'global')) {
      const dr = path.join(dp, regiao);
      if (!fs.statSync(dr).isDirectory()) continue;
      const c = { ...ctx, regiao };
      for (const sg of lerJson(path.join(dr, 'security-groups.json'), {})?.SecurityGroups || []) {
        for (const perm of sg.IpPermissions || []) {
          const abertos = [...(perm.IpRanges || []).filter(r => r.CidrIp === '0.0.0.0/0'), ...(perm.Ipv6Ranges || []).filter(r => r.CidrIpv6 === '::/0')];
          if (!abertos.length) continue;
          const todas = perm.IpProtocol === '-1';
          const de = perm.FromPort ?? 0, ate = perm.ToPort ?? 65535;
          const critica = todas || portasCriticas.some(p => p >= de && p <= ate);
          const soWeb = !todas && de >= 80 && ate <= 443 && [80, 443].includes(de) && [80, 443].includes(ate);
          const sev = critica ? 'CRITICA' : soWeb ? 'BAIXA' : 'ALTA';
          const portas = todas ? 'todas' : de === ate ? `${de}` : `${de}-${ate}`;
          out.push(achado('AWS-SG-ABERTO', sev, `${conta}:${regiao}:${sg.GroupId}:${portas}`, `SG ${sg.GroupName} aberto para internet na porta ${portas}`, `${perm.IpProtocol} ${portas} ← 0.0.0.0/0`, soWeb ? 'Confirmar que é um ALB/CloudFront público; senão restringir origem.' : 'Restringir origem ao CIDR/SG necessário; acesso administrativo via SSM Session Manager.', { ...c, sigla: siglaPorTags(sg.Tags) }));
        }
      }
      for (const q of lerJson(path.join(dr, 'sqs.json'), []) || []) {
        const pol = q.Policy ? JSON.parse(q.Policy) : null;
        for (const s of statements(pol)) if (s.Effect === 'Allow' && principalAberto(s.Principal) && !s.Condition) {
          out.push(achado('AWS-SQS-POLITICA-PUBLICA', 'CRITICA', q.QueueArn || q.url, 'Fila SQS aceita qualquer principal', JSON.stringify(s).slice(0, 300), 'Restringir Principal e usar aws:SourceArn para o tópico/serviço produtor.', c));
        }
        if (!q.KmsMasterKeyId && q.SqsManagedSseEnabled !== 'true') out.push(achado('AWS-SQS-SEM-CRIPTOGRAFIA', 'MEDIA', q.QueueArn || q.url, 'Fila SQS sem criptografia em repouso', '-', 'Ativar SSE-KMS (ou SSE-SQS no mínimo).', c));
      }
      for (const t of lerJson(path.join(dr, 'sns.json'), []) || []) {
        const pol = t.Policy ? JSON.parse(t.Policy) : null;
        for (const s of statements(pol)) if (s.Effect === 'Allow' && principalAberto(s.Principal) && !s.Condition) {
          out.push(achado('AWS-SNS-POLITICA-PUBLICA', 'CRITICA', t.TopicArn, 'Tópico SNS aceita qualquer principal', JSON.stringify(s).slice(0, 300), 'Restringir Principal à conta e aos serviços publicadores.', c));
        }
      }
      for (const db of lerJson(path.join(dr, 'rds.json'), []) || []) {
        if (db.publico) out.push(achado('AWS-RDS-PUBLICO', 'CRITICA', `${conta}:${regiao}:rds:${db.id}`, `Banco ${db.id} publicamente acessível`, `PubliclyAccessible=true (${db.engine})`, 'Desligar PubliclyAccessible e manter em subnet privada.', c));
        if (db.cripto === false) out.push(achado('AWS-RDS-SEM-CRIPTOGRAFIA', 'ALTA', `${conta}:${regiao}:rds:${db.id}`, `Banco ${db.id} sem criptografia`, 'StorageEncrypted=false', 'Recriar a partir de snapshot criptografado com KMS.', c));
      }
      for (const i of lerJson(path.join(dr, 'ec2.json'), []) || []) {
        if (i.imds === 'optional') out.push(achado('AWS-EC2-IMDSV1', 'MEDIA', `${conta}:${regiao}:${i.id}`, 'Instância aceita IMDSv1 (risco de SSRF → credenciais)', 'HttpTokens=optional', 'Exigir IMDSv2 (HttpTokens=required).', { ...c, sigla: siglaPorTags(i.tags) }));
      }
      const gd = lerJson(path.join(dr, 'guardduty.json'), {});
      if (gd && !gd.__erro && !(gd.DetectorIds || []).length) out.push(achado('AWS-GUARDDUTY-AUSENTE', 'MEDIA', `${conta}:${regiao}`, 'GuardDuty desligado na região', '-', 'Ativar GuardDuty (idealmente via Organizations).', c));
    }
  }
  return out;
}

export function avaliarAws() {
  const cfg = carregarConfig();
  const pasta = pastaSaida(cfg, 4);
  const achados = avaliarSnapshot(path.join(pasta, 'aws-snapshot'), cfg.aws.portasCriticas);
  gravarJson(path.join(pasta, 'parciais', 'aws.json'), achados);
  console.log(`aws: ${achados.length} achado(s)`);
  return achados;
}
