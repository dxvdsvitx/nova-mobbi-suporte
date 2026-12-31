import {abaPendente,PAGINA_FINANCEIRO} from './periodo.model.mjs';
export const SITUACOES_CAR=['pendentes','recebidos','estornos','estornados'];
export function alternarFiltro(atual,escolhido,neutro=''){return atual===escolhido?neutro:escolhido;}
// União paginada das quatro consultas existentes. Cursor exclusivamente em memória Web;
// cada fluxo mantém seu próprio período e cursor opaco, jamais enviado ao fluxo errado.
export async function listarTodasSituacoesCar(listar,periodo,cursor=null){
 const fluxos=cursor===null?SITUACOES_CAR.map(aba=>({aba,cursor:null,periodo:periodo??(abaPendente(aba)?{todas:true}:null),itens:[],fim:false,janela:null})):JSON.parse(cursor);
 const preencher=async f=>{
  if(f.fim||f.itens.length)return;
  const r=await listar(f.aba,f.cursor,f.periodo);
  if(r.cursor!==null&&(r.cursor===f.cursor||!r.itens.length))throw Error('Paginação financeira inválida. Atualize.');
  f.itens=r.itens.map(p=>({...p,estado:f.aba}));f.cursor=r.cursor;f.fim=r.cursor===null;f.periodo=r.periodo;f.janela=r.janela;
 };
 const itens=[];
 while(itens.length<PAGINA_FINANCEIRO){
  await Promise.all(fluxos.map(preencher));
  const disponiveis=fluxos.filter(f=>f.itens.length);
  if(!disponiveis.length)break;
  // Projeções integradas são ordenadas por data; no legado, preservar a ordem
  // do cursor de cada situação (pendentes podem vir por sessão de caixa).
  disponiveis.sort((a,b)=>(b.itens[0].financeiroDataMs??0)-(a.itens[0].financeiroDataMs??0));
  itens.push(disponiveis[0].itens.shift());
 }
 return {itens,cursor:fluxos.some(f=>f.itens.length||!f.fim)?JSON.stringify(fluxos):null,janela:fluxos[0].janela,periodo};
}
