import {sincronizarDadosLojaWeb} from './dados-loja-projecao.service';
import {alterarCacheCore} from '../../services/cache-sessao';
import { doc, getDocFromServer, setDoc, updateDoc, serverTimestamp, type Timestamp, writeBatch, collection } from 'firebase/firestore';
import { getCoreFirestore } from '../../services/firebase-auth';
import { emailConviteValido, normalizarEmailConvite } from './convites-web.model.mjs';
import { consultarEstabelecimento } from './estabelecimentos.service';
import { planoMobbiValido } from './estabelecimentos.model.mjs';

export type ConviteWeb = {
  email:string; estabelecimentoId:string; nomeEstabelecimento:string;
  papel:'responsavel'|'colaborador'; situacao:'pendente'|'aceito'|'revogado'; nome?:string; funcao?:string;
  criadoPor:string; criadoEm:Timestamp; atualizadoEm:Timestamp; expiraEm?:Timestamp;
  aceitoPorUid?:string; aceitoEm?:Timestamp;
};
const referencia = (email:string) => doc(getCoreFirestore(), 'convitesWeb', normalizarEmailConvite(email));
const consultaRef=(email:string)=>doc(getCoreFirestore(),'primeiroAcessoConsulta',normalizarEmailConvite(email));
/** Compatibilidade: autorizações pendentes antes da V023 recebem projeção
 * mínima na primeira visita administrativa à aba. UMA leitura por pendência. */
export async function sincronizarConsultaPrimeiroAcessoPendente(convite:ConviteWeb):Promise<void> {
  if (convite.situacao!=='pendente' || !emailConviteValido(convite.email)) return;
  const ref=consultaRef(convite.email);
  const atual=await getDocFromServer(ref);
  if (atual.exists() && atual.data().situacao==='pendente') return;
  await setDoc(ref,{email:normalizarEmailConvite(convite.email),situacao:'pendente',atualizadoEm:serverTimestamp()});
}


/** Migração pontual de convite pendente anterior à herança do nome (V025). */
export async function sincronizarNomeConviteResponsavelPendente(convite:ConviteWeb, nomeResponsavel:string):Promise<void> {
  const nome=nomeResponsavel.trim();
  if (convite.papel!=='responsavel' || convite.situacao!=='pendente' || convite.nome===nome) return;
  if (nome.length<2 || nome.length>120) return;
  await updateDoc(referencia(convite.email),{nome,atualizadoEm:serverTimestamp()});
}

/** Leitura pontual: não consulta usuários de outros estabelecimentos. */
export async function consultarConviteWeb(email:string):Promise<ConviteWeb|null> {
  if (!emailConviteValido(email)) return null;
  const snapshot = await getDocFromServer(referencia(email));
  return snapshot.exists() ? snapshot.data() as ConviteWeb : null;
}

/** Autoriza o e-mail no Core; nenhum e-mail/link é enviado. */
export async function autorizarPrimeiroAcessoWeb(args:{email:string;estabelecimentoId:string;nomeEstabelecimento:string;uidAdmin:string;}):Promise<void> {
 return alterarCacheCore(async()=>{
  const email = normalizarEmailConvite(args.email);
  if (!emailConviteValido(email)) throw new Error('Informe um e-mail válido.');
  const estabelecimento = await consultarEstabelecimento(args.estabelecimentoId);
  if (!estabelecimento || !planoMobbiValido(estabelecimento.plano)) {
    throw new Error('Defina e salve um plano antes de autorizar o primeiro acesso.');
  }
  if (estabelecimento.situacao !== 'aguardando_ativacao' || estabelecimento.contatoEmail.trim().toLowerCase() !== email) {
    throw new Error('O estabelecimento não está pronto para receber este convite.');
  }
  const existente = await consultarConviteWeb(email);
  if (existente && existente.estabelecimentoId !== args.estabelecimentoId) {
    throw new Error('Este e-mail já está vinculado a um convite de outro estabelecimento. Uma mesma identidade só pode ter um estabelecimento nesta versão.');
  }
  if (existente?.situacao === 'aceito') throw new Error('Este responsável já concluiu o primeiro acesso.');
  // A projeção mínima só é necessária quando um cliente vai acessar o Web.
  // Não bloquear o cadastro inicial com uma segunda escrita ou getAfter cruzado.
  const banco = getCoreFirestore();
  const projecaoRef = doc(banco,'planosWeb',estabelecimento.id);
  const projecao = await getDocFromServer(projecaoRef);
  if (!projecao.exists() || projecao.data().plano !== estabelecimento.plano
      || projecao.data().estabelecimentoId !== estabelecimento.id
      || projecao.data().fusoHorario !== estabelecimento.fusoHorario) {
    await setDoc(projecaoRef, {estabelecimentoId:estabelecimento.id,
      plano:estabelecimento.plano, fusoHorario:estabelecimento.fusoHorario, atualizadoEm:serverTimestamp()});
  }
  await sincronizarDadosLojaWeb(estabelecimento.id);
  const batch=writeBatch(banco);
  batch.set(referencia(email), {
    email, estabelecimentoId:args.estabelecimentoId, nomeEstabelecimento:args.nomeEstabelecimento,
    papel:'responsavel', nome:estabelecimento.responsavel.trim(), situacao:'pendente', criadoPor:existente?.criadoPor ?? args.uidAdmin,
    criadoEm:existente?.criadoEm ?? serverTimestamp(), atualizadoEm:serverTimestamp(),
  });
  batch.set(consultaRef(email),{email,situacao:'pendente',atualizadoEm:serverTimestamp()});
  batch.set(doc(collection(banco,'estabelecimentos',estabelecimento.id,'historicoAcessos')),
    {tipo:existente?'convite_reenviado':'convite_criado',atorUid:args.uidAdmin,emailAlvo:email,criadoEm:serverTimestamp()});
  await batch.commit();

 });
}

export async function revogarConviteWeb(email:string, estabelecimentoId:string, uidAdmin:string):Promise<void> {
 return alterarCacheCore(async()=>{
  const existente = await consultarConviteWeb(email);
  if (!existente || existente.estabelecimentoId !== estabelecimentoId || existente.situacao !== 'pendente') {
    throw new Error('Somente um convite pendente deste estabelecimento pode ser revogado.');
  }
  const banco=getCoreFirestore(); const batch=writeBatch(banco);
  batch.update(referencia(email),{situacao:'revogado',atualizadoEm:serverTimestamp()});
  batch.set(consultaRef(email),{email:normalizarEmailConvite(email),situacao:'revogado',atualizadoEm:serverTimestamp()});
  batch.set(doc(collection(banco,'estabelecimentos',estabelecimentoId,'historicoAcessos')),
    {tipo:'convite_revogado',atorUid:uidAdmin,emailAlvo:normalizarEmailConvite(email),criadoEm:serverTimestamp()});
  await batch.commit();

 });
}
