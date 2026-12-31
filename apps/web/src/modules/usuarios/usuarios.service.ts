import {cacheWeb,CACHE_TTL,podeCacheWeb,alterarCacheWeb} from '../../services/cache-sessao';
import {comandoUsuarios,TIPOS_USUARIOS} from './usuarios-comandos.service';
/** Usuários 2: somente responsável, consultas pontuais e reserva transacional.
 * As propostas de permissões NÃO concedem acesso operacional. */
import {collection,doc,documentId,getDocFromServer,getDocsFromServer,limit,orderBy,query,runTransaction,serverTimestamp,startAfter,where,type DocumentData,type QueryDocumentSnapshot} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import {CATALOGO,type UsuarioUx} from './usuarios.model.mjs';
export type Equipe={usuarios:UsuarioUx[];limite:number|null;pronto:boolean;emails:string[]};
// Fase 2: comando de permissões pela fundação (Worker /v2/comandos ou Firebase direto). OFF até o Worker ser publicado.
const usuariosFundacaoAtiva=()=>import.meta.env.VITE_MOBBI_USUARIOS_FUNDACAO_ATIVA==='1';
const db=()=>getWebFirestore();
const equipeRef=(id:string)=>doc(db(),'estabelecimentos',id,'gestaoUsuarios','atual');
async function listar(id:string,nome:string){
  const dados:DocumentData[]=[];let cursor:QueryDocumentSnapshot<DocumentData>|undefined;
  for(let pagina=0;pagina<20;pagina++){
    const s=await getDocsFromServer(query(collection(db(),nome),where('estabelecimentoId','==',id),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(100)));
    dados.push(...s.docs.map(d=>d.data()));if(s.size<100)return dados;cursor=s.docs[s.docs.length-1];
  }
  throw new Error('Não foi possível consultar a equipe completa.');
}
const permitidas=new Set(CATALOGO.flatMap(g=>g.acoes.map(([id])=>id)));
const propostas=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter((p):p is string=>typeof p==='string'&&permitidas.has(p)))]:[];
export async function consultarEquipe(id:string,forcar=false):Promise<Equipe>{
 return (cacheWeb.consultar('equipe',[id],async()=>{
  const [g,acessos,convites]=await Promise.all([getDocFromServer(equipeRef(id)),listar(id,'acessosWeb'),listar(id,'convitesWeb')]);
  const c=g.data(),porEmail=new Map(convites.map(v=>[v.email,v]));
  const usuarios:UsuarioUx[]=acessos.map(v=>({id:v.uid,nome:v.nome||v.email,email:v.email,papel:v.papel,funcao:v.papel==='responsavel'?'Responsável principal':v.funcao||'',situacao:v.revogado===true?'revogado':v.ativo?'ativo':'bloqueado',revogacaoDefinitiva:v.revogado===true,gestaoWeb:v.gestaoWeb===true,permissoes:propostas(porEmail.get(v.email)?.permissoesPropostas)}));
  const existentes=new Set(usuarios.map(u=>u.email));
  for(const v of convites){if(v.papel!=='colaborador'||existentes.has(v.email))continue;
    if(v.situacao==='aceito')throw new Error('Vínculo aceito sem acesso na consulta. Atualize a equipe.');
    usuarios.push({id:`convite:${v.email}`,nome:v.nome||v.email,email:v.email,papel:'colaborador',funcao:v.funcao||'',situacao:v.situacao==='revogado'?'revogado':'pendente',gestaoWeb:v.gestaoWeb===true,permissoes:propostas(v.permissoesPropostas)});
  }
  const pronto=c?.fase==='pronto'&&Array.isArray(c.emails)&&Number.isInteger(c.limite);
  return {usuarios:usuarios.sort((a,b)=>a.papel===b.papel?a.nome.localeCompare(b.nome):a.papel==='responsavel'?-1:1),limite:pronto?c.limite:null,pronto,emails:pronto?c.emails:[]};
},{ttl:CACHE_TTL.equipe,permitido:podeCacheWeb(id),forcar}));
}
export async function alterarConvite(args:{id:string;uid:string;nomeEstabelecimento:string;email:string;nome:string;funcao:string;permissoes:string[];operacao:'autorizar'|'revogar';reautorizar?:boolean}){
 if(usuariosFundacaoAtiva())return alterarCacheWeb(["equipe"],async()=>{
  if(args.operacao==='autorizar')await comandoUsuarios(args.id,TIPOS_USUARIOS.CONVITE_AUTORIZAR,{email:args.email,nome:args.nome,funcao:args.funcao,nomeEstabelecimento:args.nomeEstabelecimento,permissoes:args.permissoes,reautorizar:args.reautorizar===true});
  else await comandoUsuarios(args.id,TIPOS_USUARIOS.CONVITE_REVOGAR,{email:args.email});
 });
 return (alterarCacheWeb(["equipe"],async()=>{
  const {id,uid,operacao}=args,email=args.email.trim().toLowerCase(),nome=args.nome.trim(),funcao=args.funcao.trim();
  if(email.length>160||!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email))throw new Error('Informe um e-mail válido.');
  if(operacao==='autorizar'&&(nome.length<2||nome.length>80||funcao.length>60))throw new Error('Confira nome e função.');
  const banco=db(),g=equipeRef(id),convite=doc(banco,'convitesWeb',email),consulta=doc(banco,'primeiroAcessoConsulta',email),evento=doc(collection(banco,'estabelecimentos',id,'historicoAcessos'));
  await runTransaction(banco,async tx=>{
    const snap=await tx.get(g),d=snap.data();
    if(d?.fase!=='pronto'||!Array.isArray(d.emails)||!Number.isInteger(d.limite))throw new Error('O Core ainda precisa preparar a gestão da equipe.');
    let emails:string[];
    if(operacao==='autorizar'){
      if(d.emails.includes(email))throw new Error('Este e-mail já ocupa uma vaga.');
      if(d.emails.length>=d.limite)throw new Error('Limite de colaboradores atingido.');
      emails=[...d.emails,email];
      const dados={nomeEstabelecimento:args.nomeEstabelecimento,nome,funcao,gestaoWeb:true,permissoesPropostas:propostas(args.permissoes),situacao:'pendente',atualizadoEm:serverTimestamp()};
      if(args.reautorizar){const anterior=(await tx.get(convite)).data();if(anterior?.estabelecimentoId!==id||anterior.situacao!=='revogado'||anterior.aceitoPorUid)throw Error('Acesso definitivo revogado ou convite não elegível.');tx.update(convite,dados);}else tx.set(convite,{...dados,email,estabelecimentoId:id,papel:'colaborador',criadoPor:uid,criadoEm:serverTimestamp()});
    }else{
      if(!d.emails.includes(email))throw new Error('O convite não ocupa mais uma vaga.');
      emails=d.emails.filter((v:string)=>v!==email);
      tx.update(convite,{situacao:'revogado',atualizadoEm:serverTimestamp()});
    }
    tx.update(g,{emails,emailAlterado:email,operacao,eventoId:evento.id,atualizadoEm:serverTimestamp()});
    tx.set(consulta,{email,situacao:operacao==='autorizar'?'pendente':'revogado',atualizadoEm:serverTimestamp()});
    tx.set(evento,{tipo:operacao==='autorizar'?'convite_criado':'convite_revogado',atorUid:uid,emailAlvo:email,criadoEm:serverTimestamp()});
  },{maxAttempts:3});
}));
}

/** Atualização pontual do catálogo no convite canônico; não altera vaga, vínculo ou senha. */
export async function salvarPermissoesColaborador(args:{id:string;uid:string;email:string;permissoes:string[]}){
 if(usuariosFundacaoAtiva())return alterarCacheWeb(["equipe"],async()=>{
  await comandoUsuarios(args.id,TIPOS_USUARIOS.PERMISSOES_SALVAR,{email:args.email,permissoes:args.permissoes});
 });
 return (alterarCacheWeb(["equipe"],async()=>{
  const email=args.email.trim().toLowerCase();
  if(!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email))throw Error('E-mail inválido.');
  const ref=doc(db(),'convitesWeb',email);
  await runTransaction(db(),async tx=>{
    const snap=await tx.get(ref),v=snap.data();
    if(v?.estabelecimentoId!==args.id||v.email!==email||v.papel!=='colaborador'||v.gestaoWeb!==true||!['pendente','aceito'].includes(v.situacao))throw Error('Colaborador não elegível.');
    tx.update(ref,{permissoesPropostas:propostas(args.permissoes),permissoesAtualizadasPor:args.uid,atualizadoEm:serverTimestamp()});
  },{maxAttempts:3});
}));
}

/** Bloqueio/reativação do vínculo canônico. Não altera Auth, convite, permissões ou vaga. */
export async function alterarAcessoColaborador(args:{id:string;uid:string;alvoUid:string;email:string;ativo:boolean}){
 if(usuariosFundacaoAtiva())return alterarCacheWeb(["equipe"],async()=>{
  await comandoUsuarios(args.id,TIPOS_USUARIOS.ACESSO_ALTERAR,{alvoUid:args.alvoUid,email:args.email,ativo:args.ativo});
 });
 return (alterarCacheWeb(["equipe"],async()=>{
  const banco=db(),email=args.email.trim().toLowerCase();
  if(!args.alvoUid||args.alvoUid===args.uid||args.alvoUid.includes('/'))throw Error('Colaborador inválido.');
  const ref=doc(banco,'acessosWeb',args.alvoUid),convite=doc(banco,'convitesWeb',email),g=equipeRef(args.id);
  const evento=doc(collection(banco,'estabelecimentos',args.id,'historicoAcessos'));
  await runTransaction(banco,async tx=>{
    const [a,c,q]=await Promise.all([tx.get(ref),tx.get(convite),tx.get(g)]);
    const v=a.data(),cv=c.data(),e=q.data();
    if(v?.uid!==args.alvoUid||v.email!==email||v.estabelecimentoId!==args.id||v.papel!=='colaborador'||v.gestaoWeb!==true||v.ativo!==!args.ativo||cv?.email!==email||cv.estabelecimentoId!==args.id||cv.papel!=='colaborador'||cv.gestaoWeb!==true||cv.situacao!=='aceito'||cv.aceitoPorUid!==args.alvoUid||e?.fase!=='pronto'||!Array.isArray(e.emails)||!e.emails.includes(email))throw Error('O acesso mudou ou não é elegível. Atualize a equipe.');
    tx.update(ref,{ativo:args.ativo,eventoGestaoId:evento.id,atualizadoEm:serverTimestamp()});
    tx.set(evento,{tipo:args.ativo?'acesso_reativado':'acesso_desativado',atorUid:args.uid,uidAlvo:args.alvoUid,emailAlvo:email,criadoEm:serverTimestamp()});
  },{maxAttempts:3});
}));
}

/** 4B: convite canônico + vínculo aceito são alterados juntos, sem tocar no Auth. */
export async function salvarCadastroColaborador(args:{id:string;alvoUid:string;email:string;nome:string;funcao:string}){
 if(usuariosFundacaoAtiva())return alterarCacheWeb(["equipe"],async()=>{
  await comandoUsuarios(args.id,TIPOS_USUARIOS.CADASTRO_SALVAR,{alvoUid:args.alvoUid,email:args.email,nome:args.nome,funcao:args.funcao});
 });
 return (alterarCacheWeb(["equipe"],async()=>{
  const banco=db(),email=args.email.trim().toLowerCase(),nome=args.nome.trim(),funcao=args.funcao.trim();
  if(nome.length<2||nome.length>80||funcao.length>60)throw Error('Confira nome e função.');
  const convite=doc(banco,'convitesWeb',email),g=equipeRef(args.id);
  await runTransaction(banco,async tx=>{
    const [c,q]=await Promise.all([tx.get(convite),tx.get(g)]),v=c.data(),e=q.data();
    if(v?.email!==email||v.estabelecimentoId!==args.id||v.papel!=='colaborador'||v.gestaoWeb!==true||!['pendente','aceito'].includes(v.situacao)||e?.fase!=='pronto'||!Array.isArray(e.emails)||!e.emails.includes(email))throw Error('Colaborador não elegível.');
    const dados={nome,funcao,atualizadoEm:serverTimestamp()};
    if(v.situacao==='aceito'){
      if(v.aceitoPorUid!==args.alvoUid)throw Error('Vínculo mudou.');
      const ref=doc(banco,'acessosWeb',args.alvoUid),a=(await tx.get(ref)).data();
      if(a?.uid!==args.alvoUid||a.email!==email||a.estabelecimentoId!==args.id||a.papel!=='colaborador'||a.gestaoWeb!==true||a.revogado===true)throw Error('Vínculo não elegível.');
      tx.update(ref,dados);
    }
    tx.update(convite,dados);
  },{maxAttempts:3});
}));
}

/** Revogação terminal: cinco documentos atômicos, conserva UID e senha no Auth. */
export async function revogarAcessoDefinitivo(args:{id:string;uid:string;alvoUid:string;email:string}){
 if(usuariosFundacaoAtiva())return alterarCacheWeb(["equipe"],async()=>{
  await comandoUsuarios(args.id,TIPOS_USUARIOS.REVOGAR_DEFINITIVO,{alvoUid:args.alvoUid,email:args.email});
 });
 return (alterarCacheWeb(["equipe"],async()=>{
  const banco=db(),email=args.email.trim().toLowerCase();
  if(!args.alvoUid||args.alvoUid===args.uid||args.alvoUid.includes('/'))throw Error('Colaborador inválido.');
  const ref=doc(banco,'acessosWeb',args.alvoUid),convite=doc(banco,'convitesWeb',email),g=equipeRef(args.id),consulta=doc(banco,'primeiroAcessoConsulta',email);
  const evento=doc(collection(banco,'estabelecimentos',args.id,'historicoAcessos'));
  await runTransaction(banco,async tx=>{
    const [a,c,q]=await Promise.all([tx.get(ref),tx.get(convite),tx.get(g)]),v=a.data(),cv=c.data(),e=q.data();
    if(v?.uid!==args.alvoUid||v.email!==email||v.estabelecimentoId!==args.id||v.papel!=='colaborador'||v.gestaoWeb!==true||v.revogado===true||cv?.email!==email||cv.estabelecimentoId!==args.id||cv.papel!=='colaborador'||cv.gestaoWeb!==true||cv.situacao!=='aceito'||cv.aceitoPorUid!==args.alvoUid||e?.fase!=='pronto'||!Array.isArray(e.emails)||!e.emails.includes(email))throw Error('Vínculo não elegível.');
    tx.update(ref,{ativo:false,revogado:true,revogadoEm:serverTimestamp(),atualizadoEm:serverTimestamp()});
    tx.update(convite,{situacao:'revogado',atualizadoEm:serverTimestamp()});
    tx.update(g,{emails:e.emails.filter((v:string)=>v!==email),emailAlterado:email,operacao:'revogar_definitivo',eventoId:evento.id,atualizadoEm:serverTimestamp()});
    tx.set(consulta,{email,situacao:'revogado',atualizadoEm:serverTimestamp()});
    tx.set(evento,{tipo:'convite_revogado',atorUid:args.uid,emailAlvo:email,criadoEm:serverTimestamp()});
  },{maxAttempts:3});
}));
}
