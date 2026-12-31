import { collection, doc, getDocFromServer, serverTimestamp, writeBatch, type Timestamp, type Firestore } from 'firebase/firestore';
import { getWebFirestore } from './firebase-firestore';

export type VinculoWeb = {
  uid:string; email:string; estabelecimentoId:string; nomeEstabelecimento:string;
  papel:'responsavel'|'colaborador'; ativo:boolean; criadoEm:Timestamp; nome?:string; funcao?:string; gestaoWeb?:boolean;
};
export type EstadoPrimeiroAcesso = 'pendente' | 'aceito' | 'nao-autorizado';
/** Somente o status minimo, em colecao de consulta publica de documento individual.
 * NUNCA ler convitesWeb nem dados do restaurante antes do login. */
export async function validarEmailPrimeiroAcesso(email:string,db:()=>Firestore=getWebFirestore):Promise<EstadoPrimeiroAcesso> {
  const normalizado = emailNormalizado(email);
  if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(normalizado)) return 'nao-autorizado';
  const snap = await getDocFromServer(doc(db(),'primeiroAcessoConsulta',normalizado));
  if (!snap.exists()) return 'nao-autorizado';
  const situacao = snap.data().situacao;
  return situacao === 'pendente' ? 'pendente' : situacao === 'aceito' ? 'aceito' : 'nao-autorizado';
}
export type ConvitePendente = {
  email:string; estabelecimentoId:string; nomeEstabelecimento:string;
  papel:'responsavel'|'colaborador'; situacao:'pendente'|'aceito'|'revogado'; expiraEm?:Timestamp; nome?:string; funcao?:string; gestaoWeb?:boolean;
};
function emailNormalizado(email:string) { return email.trim().toLowerCase(); }
function codigoErro(error:unknown) {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
}

/** Consultas somente via servidor; nenhum acesso ao Web é liberado por cache. */
export async function consultarVinculoWeb(uid:string, email:string,db:()=>Firestore=getWebFirestore):Promise<VinculoWeb|null> {
  if (!uid || !email) return null;
  try {
    const snap = await getDocFromServer(doc(db(),'acessosWeb',uid));
    if (!snap.exists()) return null;
    const data = snap.data() as VinculoWeb;
    return data.ativo === true && data.uid === uid && data.email === emailNormalizado(email)
      && ['responsavel','colaborador'].includes(data.papel) ? data : null;
  } catch(err) {
    // Antes da ativação, um documento inexistente não pode ser lido sem Rules apropriadas.
    if (codigoErro(err) === 'permission-denied') return null;
    throw err;
  }
}

export async function consultarConviteDoEmail(email:string,db:()=>Firestore=getWebFirestore):Promise<ConvitePendente|null> {
  const normalized = emailNormalizado(email);
  if (!normalized || normalized.includes('/')) return null;
  try {
    const snap = await getDocFromServer(doc(db(),'convitesWeb',normalized));
    if (!snap.exists()) return null;
    const data = snap.data() as ConvitePendente;
    if (data.email !== normalized || !['responsavel','colaborador'].includes(data.papel) || data.situacao !== 'pendente') return null;
    return data;
  } catch(err) {
    if (codigoErro(err) === 'permission-denied') return null;
    throw err;
  }
}

/** Lote atômico — vínculo e convite aceito. Somente o responsável ativa a conta. */
export async function concluirVinculoWeb(uid:string, email:string,db:()=>Firestore=getWebFirestore):Promise<void> {
  const normalizado = emailNormalizado(email);
  const convite = await consultarConviteDoEmail(normalizado,db);
  if (!convite) throw new Error('E-mail não autorizado ou já utilizado. Solicite a liberação ao administrador.');
  const batch = writeBatch(db());
  batch.set(doc(db(),'acessosWeb',uid), {
    uid,email:normalizado,estabelecimentoId:convite.estabelecimentoId,
    nomeEstabelecimento:convite.nomeEstabelecimento,papel:convite.papel,ativo:true,
    ...(convite.papel==='colaborador' ? {nome:convite.nome || '',funcao:convite.funcao || ''}
      : convite.nome?.trim() ? {nome:convite.nome.trim()} : {}),
    ...(convite.gestaoWeb===true?{gestaoWeb:true}:{}),
    criadoEm:serverTimestamp(),
  });
  batch.update(doc(db(),'convitesWeb',normalizado), {
    situacao:'aceito',aceitoPorUid:uid,aceitoEm:serverTimestamp(),atualizadoEm:serverTimestamp(),
  });
  // A consulta da etapa 1 passa a responder 'já ativado' no mesmo lote atômico.
  batch.update(doc(db(),'primeiroAcessoConsulta',normalizado),{
    situacao:'aceito',atualizadoEm:serverTimestamp(),
  });
  if (convite.papel==='responsavel') {
    batch.update(doc(db(),'estabelecimentos',convite.estabelecimentoId), {
      situacao:'ativo',atualizadoEm:serverTimestamp(),
    });
  }
  batch.set(doc(collection(db(),'estabelecimentos',convite.estabelecimentoId,'historicoAcessos')),
    {tipo:'convite_aceito',atorUid:uid,emailAlvo:normalizado,criadoEm:serverTimestamp()});
  await batch.commit();
}

/** Plano verificado pelo servidor, sem conceder acesso aos dados privados do Core. */
export async function consultarPlanoDoEstabelecimento(estabelecimentoId:string,db:()=>Firestore=getWebFirestore):Promise<'essencial'|'plus'|'pro'|null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(estabelecimentoId)) return null;
  const snap = await getDocFromServer(doc(db(),'planosWeb',estabelecimentoId));
  if (!snap.exists()) return null;
  const data = snap.data();
  if (data.estabelecimentoId !== estabelecimentoId) return null;
  return ['essencial','plus','pro'].includes(data.plano) ? data.plano : null;
}
