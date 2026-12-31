import {sincronizarDadosLojaWeb} from './dados-loja-projecao.service';
import {cacheCore,podeCacheCore,alterarCacheCore} from '../../services/cache-sessao';
import { addDoc, collection, doc, getDocFromServer, getDocsFromServer,
  limit, orderBy, query, serverTimestamp, startAfter, startAt, endAt, updateDoc, writeBatch, runTransaction,
  type DocumentData, type QueryDocumentSnapshot, type Timestamp } from 'firebase/firestore';
import { getCoreFirestore } from '../../services/firebase-auth';
import { cadastroParaFirestore, somenteAlfanumericos, nomeParaBusca, planoMobbiValido, TAMANHO_PAGINA, STATUS_CADASTRO } from './estabelecimentos.model.mjs';

export type Estabelecimento = {
  id:string; nomeFantasia:string; razaoSocial:string; cnpj:string; cpf:string; tipoDocumento:string; categoria:string; responsavel:string;
  contatoEmail:string; contatoTelefone:string; contatoWhatsapp:boolean; endereco:Record<string,string>; fusoHorario:string; observacoes:string;
  situacao:string; plano?:string; limiteColaboradores?:number; criadoEm?:Timestamp; atualizadoEm?:Timestamp;
};
export type PaginaEstabelecimentos = { itens:Estabelecimento[]; proximoCursor:QueryDocumentSnapshot<DocumentData>|null; };
const registros = () => collection(getCoreFirestore(), 'estabelecimentos');
function adaptar(id:string, dados:DocumentData):Estabelecimento {
  return { id, nomeFantasia: dados.nomeFantasia ?? '', razaoSocial:dados.razaoSocial ?? '',
    cnpj:dados.cnpj ?? '', cpf:dados.cpf ?? '', categoria:dados.categoria ?? '',
    tipoDocumento:dados.tipoDocumento ?? (dados.cnpj ? 'cnpj' : dados.cpf ? 'cpf' : 'nenhum'),
    responsavel:dados.responsavel ?? '',
    contatoEmail:dados.contatoEmail ?? '', contatoTelefone:dados.contatoTelefone ?? '',
    contatoWhatsapp:dados.contatoWhatsapp === true,
    endereco:dados.endereco ?? {}, fusoHorario:dados.fusoHorario ?? '', observacoes:dados.observacoes ?? '',
    situacao:dados.situacao ?? STATUS_CADASTRO,
    plano:planoMobbiValido(dados.plano) ? dados.plano : undefined, limiteColaboradores:Number.isInteger(dados.limiteColaboradores) ? dados.limiteColaboradores : undefined, criadoEm:dados.criadoEm, atualizadoEm:dados.atualizadoEm };
}
export async function buscarEstabelecimentos(texto:string, cursor?:QueryDocumentSnapshot<DocumentData>|null):Promise<PaginaEstabelecimentos> {
  return cacheCore.consultar('estabelecimentos',[texto,cursor?.id??null,cursor?.data()?.atualizadoEm?.seconds??null],async()=>{
  const busca = texto.trim();
  const documento = somenteAlfanumericos(busca);
  // CPF completo ou CNPJ (numérico e alfanumérico) com 12+ caracteres.
  const pareceDocumento = /^[0-9A-Z.\/-]+$/i.test(busca) && /[0-9]/.test(documento);
  const cpf = pareceDocumento && /^\d{11}$/.test(documento);
  const cnpj = pareceDocumento && documento.length >= 12 && documento.length <= 14;
  const ordenacao = cpf ? 'cpf' : cnpj ? 'cnpj' : busca ? 'nomeBusca' : 'criadoEm';
  const prefix = cpf || cnpj ? documento : busca ? nomeParaBusca(busca) : '';
  const restricoes = busca
    ? [orderBy(ordenacao), startAt(prefix), endAt(prefix + '\uf8ff')]
    : [orderBy(ordenacao,'desc')];
  const consulta = query(registros(), ...restricoes, ...(cursor ? [startAfter(cursor)] : []), limit(TAMANHO_PAGINA + 1));
  const resultado = await getDocsFromServer(consulta);
  const documentos = resultado.docs.slice(0,TAMANHO_PAGINA);
  return {itens:documentos.map(s => adaptar(s.id,s.data())),
    proximoCursor: resultado.size > TAMANHO_PAGINA ? documentos[documentos.length - 1] : null};
  },{ttl:45_000,permitido:podeCacheCore()});
}
export async function consultarEstabelecimento(id:string):Promise<Estabelecimento|null> {
  const snapshot = await getDocFromServer(doc(getCoreFirestore(),'estabelecimentos',id));
  return snapshot.exists() ? adaptar(snapshot.id, snapshot.data()) : null;
}
export async function criarEstabelecimento(dados:Record<string,string>, uid:string):Promise<string> {
 return alterarCacheCore(async()=>{
  const documento = await addDoc(registros(), {...cadastroParaFirestore(dados),
    situacao:STATUS_CADASTRO, criadoPor:uid, criadoEm:serverTimestamp(), atualizadoEm:serverTimestamp()});
  return documento.id;

 });
}
/** A sincronização do fuso é uma projeção do cadastro para o Web.
 * Ela não pode impedir o salvamento do cadastro administrativo, pois o Core
 * deve funcionar mesmo quando a projeção não tiver sido migrada/publicada.
 * Uma falha é reportada à UI: nunca anunciar sincronização que não ocorreu. */
export type ResultadoSincronizacaoFuso = 'sincronizado'|'sem_projecao'|'pendente_permissao'|'pendente_outro';
async function sincronizarFusoNoWeb(id:string,fusoHorario:string):Promise<ResultadoSincronizacaoFuso> {
  try {
    const banco=getCoreFirestore();
    const core=await getDocFromServer(doc(banco,'estabelecimentos',id));
    if(!core.exists()) return 'pendente_outro';
    const plano=core.data().plano;
    const projecaoRef=doc(banco,'planosWeb',id);
    const projecao=await getDocFromServer(projecaoRef);
    if (!projecao.exists()) return core.data().situacao==='ativo' ? 'pendente_outro' : 'sem_projecao';
    if(!planoMobbiValido(plano)) return 'pendente_outro';
    const atual=projecao.data();
    const chavesPermitidas=['estabelecimentoId','plano','fusoHorario','atualizadoEm'];
    // Se a projeção estiver inconsistente ou contiver campos inesperados,
    // NÃO a sobrescreva. Sinalize pendência para investigação controlada.
    if(atual.estabelecimentoId!==id || atual.plano!==plano
      || !Object.keys(atual).every(campo=>chavesPermitidas.includes(campo))) return 'pendente_outro';
    if(atual.fusoHorario===fusoHorario) return 'sincronizado';
    await updateDoc(projecaoRef,{fusoHorario,atualizadoEm:serverTimestamp()});
    return 'sincronizado';
  } catch(erro) {
    const codigo=erro && typeof erro==='object' && 'code' in erro ? String(erro.code) : '';
    return codigo==='permission-denied' ? 'pendente_permissao' : 'pendente_outro';
  }
}
/** Troca de contato nunca muda o login Auth. Convite pendente anterior é revogado
 * na MESMA transação do cadastro (mantém essa integridade inalterada). */
async function salvarDadosComConviteSeguro(id:string,campos:Record<string,unknown>,uidAdmin:string):Promise<ResultadoSincronizacaoFuso> {
  const banco=getCoreFirestore();
  const estabelecimentoRef=doc(banco,'estabelecimentos',id);
  await runTransaction(banco,async tx=>{
    const anterior=await tx.get(estabelecimentoRef);
    if (!anterior.exists()) throw new Error('Estabelecimento não encontrado.');
    const antigoEmail=String(anterior.data().contatoEmail || '').trim().toLowerCase();
    const novoEmail=String(campos.contatoEmail || antigoEmail).trim().toLowerCase();
    const conviteRef=antigoEmail && antigoEmail!==novoEmail ? doc(banco,'convitesWeb',antigoEmail) : null;
    const convite=conviteRef ? await tx.get(conviteRef) : null;
    // NÃO incluir planosWeb na transação administrativa: uma regra da projeção
    // jamais deve reverter o cadastro do estabelecimento.
    tx.update(estabelecimentoRef,{...campos,atualizadoEm:serverTimestamp()});
    if (antigoEmail!==novoEmail) {
      tx.set(doc(collection(banco,'estabelecimentos',id,'historicoAcessos')),
        {tipo:'email_contato_alterado',atorUid:uidAdmin,emailAlvo:novoEmail,criadoEm:serverTimestamp()});
    }
    if (conviteRef && convite?.exists() && convite.data().estabelecimentoId===id
        && convite.data().papel==='responsavel' && convite.data().situacao==='pendente') {
      tx.update(conviteRef,{situacao:'revogado',atualizadoEm:serverTimestamp()});
      tx.set(doc(banco,'primeiroAcessoConsulta',antigoEmail),{email:antigoEmail,situacao:'revogado',atualizadoEm:serverTimestamp()});
    }
  });
  // Uma sincronização de fuso falha sem desfazer o cadastro já salvo. A UI
  // recebe o estado exato (pendente ou sincronizado), sem sucesso enganoso.
  const fuso=typeof campos.fusoHorario==='string'?await sincronizarFusoNoWeb(id,campos.fusoHorario):'sem_projecao';
  if(fuso==='sincronizado'){try{await sincronizarDadosLojaWeb(id);}catch{return 'pendente_outro';}}
  return fuso;
}
export async function atualizarEstabelecimento(id:string,dados:Record<string,string>,uidAdmin:string):Promise<ResultadoSincronizacaoFuso> {
 return alterarCacheCore(async()=>{
  return salvarDadosComConviteSeguro(id,cadastroParaFirestore(dados),uidAdmin);

 });
}
export async function atualizarEmailResponsavel(id:string,contatoEmail:string,uidAdmin:string):Promise<void> {
 return alterarCacheCore(async()=>{
  await salvarDadosComConviteSeguro(id,{contatoEmail:contatoEmail.trim().toLowerCase()},uidAdmin);

 });
}

/** Na primeira atribuição, o plano é apenas um campo administrativo.
 * A projeção do Web nasce somente quando o Core autoriza o primeiro convite.
 * Após a projeção existir, alterações de plano atualizam ambos os documentos
 * atomicamente para evitar um plano desatualizado no Web. */
export async function definirPlanoEstabelecimento(id:string, plano:string):Promise<void> {
 return alterarCacheCore(async()=>{
  if (!planoMobbiValido(plano)) throw new Error('Selecione um plano válido da Mobbi.');
  const banco = getCoreFirestore();
  const estabelecimentoRef = doc(banco,'estabelecimentos',id);
  const projecaoRef = doc(banco,'planosWeb',id);
  const projecao = await getDocFromServer(projecaoRef);
  if (!projecao.exists()) {
    // Cliente ainda não convidado: somente UMA escrita.
    await updateDoc(estabelecimentoRef, {plano,atualizadoEm:serverTimestamp()});
    return;
  }
  // Reconciliar também o fuso sem expor os demais campos administrativos ao Web.
  const estabelecimento=await getDocFromServer(estabelecimentoRef);
  if(!estabelecimento.exists())throw new Error('Estabelecimento não encontrado.');
  const fusoHorario=String(estabelecimento.data().fusoHorario||'');
  const batch = writeBatch(banco);
  batch.update(estabelecimentoRef, {plano,atualizadoEm:serverTimestamp()});
  batch.set(projecaoRef, {estabelecimentoId:id,plano,fusoHorario,atualizadoEm:serverTimestamp()});
  await batch.commit();
  await sincronizarDadosLojaWeb(id).catch(()=>undefined);

 });
}

/** Limite administrativo do número de colaboradores do tenant. Nenhum usuário Web escreve este campo. */
export async function definirLimiteColaboradores(id:string, quantidade:number):Promise<void> {
 return alterarCacheCore(async()=>{
  if (!Number.isSafeInteger(quantidade) || quantidade < 0 || quantidade > 100) {
    throw new Error('Informe um limite entre 0 e 100 colaboradores.');
  }
  if(import.meta.env.VITE_MOBBI_USUARIOS_REAL_ATIVO!=='1'){
    await updateDoc(doc(getCoreFirestore(),'estabelecimentos',id),{limiteColaboradores:quantidade,atualizadoEm:serverTimestamp()});return;
  }
  const banco=getCoreFirestore();
  const equipe=doc(banco,'estabelecimentos',id,'gestaoUsuarios','atual');
  await runTransaction(banco,async tx=>{
    const atual=await tx.get(equipe);
    tx.update(doc(banco,'estabelecimentos',id),{limiteColaboradores:quantidade,atualizadoEm:serverTimestamp()});
    if(atual.exists())tx.update(equipe,{limite:quantidade,atualizadoEm:serverTimestamp()});
  });

 });
}
