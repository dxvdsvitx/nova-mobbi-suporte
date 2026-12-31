import {alterarCacheCore} from '../../services/cache-sessao';
/** Etapa 2.3 — operações administrativas por estabelecimento, sem acesso público ou polling. */
import {
  collection, doc, getDocFromServer, getDocsFromServer, query, where, limit,
  serverTimestamp, Timestamp, writeBatch, updateDoc, runTransaction,
} from 'firebase/firestore';
import { getCoreFirestore } from '../../services/firebase-auth';
import { consultarEstabelecimento } from './estabelecimentos.service';
import { consultarConviteWeb, type ConviteWeb } from './convites-web.service';
import { emailConviteValido, normalizarEmailConvite } from './convites-web.model.mjs';
import { planoMobbiValido } from './estabelecimentos.model.mjs';

export type UsuarioEstabelecimento = {
  uid:string; email:string; estabelecimentoId:string; nomeEstabelecimento:string;
  papel:'responsavel'|'colaborador'; ativo:boolean; criadoEm?:Timestamp; atualizadoEm?:Timestamp;
  nome?:string; funcao?:string; revogado?:boolean;
};
export type ConviteColaborador = ConviteWeb & { papel:'colaborador'; nome:string; funcao:string };

function eventoRef(estabelecimentoId:string) {
  return doc(collection(getCoreFirestore(),'estabelecimentos',estabelecimentoId,'historicoAcessos'));
}
function auditoria(tipo:string,uidAdmin:string,email:string) {
  return {tipo,atorUid:uidAdmin,emailAlvo:email,criadoEm:serverTimestamp()};
}
export async function listarUsuariosEstabelecimento(id:string):Promise<UsuarioEstabelecimento[]> {
  const q=query(collection(getCoreFirestore(),'acessosWeb'),where('estabelecimentoId','==',id),limit(100));
  const snapshot=await getDocsFromServer(q);
  return snapshot.docs.map(s=>s.data() as UsuarioEstabelecimento).sort((a,b)=>a.email.localeCompare(b.email));
}
/** Mantém SOMENTE o nome canônico do responsável no vínculo Web.
 * Para contas já ativadas (V023/V024), uma visita à aba Core faz a correção.
 * Não lê nem expõe CPF/contato/dados administrativos no Web. */
export async function sincronizarNomeResponsavelWeb(estabelecimentoId:string, nomeResponsavel:string, usuarios:UsuarioEstabelecimento[]):Promise<boolean> {
  const principal=usuarios.find(u=>u.papel==='responsavel' && u.estabelecimentoId===estabelecimentoId);
  const nome=nomeResponsavel.trim();
  if (!principal || principal.nome===nome || nome.length<2 || nome.length>120) return false;
  await updateDoc(doc(getCoreFirestore(),'acessosWeb',principal.uid),{
    nome,atualizadoEm:serverTimestamp(),
  });
  return true;
}

export async function listarConvitesEstabelecimento(id:string):Promise<ConviteWeb[]> {
  const q=query(collection(getCoreFirestore(),'convitesWeb'),where('estabelecimentoId','==',id),limit(100));
  const snapshot=await getDocsFromServer(q);
  return snapshot.docs.map(s=>s.data() as ConviteWeb).sort((a,b)=>a.email.localeCompare(b.email));
}
/** Via Core, equipe preparada usa os mesmos quatro documentos atômicos do Web.
 * Não conceder permissões implicitamente nem reaproveitar um acesso definitivo. */
async function alterarConviteGeridoCore(args:{estabelecimentoId:string;email:string;nome?:string;funcao?:string;uidAdmin:string;operacao:'autorizar'|'revogar'}):Promise<boolean>{
  const banco=getCoreFirestore(),id=args.estabelecimentoId,email=normalizarEmailConvite(args.email);
  const g=doc(banco,'estabelecimentos',id,'gestaoUsuarios','atual');
  const e=doc(banco,'estabelecimentos',id),c=doc(banco,'convitesWeb',email),q=doc(banco,'primeiroAcessoConsulta',email),evento=eventoRef(id);
  return runTransaction(banco,async tx=>{
    const [reserva,est,convite]=await Promise.all([tx.get(g),tx.get(e),tx.get(c)]);
    if(!reserva.exists())return false; // compatibilidade somente antes da preparação; Rules bloqueiam corrida com migração.
    if(import.meta.env.VITE_MOBBI_CORE_CONVITES_GERIDOS_ATIVOS!=='1')throw Error('Cadastro gerenciado pelo Core ainda não habilitado.');
    const d=reserva.data(),loja=est.data(),v=convite.data();
    if(d.fase!=='pronto'||!Array.isArray(d.emails)||!Number.isInteger(d.limite)||d.limite!==loja?.limiteColaboradores||loja?.situacao!=='ativo'||!planoMobbiValido(loja.plano))throw Error('Equipe em preparação ou reserva inconsistente. Atualize a lista.');
    if(email===loja.contatoEmail)throw Error('Use outro e-mail para o colaborador.');
    let emails:string[];
    if(args.operacao==='autorizar'){
      if(d.emails.includes(email)||d.emails.length>=d.limite)throw Error('E-mail já reservado ou limite de colaboradores atingido.');
      if(v&&(v.estabelecimentoId!==id||v.papel!=='colaborador'||v.situacao!=='revogado'||v.aceitoPorUid))throw Error('E-mail já utilizado ou revogado definitivamente.');
      emails=[...d.emails,email];
      const dados={nomeEstabelecimento:loja.nomeFantasia,nome:args.nome!,funcao:args.funcao!,gestaoWeb:true,permissoesPropostas:[],situacao:'pendente',atualizadoEm:serverTimestamp()};
      if(v)tx.update(c,dados);else tx.set(c,{...dados,email,estabelecimentoId:id,papel:'colaborador',criadoPor:args.uidAdmin,criadoEm:serverTimestamp()});
    }else{
      if(!v||v.estabelecimentoId!==id||v.papel!=='colaborador'||v.gestaoWeb!==true||v.situacao!=='pendente'||!d.emails.includes(email))throw Error('Somente convites gerenciados pendentes podem ser revogados.');
      emails=d.emails.filter((x:string)=>x!==email);tx.update(c,{situacao:'revogado',atualizadoEm:serverTimestamp()});
    }
    tx.update(g,{emails,emailAlterado:email,operacao:args.operacao,eventoId:evento.id,atualizadoEm:serverTimestamp()});
    tx.set(q,{email,situacao:args.operacao==='autorizar'?'pendente':'revogado',atualizadoEm:serverTimestamp()});
    tx.set(evento,auditoria(args.operacao==='autorizar'?'convite_criado':'convite_revogado',args.uidAdmin,email));
    return true;
  },{maxAttempts:3});
}
export async function autorizarColaborador(args:{estabelecimentoId:string;email:string;nome:string;funcao:string;uidAdmin:string}):Promise<void> {
 return alterarCacheCore(async()=>{
  const email=normalizarEmailConvite(args.email);
  const nome=args.nome.trim();
  const funcao=args.funcao.trim();
  if (!emailConviteValido(email)) throw new Error('Informe um e-mail válido.');
  if (nome.length<2 || nome.length>80) throw new Error('Informe o nome do colaborador (2 a 80 caracteres).');
  if (funcao.length>60) throw new Error('A função deve ter até 60 caracteres.');
  if(await alterarConviteGeridoCore({...args,email,nome,funcao,operacao:'autorizar'}))return;
  const est=await consultarEstabelecimento(args.estabelecimentoId);
  if (!est || est.situacao!=='ativo' || !planoMobbiValido(est.plano)) {
    throw new Error('É necessário concluir o primeiro acesso do responsável e manter o plano configurado antes de convidar colaboradores.');
  }
  if (email===est.contatoEmail) throw new Error('Use outro e-mail para o colaborador.');
  const existente=await consultarConviteWeb(email);
  if (existente && (existente.estabelecimentoId!==est.id || existente.papel!=='colaborador')) {
    throw new Error('Esse e-mail já foi utilizado em outro vínculo ou convite.');
  }
  if (existente?.situacao==='aceito') throw new Error('Esse colaborador já concluiu o primeiro acesso.');
  if (est.limiteColaboradores !== undefined) {
    // Leitura sob demanda no ato administrativo; não adiciona listeners nem polling.
    const [ativos,pendentes]=await Promise.all([
      listarUsuariosEstabelecimento(est.id),listarConvitesEstabelecimento(est.id),
    ]);
    const emails=new Set(ativos.filter(u=>u.papel==='colaborador'&&u.revogado!==true).map(u=>u.email));
    for (const c of pendentes) if(c.papel==='colaborador' && c.situacao==='pendente') emails.add(c.email);
    const novoEmail=!emails.has(email) && !(existente && existente.situacao==='pendente');
    if (novoEmail && emails.size>=est.limiteColaboradores) throw new Error('Limite de colaboradores atingido. Ajuste o limite no Core antes de autorizar outro usuário.');
  }
  const banco=getCoreFirestore();
  const batch=writeBatch(banco);
  batch.set(doc(banco,'convitesWeb',email),{
    email, estabelecimentoId:est.id, nomeEstabelecimento:est.nomeFantasia,
    papel:'colaborador', nome, funcao, situacao:'pendente',
    criadoPor:existente?.criadoPor ?? args.uidAdmin,
    criadoEm:existente?.criadoEm ?? serverTimestamp(),atualizadoEm:serverTimestamp(),
  });
  batch.set(doc(banco,'primeiroAcessoConsulta',email),{email,situacao:'pendente',atualizadoEm:serverTimestamp()});
  batch.set(eventoRef(est.id),auditoria(existente ? 'convite_reenviado' : 'convite_criado',args.uidAdmin,email));
  await batch.commit();

 });
}
export async function revogarConviteColaborador(email:string,estabelecimentoId:string,uidAdmin:string) {
 return alterarCacheCore(async()=>{
  if(await alterarConviteGeridoCore({estabelecimentoId,email,uidAdmin,operacao:'revogar'}))return;
  const convite=await consultarConviteWeb(email);
  if (!convite || convite.estabelecimentoId!==estabelecimentoId || convite.papel!=='colaborador' || convite.situacao!=='pendente') {
    throw new Error('Somente convites pendentes deste estabelecimento podem ser revogados.');
  }
  const banco=getCoreFirestore(); const batch=writeBatch(banco);
  batch.update(doc(banco,'convitesWeb',normalizarEmailConvite(email)),{situacao:'revogado',atualizadoEm:serverTimestamp()});
  batch.set(doc(banco,'primeiroAcessoConsulta',normalizarEmailConvite(email)),{email:normalizarEmailConvite(email),situacao:'revogado',atualizadoEm:serverTimestamp()});
  batch.set(eventoRef(estabelecimentoId),auditoria('convite_revogado',uidAdmin,normalizarEmailConvite(email)));
  await batch.commit();

 });
}
export async function alterarAcessoUsuario(args:{usuario:UsuarioEstabelecimento;ativo:boolean;motivo:string;uidAdmin:string}):Promise<void> {
 return alterarCacheCore(async()=>{
  const {usuario,ativo,uidAdmin}=args;
  const motivo=args.motivo.trim();
  if (motivo.length<5 || motivo.length>300) throw new Error('Informe o motivo (5 a 300 caracteres).');
  if (usuario.revogado===true) throw new Error('Acesso revogado definitivamente.');
  if (usuario.ativo===ativo) return;
  const banco=getCoreFirestore();
  const acessoRef=doc(banco,'acessosWeb',usuario.uid);
  const snapshot=await getDocFromServer(acessoRef);
  if (!snapshot.exists() || snapshot.data().estabelecimentoId!==usuario.estabelecimentoId || snapshot.data().email!==usuario.email || snapshot.data().revogado===true || snapshot.data().ativo!==usuario.ativo) {
    throw new Error('O acesso mudou. Atualize a lista e tente novamente.');
  }
  const batch=writeBatch(banco);
  batch.update(acessoRef,{ativo,atualizadoEm:serverTimestamp()});
  batch.set(eventoRef(usuario.estabelecimentoId),{
    ...auditoria(ativo?'acesso_reativado':'acesso_desativado',uidAdmin,usuario.email),motivo,
  });
  await batch.commit();

 });
}
