/** Diagnóstico pontual de leitura, apenas no piloto DEV. Remover na consolidação. */
import { getAuth } from 'firebase/auth';
import { collection, doc, getDocFromServer, getDocsFromServer, limit, orderBy, query } from 'firebase/firestore';
import { getWebFirebaseApp } from '../../services/firebase-auth';
import { getWebFirestore } from '../../services/firebase-firestore';
import { construirConsultaFila } from '../pedidos/pedidosFila.query.mjs';
import { REFERENCIAS_3B } from '../pedidos/pedidosProjecao.model.mjs';
import { COLECAO_AVISOS, COLECAO_LEITURAS, LIMITE_HISTORICO, normalizarAvisoPersistido } from './persistencia.model.mjs';

const erro = (e: unknown) => typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : 'dados-invalidos-ou-falha-local';
export async function diagnosticarNotificacoes03ED() {
  if (!import.meta.env.DEV) throw Error('Somente DEV.');
  const env = import.meta.env;
  const tenant = env.VITE_MOBBI_CAIXA_PILOTO_TENANT;
  const uid = env.VITE_MOBBI_CAIXA_PILOTO_UID;
  const app = getWebFirebaseApp();
  const auth = getAuth(app);
  const sessao = () => {
    if (app.options.projectId !== 'gestao-mobbi-v2' || tenant !== '0MDFf7OZb2iDZSBPABP5' || !uid || auth.currentUser?.uid !== uid || env.VITE_MOBBI_PEDIDOS_CRIACAO_ATIVA !== '0' || env.VITE_MOBBI_NUMERACAO_CAIXA_ATIVA !== '0') throw Error('Entre como responsável do piloto com criação e numeração pausadas.');
  };
  sessao();
  const flags = {
    fila: env.VITE_MOBBI_PEDIDOS_FILA_ATIVA === '1',
    notificacoes: env.VITE_MOBBI_NOTIFICACOES_3E_ATIVAS === '1',
    duraveis: env.VITE_MOBBI_NOTIFICACOES_DURAVEIS_ATIVAS === '1',
    caixaPiloto: env.VITE_MOBBI_CAIXA_PILOTO_ATIVO === '1',
    projetoCorreto: true, responsavelPiloto: true,
    workerEsperado: env.VITE_MOBBI_PEDIDOS_WORKER_URL?.trim().replace(/\/$/, '') === 'https://mobbi-pedidos.gestao-mobbi.workers.dev',
  };
  console.table(flags);
  const db = getWebFirestore();
  const base = collection(db, 'estabelecimentos', tenant, COLECAO_AVISOS);
  const encontrados = new Map<string, string>();
  const checagens: {consulta:string;resultado:string;quantidade?:number}[] = [];
  function validar(id:string, dados:Record<string, any>) {
    try { normalizarAvisoPersistido(id, {...dados, data:dados.criadoEm?.toMillis()}); return 'válido'; }
    catch { return 'inválido (formato ou timestamp)'; }
  }
  try {
    const snap = await getDocsFromServer(query(base, orderBy('criadoEm','desc'), limit(LIMITE_HISTORICO)));
    sessao();
    for (const d of snap.docs) encontrados.set(d.id, validar(d.id,d.data()));
    checagens.push({consulta:'Histórico de avisos (mesma consulta do sininho)',resultado:'OK',quantidade:snap.size});
    checagens.push({consulta:'Avisos com formato inválido',resultado:'OK',quantidade:[...encontrados.values()].filter(v=>v!=='válido').length});
  } catch (e) { sessao(); checagens.push({consulta:'Histórico de avisos',resultado:erro(e)}); }
  try {
    const s = await getDocFromServer(doc(db,'estabelecimentos',tenant,COLECAO_LEITURAS,uid));
    sessao();
    const ids = s.data()?.lidos ?? [];
    const valido = Array.isArray(ids) && ids.length<=200 && ids.every(v=>typeof v==='string');
    checagens.push({consulta:'Leituras individuais',resultado:valido?(s.exists()?'OK':'OK — ainda não criado'):'Formato inválido',quantidade:Array.isArray(ids)?ids.length:undefined});
  } catch(e) { sessao(); checagens.push({consulta:'Leituras individuais',resultado:erro(e)}); }
  const pedidos: {referencia:string;situacao:string;versao:number;atualizadoEm:string;aviso:string}[] = [];
  for(const situacao of ['finalizado','cancelado'] as const) {
    try {
      const snap = await getDocsFromServer(construirConsultaFila(db,tenant,situacao));
      sessao();
      checagens.push({consulta:`Pedidos ${situacao}`,resultado:'OK',quantidade:snap.size});
      for (const d of snap.docs) {
        const referencia=d.id.slice(-8).toUpperCase();
        if(!Object.hasOwn(REFERENCIAS_3B,referencia))continue;
        const v=d.data();
        const chave=`${d.id}-${v.versao}`;
        let aviso=encontrados.get(chave);
        if (!aviso) {
          try {
            const a=await getDocFromServer(doc(base,chave));sessao();
            aviso=a.exists()?`${validar(a.id,a.data()!)} (fora da consulta)`: 'AUSENTE';
          } catch(e) { sessao(); aviso=erro(e); }
        }
        pedidos.push({referencia,situacao,versao:v.versao,atualizadoEm:typeof v.atualizadoEm?.toDate==='function'?v.atualizadoEm.toDate().toISOString():'indisponível',aviso});
      }
    } catch(e) { sessao(); checagens.push({consulta:`Pedidos ${situacao}`,resultado:erro(e)}); }
  }
  console.table(checagens);
  console.table(pedidos);
  console.info('Diagnóstico 03ED encerrado. Somente leituras pontuais; nenhum pedido ou aviso alterado.');
  return {flags,checagens,pedidos};
}
