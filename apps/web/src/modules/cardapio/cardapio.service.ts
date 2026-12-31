import {contingenciaIntegradaHabilitada,contingenciaIntegradaSDK} from '../pedidos/contingencia-integrada.service';
import {comandoCardapio,exigirCardapio} from './cardapio-comandos.service';
import {TIPOS_CARDAPIO} from '@mobbi/dominio-cardapio/comandos';
import {cacheWeb,CACHE_TTL,podeCacheWeb,alterarCacheWeb} from '../../services/cache-sessao';
import { collection, doc, deleteDoc, getDocFromServer, getDocsFromServer as getDocs, limit, orderBy, query, deleteField, serverTimestamp, setDoc, updateDoc, where, startAfter, startAt, endAt, writeBatch, runTransaction, type DocumentData, type QueryConstraint, type QueryDocumentSnapshot, type Transaction } from 'firebase/firestore';
import type { FormacaoPreco } from './precificacao.model.mjs';
import { getWebFirebaseApp, demoVisual } from '../../services/firebase-auth';
import { getWebFirestore } from '../../services/firebase-firestore';
import { getAuth } from 'firebase/auth';
import { consultarVinculoWeb, consultarPlanoDoEstabelecimento } from '../../services/acesso-estabelecimento';
import { CARDAPIO_CATEGORIA_MAX, CARDAPIO_PAGINA, categoriaValida, normalizarBusca, precoEmCentavos, perguntasParaSalvar, variacoesParaSalvar, itensVariacaoParaSalvar, perguntasParaEdicao, basePergunta, resolverPerguntasCompartilhadas, CARDAPIO_GRUPOS_PAGINA, validarItem, alterarDisponibilidadeLocal, type AlvoDisponibilidade, type DisponibilidadeCardapio, type DuracaoDesativacao, FUSOS_CARDAPIO, type ItemDraft, type ModalidadeItem, type PerguntaSalva, type PerguntaDraft, type VariacaoSalva, type ItemInternoSalvo } from './cardapio.model.mjs';

// Arquivo imutável do preço vigente (inclusive variantes e complementos).
const historicoPiloto=(id:string)=>id==='0MDFf7OZb2iDZSBPABP5'&&import.meta.env.VITE_MOBBI_FIREBASE_PROJECT_ID==='gestao-mobbi-v2'&&import.meta.env.VITE_MOBBI_FINANCEIRO_OPERACIONAL_CANDIDATO==='1';
// Fase 2: comandos pela fundação (Worker/Firebase direto). OFF até o Worker com /v2/comandos ser publicado.
const cardapioFundacaoAtiva=()=>import.meta.env.VITE_MOBBI_CARDAPIO_FUNDACAO_ATIVA==='1';
function chaveComando():string{return globalThis.crypto?.randomUUID?globalThis.crypto.randomUUID():'chave-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);}
function arquivarItem(tx:Transaction,ref:ReturnType<typeof chave>,anterior:DocumentData){
 const rev=anterior.revisaoHistorico??0;
 if(!Number.isSafeInteger(rev)||rev<0||rev>=2147483647)throw Error('Histórico do item indisponível. Atualize a consulta.');
 tx.set(doc(ref,'historico',String(rev)),{item:anterior,encerradoEm:serverTimestamp()});
 return rev+1;
}
export type Categoria = {id:string;nome:string;nomeBusca:string};
export type Item = {id:string;tipo:'menu'|'produto';nome:string;nomeBusca:string;categoriaId:string;descricao:string;precoCentavos:number;codigoBarras:string;imagemUrl:string;formacaoPreco?:FormacaoPreco;perguntas?:PerguntaSalva[];variacoes?:VariacaoSalva[];opcoesVariacao?:ItemInternoSalvo[];disponibilidade?:DisponibilidadeCardapio;criadoPor:string;criadoEm?:unknown;atualizadoEm?:unknown};
export type FiltrosItens = {busca:string;tipo:string;categoriaId:string};
export type CursorItem = QueryDocumentSnapshot<DocumentData>;
function db() {return getWebFirestore();}
function colecao(id:string, sub:string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('Estabelecimento inválido.');
  return collection(db(),'estabelecimentos',id,sub);
}
function chave(id:string,sub:string,registroId:string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(registroId)) throw new Error('Registro inválido.');
  return doc(colecao(id,sub),registroId);
}
function mapCategoria(snapshot:QueryDocumentSnapshot<DocumentData>):Categoria {return {id:snapshot.id,...snapshot.data()} as Categoria;}
function mapItem(snapshot:QueryDocumentSnapshot<DocumentData>):Item {return {id:snapshot.id,...snapshot.data()} as Item;}

export type GrupoReutilizavel={id:string;tituloBusca:string;pergunta:PerguntaSalva};
/** A biblioteca de perguntas é segregada por estabelecimento, consulta somente sob demanda. */
export async function listarGrupos(estabelecimentoId:string):Promise<{grupos:GrupoReutilizavel[];limiteAtingido:boolean}> {
 return (cacheWeb.consultar('cardapio-grupos',[estabelecimentoId,"grupos"],async()=>{
  const snapshot=await getDocs(query(colecao(estabelecimentoId,'cardapioGrupos'),orderBy('tituloBusca'),limit(CARDAPIO_GRUPOS_PAGINA+1)));
  return {grupos:snapshot.docs.slice(0,CARDAPIO_GRUPOS_PAGINA).map(s=>({id:s.id,...s.data()}) as GrupoReutilizavel),
    limiteAtingido:snapshot.size>CARDAPIO_GRUPOS_PAGINA};
},{ttl:CACHE_TTL.cardapio,permitido:podeCacheWeb(estabelecimentoId)}));
}
export async function resolverGruposDoItem(estabelecimentoId:string,perguntas:PerguntaSalva[]):Promise<{perguntas:PerguntaDraft[];ausentes:string[]}> {
  const ids=[...new Set(perguntas.map(p=>p.grupoId).filter((v):v is string=>Boolean(v)))];
  if(!ids.length)return {perguntas:perguntasParaEdicao(perguntas),ausentes:[]};
  const docs=await Promise.all(ids.map(id=>getDocFromServer(chave(estabelecimentoId,'cardapioGrupos',id))));
  const grupos:Record<string,PerguntaDraft>={};const ausentes:string[]=[];
  docs.forEach((d,i)=>{if(d.exists())grupos[ids[i]]=perguntasParaEdicao([d.data().pergunta as PerguntaSalva])[0];else ausentes.push(ids[i]);});
  return {perguntas:resolverPerguntasCompartilhadas(perguntasParaEdicao(perguntas),grupos),ausentes};
}
/**
 * Leitura alternativa pontual quando o WebChannel do SDK falhar.
 * A auditoria REST de 18/11 confirmou HTTP 200 para esta coleção na mesma sessão.
 * A API REST aplica exatamente as mesmas Firestore Rules; não é um bypass.
 * Não grava, não faz polling, não muda o rascunho e não guarda credenciais.
 */
async function listarCategoriasRest(estabelecimentoId:string):Promise<{categorias:Categoria[];limiteAtingido:boolean}> {
  // Revalidar antes de construir a URL, sem exibir IDs de tenant ou usuário.
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(estabelecimentoId)) throw new Error('Estabelecimento inválido.');
  const app=getWebFirebaseApp();
  const projectId=app.options.projectId;
  if (!projectId || !/^[A-Za-z0-9-]{3,100}$/.test(projectId)) throw new Error('Serviço de consulta indisponível.');
  const auth=getAuth(app);
  await auth.authStateReady();
  const usuario=auth.currentUser;
  if(!usuario)throw Object.assign(new Error('Sessão expirada.'),{code:'unauthenticated'});
  const token=await usuario.getIdToken();
  const params=new URLSearchParams({pageSize:String(CARDAPIO_CATEGORIA_MAX+1),orderBy:'nomeBusca'});
  const caminho=`${demoVisual?'http://127.0.0.1:8289':'https://firestore.googleapis.com'}/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/estabelecimentos/${encodeURIComponent(estabelecimentoId)}/cardapioCategorias?${params.toString()}`;
  try {
    const resposta=await fetch(caminho,{method:'GET',headers:{Authorization:`Bearer ${token}`,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(!resposta.ok){
      const code=resposta.status===401?'unauthenticated':resposta.status===403?'permission-denied':'unavailable';
      throw Object.assign(new Error('Falha ao consultar categorias no servidor.'),{code});
    }
    const body=await resposta.json() as {documents?:Array<{name?:string;fields?:{nome?:{stringValue?:string};nomeBusca?:{stringValue?:string}}}>};
    if(body.documents!==undefined && !Array.isArray(body.documents))throw new Error('Resposta de categorias inesperada.');
    const docs=body.documents||[];
    const categorias:Categoria[]=docs.map(item=>{
      const id=item.name?.split('/').pop();
      const nome=item.fields?.nome?.stringValue;
      const nomeBusca=item.fields?.nomeBusca?.stringValue;
      if(!id || typeof nome!=='string' || typeof nomeBusca!=='string')throw new Error('Categoria incompleta no servidor.');
      return {id,nome,nomeBusca};
    });
    return {categorias:categorias.slice(0,CARDAPIO_CATEGORIA_MAX),limiteAtingido:docs.length>CARDAPIO_CATEGORIA_MAX};
  }catch(erro){
    if(erro instanceof Error && (erro.name==='AbortError' || erro.name==='TimeoutError'))throw Object.assign(new Error('Tempo de consulta esgotado.'),{code:'unavailable'});
    throw erro;
  }
}

/** Consulta limitada, disparada pela navegação/filtro; sem listeners ou polling. */
export async function listarCategorias(estabelecimentoId:string,forcar=false):Promise<{categorias:Categoria[];limiteAtingido:boolean}> {
 return (cacheWeb.consultar('cardapio-categorias',[estabelecimentoId,"categorias"],async()=>{
  try {
    const result=await getDocs(query(colecao(estabelecimentoId,'cardapioCategorias'),orderBy('nomeBusca'),limit(CARDAPIO_CATEGORIA_MAX+1)));
    return {categorias:result.docs.slice(0,CARDAPIO_CATEGORIA_MAX).map(mapCategoria),limiteAtingido:result.docs.length>CARDAPIO_CATEGORIA_MAX};
  }catch(erro){
    const codigo=typeof erro==='object' && erro!==null && 'code' in erro ? String(erro.code) : '';
    if(!['permission-denied','unavailable','deadline-exceeded'].includes(codigo))throw erro;
    // Se a REST também negar, NÃO esconder a negativa; mesma autorização do servidor.
    return listarCategoriasRest(estabelecimentoId);
  }
},{ttl:CACHE_TTL.cardapio,permitido:podeCacheWeb(estabelecimentoId),forcar}));
}
export async function criarCategoria(estabelecimentoId:string,nome:string):Promise<Categoria> {
 if(cardapioFundacaoAtiva())return alterarCacheWeb(["cardapio-categorias"],async()=>{
  const dados=exigirCardapio<{id:string;nome:string;nomeBusca:string}>(await comandoCardapio(estabelecimentoId,TIPOS_CARDAPIO.CATEGORIA_CRIAR,{nome},chaveComando()));
  return {id:dados.id,nome:dados.nome,nomeBusca:dados.nomeBusca};
 });
 return (alterarCacheWeb(["cardapio-categorias"],async()=>{
  const limpo=nome.trim().replace(/\s+/g,' ');
  if (!categoriaValida(limpo)) throw new Error('Informe o nome da categoria, com 2 a 60 caracteres.');
  const ref=doc(colecao(estabelecimentoId,'cardapioCategorias'));
  const payload={nome:limpo,nomeBusca:normalizarBusca(limpo),criadoEm:serverTimestamp(),atualizadoEm:serverTimestamp()};
  await setDoc(ref,payload);
  return {id:ref.id,nome:limpo,nomeBusca:payload.nomeBusca};
}));
}
export async function editarCategoria(estabelecimentoId:string,id:string,nome:string):Promise<void> {
 if(cardapioFundacaoAtiva())return alterarCacheWeb(["cardapio-categorias"],async()=>{
  exigirCardapio(await comandoCardapio(estabelecimentoId,TIPOS_CARDAPIO.CATEGORIA_EDITAR,{categoriaId:id,nome},chaveComando()));
 });
 return (alterarCacheWeb(["cardapio-categorias"],async()=>{
  const limpo=nome.trim().replace(/\s+/g,' ');
  if (!categoriaValida(limpo)) throw new Error('Informe o nome da categoria, com 2 a 60 caracteres.');
  await updateDoc(chave(estabelecimentoId,'cardapioCategorias',id),{nome:limpo,nomeBusca:normalizarBusca(limpo),atualizadoEm:serverTimestamp()});
}));
}
/** Exclusão administrativa sob demanda. Rules continuam proibindo delete direto. */
function endpointCategorias():string {
  const valor=String(import.meta.env.VITE_MOBBI_CARDAPIO_WORKER_URL||'').trim().replace(/\/$/,'');
  try {const url=new URL(valor);return url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/'?url.origin:'';}catch{return '';}
}
export function exclusaoCategoriasConfigurada():boolean {return Boolean(endpointCategorias());}
export async function excluirCategoria(estabelecimentoId:string,id:string):Promise<void> {
 if(cardapioFundacaoAtiva())return alterarCacheWeb(["cardapio-categorias","cardapio-itens"],async()=>{
  exigirCardapio(await comandoCardapio(estabelecimentoId,TIPOS_CARDAPIO.CATEGORIA_EXCLUIR,{categoriaId:id},chaveComando()));
 });
 return (alterarCacheWeb(["cardapio-categorias","cardapio-itens"],async()=>{
  const endpoint=endpointCategorias();
  if(!endpoint)throw new Error('A exclusão de categorias ainda não está habilitada.');
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(estabelecimentoId)||! /^[A-Za-z0-9_-]{1,128}$/.test(id))throw new Error('Categoria inválida.');
  const usuario=getAuth(getWebFirebaseApp()).currentUser;
  if(!usuario)throw new Error('Sessão expirada.');
  if(contingenciaIntegradaHabilitada(estabelecimentoId)){
    const politica=await contingenciaIntegradaSDK(estabelecimentoId,usuario.uid).politica().catch(()=>null);
    if(!politica||politica.ativa)throw Error('Exclusão temporariamente indisponível. Tente novamente mais tarde.');
  }
  const token=await usuario.getIdToken();
  const r=await fetch(`${endpoint}/categorias/excluir`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({estabelecimentoId,categoriaId:id}),signal:AbortSignal.timeout(45000),cache:'no-store'}).catch(()=>{throw Error('Exclusão temporariamente indisponível. Atualize a lista antes de tentar novamente.');});
  const dados=await r.json().catch(()=>null);
  if(!r.ok)throw new Error(typeof dados?.erro==='string'?dados.erro:'Não foi possível confirmar a exclusão.');
  if(dados?.excluida!==true)throw new Error('Exclusão não confirmada. Atualize a página antes de tentar novamente.');
}));
}
export async function listarItens(estabelecimentoId:string,filtros:FiltrosItens,cursor?:CursorItem):Promise<{itens:Item[];proximo?:CursorItem}> {
 return (cacheWeb.consultar('cardapio-itens',[estabelecimentoId,"itens",filtros.busca,filtros.tipo,filtros.categoriaId,cursor?.id??null,cursor?.data()?.nomeBusca??null],async()=>{
  const constraints:QueryConstraint[] = [];
  if (filtros.tipo === 'menu' || filtros.tipo === 'produto') constraints.push(where('tipo','==',filtros.tipo));
  if (filtros.categoriaId) constraints.push(where('categoriaId','==',filtros.categoriaId));
  constraints.push(orderBy('nomeBusca'));
  const termo=normalizarBusca(filtros.busca).slice(0,120);
  if (termo) {
    if (!cursor) constraints.push(startAt(termo));
    constraints.push(endAt(termo+'\uf8ff'));
  }
  if (cursor) constraints.push(startAfter(cursor));
  constraints.push(limit(CARDAPIO_PAGINA+1));
  const snapshot=await getDocs(query(colecao(estabelecimentoId,'cardapioItens'),...constraints));
  const docs=snapshot.docs.slice(0,CARDAPIO_PAGINA);
  return {itens:docs.map(mapItem),proximo:snapshot.docs.length>CARDAPIO_PAGINA?docs[docs.length-1]:undefined};
},{ttl:60_000,permitido:podeCacheWeb(estabelecimentoId)}));
}
export async function consultarItem(estabelecimentoId:string,id:string,forcar=false):Promise<Item|null> {
 return (cacheWeb.consultar('cardapio-itens',[estabelecimentoId,"item",id],async()=>{
  const snapshot=await getDocFromServer(chave(estabelecimentoId,'cardapioItens',id));
  return snapshot.exists()?{id:snapshot.id,...snapshot.data()} as Item:null;
},{ttl:CACHE_TTL.cardapio,permitido:podeCacheWeb(estabelecimentoId),forcar}));
}
/** Atualiza somente a disponibilidade deste item, de forma atômica e sem afetar
 * qualquer pasta/biblioteca compartilhada. Uma única escrita por ação/lote.
 * A Rules remota deve permitir o campo disponibilidade antes da homologação. */
export async function consultarFusoCardapio(estabelecimentoId:string):Promise<string|null>{
  const snap=await getDocFromServer(doc(db(),'planosWeb',estabelecimentoId));
  if(!snap.exists()||snap.data().estabelecimentoId!==estabelecimentoId)return null;
  const fuso=snap.data().fusoHorario;
  return typeof fuso==='string'&&FUSOS_CARDAPIO.includes(fuso)?fuso:null;
}
export async function atualizarDisponibilidadeItem(estabelecimentoId:string,itemId:string,alvos:AlvoDisponibilidade[],ativo:boolean,modo:DuracaoDesativacao='manual',fuso=''):Promise<Item> {
 if(cardapioFundacaoAtiva())return alterarCacheWeb(["cardapio-itens"],async()=>{
  const dados=exigirCardapio<{item:Item}>(await comandoCardapio(estabelecimentoId,TIPOS_CARDAPIO.ITEM_DISPONIBILIDADE,{itemId,alvos,ativo,modo,fuso},chaveComando()));
  return dados.item;
 });
 return (alterarCacheWeb(["cardapio-itens"],async()=>{
  const ref=chave(estabelecimentoId,'cardapioItens',itemId);
  return runTransaction(db(),async transacao=>{
    const snap=await transacao.get(ref);
    if(!snap.exists())throw new Error('Este item não está mais disponível. Atualize a página.');
    const item={id:snap.id,...snap.data()} as Item;
    const disponibilidade=alterarDisponibilidadeLocal(item,alvos,ativo,modo,fuso);
    if(historicoPiloto(estabelecimentoId)){const revisaoHistorico=arquivarItem(transacao,ref,snap.data());transacao.update(ref,{disponibilidade,atualizadoEm:serverTimestamp(),revisaoHistorico});}
    else transacao.update(ref,{disponibilidade,atualizadoEm:serverTimestamp()});
    return {...item,disponibilidade};
  });
}));
}

/** Exclui somente o item. Grupos de complementos podem ser compartilhados por outros itens.
 * A autorização de exclusão definitiva é feita pelas Rules (responsável ativo). */
export async function excluirItem(estabelecimentoId:string,itemId:string):Promise<void> {
 if(cardapioFundacaoAtiva())return alterarCacheWeb(["cardapio-itens"],async()=>{
  exigirCardapio(await comandoCardapio(estabelecimentoId,TIPOS_CARDAPIO.ITEM_EXCLUIR,{itemId},chaveComando()));
 });
 return (alterarCacheWeb(["cardapio-itens"],async()=>{
  const ref=chave(estabelecimentoId,'cardapioItens',itemId);
  if(historicoPiloto(estabelecimentoId)){await runTransaction(db(),async tx=>{const s=await tx.get(ref);if(!s.exists())throw Error('Item não encontrado.');arquivarItem(tx,ref,s.data());tx.delete(ref);});}
  else await deleteDoc(chave(estabelecimentoId,'cardapioItens',itemId));
}));
}

export async function salvarItem(estabelecimentoId:string,draft:ItemDraft,uid:string,id?:string,modalidade?:ModalidadeItem):Promise<string> {
 if(cardapioFundacaoAtiva())return alterarCacheWeb(["cardapio-itens","cardapio-grupos"],async()=>{
  const dados=exigirCardapio<{id:string}>(await comandoCardapio(estabelecimentoId,TIPOS_CARDAPIO.ITEM_SALVAR,{draft,itemId:id??null,modalidade},chaveComando()));
  return dados.id;
 });
 return (alterarCacheWeb(["cardapio-itens","cardapio-grupos"],async()=>{
  const errors=validarItem(draft,modalidade);
  if (Object.keys(errors).length) throw new Error('Corrija os campos destacados antes de salvar.');
  const normalizado=draft.nome.trim().replace(/\s+/g,' ');
  const payload={tipo:draft.tipo,nome:normalizado,nomeBusca:normalizarBusca(normalizado),
    categoriaId:draft.categoriaId,descricao:draft.descricao.trim(),precoCentavos:draft.variacoes.length?Math.min(...draft.variacoes.map(v=>precoEmCentavos(v.preco)!)):precoEmCentavos(draft.preco),
    imagemUrl:draft.imagemUrl.trim(),codigoBarras:draft.tipo==='produto'?draft.codigoBarras.trim():'',
    ...(draft.tipo==='produto' && draft.formacaoPreco?{formacaoPreco:draft.formacaoPreco}:{}),
    perguntas:perguntasParaSalvar(draft.perguntas,modalidade),variacoes:variacoesParaSalvar(draft.tipo==='produto'?draft.variacoes:draft.variacoes.map(v=>({...v,formacaoPreco:undefined}))),
    opcoesVariacao:itensVariacaoParaSalvar(draft.opcoesVariacao||[]),
    atualizadoEm:serverTimestamp()};
  const ref=id?chave(estabelecimentoId,'cardapioItens',id):doc(colecao(estabelecimentoId,'cardapioItens'));
  const compartilhadas=draft.perguntas.filter(p=>p.grupoId && p.syncGrupo);
  // Atomicidade: não criar um grupo compartilhado órfão se o item falhar ao salvar.
  if(historicoPiloto(estabelecimentoId)){
   await runTransaction(db(),async tx=>{
    const anterior=id?await tx.get(ref):null;
    if(id){if(!anterior?.exists())throw Error('Item não encontrado.');const revisaoHistorico=arquivarItem(tx,ref,anterior.data());tx.update(ref,{...payload,revisaoHistorico,...(draft.tipo==='produto'&&draft.formacaoPreco?{}:{formacaoPreco:deleteField()})});}
    else tx.set(ref,{...payload,revisaoHistorico:0,criadoEm:serverTimestamp(),criadoPor:uid});
    for(const p of compartilhadas){const grupo=chave(estabelecimentoId,'cardapioGrupos',p.grupoId!);const [salva]=perguntasParaSalvar([basePergunta(p)]);const conteudo={tituloBusca:normalizarBusca(p.titulo),pergunta:salva,atualizadoEm:serverTimestamp()};if(p.syncGrupo==='novo')tx.set(grupo,{...conteudo,criadoEm:serverTimestamp(),criadoPor:uid});else tx.update(grupo,conteudo);}
   });
   return ref.id;
  }
  const batch=writeBatch(db());
  if(id)batch.update(ref,{...payload,...(draft.tipo==='produto'&&draft.formacaoPreco?{}:{formacaoPreco:deleteField()})});else batch.set(ref,{...payload,criadoEm:serverTimestamp(),criadoPor:uid});
  for(const p of compartilhadas) {
    const grupo=chave(estabelecimentoId,'cardapioGrupos',p.grupoId!);
    const [salva]=perguntasParaSalvar([basePergunta(p)]);
    const conteudo={tituloBusca:normalizarBusca(p.titulo),pergunta:salva,atualizadoEm:serverTimestamp()};
    if(p.syncGrupo==='novo')batch.set(grupo,{...conteudo,criadoEm:serverTimestamp(),criadoPor:uid});
    else batch.update(grupo,conteudo);
  }
  await batch.commit();
  return ref.id;
}));
}

/** Diagnóstico manual, somente leitura, sem credenciais no resultado.
 * Não faz polling, não altera Rules e não concede qualquer permissão.
 * No localhost: import('/src/modules/cardapio/cardapio.service.ts').then(m => m.diagnosticarAcessoCardapio().then(console.table))
 */
export async function diagnosticarAcessoCardapio():Promise<Record<string,string>> {
  const resultado:Record<string,string>={};
  const usuario=getAuth(getWebFirebaseApp()).currentUser;
  resultado.autenticacao=usuario?'Sessão autenticada':'Sem sessão Firebase Auth';
  if(!usuario)return resultado;
  let vinculo;
  try {
    vinculo=await consultarVinculoWeb(usuario.uid,usuario.email||'');
    resultado.vinculo=vinculo?'Vínculo Web ativo':'Ausente, inativo ou sem leitura permitida';
  }catch(err){resultado.vinculo=codigoDiagnostico(err);return resultado;}
  if(!vinculo)return resultado;
  const estabelecimento=vinculo.estabelecimentoId;
  try {
    const plano=await consultarPlanoDoEstabelecimento(estabelecimento);
    resultado.plano=plano?'Projeção do plano acessível':'Projeção ausente ou divergente';
  }catch(err){resultado.plano=codigoDiagnostico(err);return resultado;}
  const consultas:[string,()=>Promise<unknown>][]=[
    ['leitura_categoria',()=>getDocs(query(colecao(estabelecimento,'cardapioCategorias'),limit(1)))],
    ['leitura_itens',()=>getDocs(query(colecao(estabelecimento,'cardapioItens'),limit(1)))],
  ];
  for(const [nome,executar] of consultas){
    try {await executar();resultado[nome]='PERMITIDA';}
    catch(err){resultado[nome]=codigoDiagnostico(err);}
  }
  resultado.orientacao=Object.values(resultado).includes('PERMISSION_DENIED')
    ? 'Comparar Rules REMOTAS com a versão local; conferir situação ativa, acesso e plano no Core. NÃO abrir permissões gerais.'
    : 'Consultas básicas passaram. Se salvar falhar, homologar também escrita no Emulator e regras do documento.';
  return resultado;
}
function codigoDiagnostico(err:unknown):string {
  const code=typeof err==='object' && err!==null && 'code' in err ? String(err.code):'';
  if(code==='permission-denied')return 'PERMISSION_DENIED';
  if(code==='failed-precondition')return 'INDICE_NECESSARIO';
  if(code==='unavailable')return 'REDE_INDISPONIVEL';
  return 'ERRO_NAO_CLASSIFICADO';
}
