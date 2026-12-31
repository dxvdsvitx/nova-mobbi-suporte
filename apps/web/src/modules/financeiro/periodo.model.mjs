import {diaNoFuso} from '../cardapio/cardapio.model.mjs';
const diaMs=86400000;
export function dataValida(d){return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;}
export function somarDias(d,n){if(!dataValida(d)||!Number.isInteger(n))throw Error('Data inválida.');return new Date(Date.parse(d+'T00:00:00Z')+n*diaMs).toISOString().slice(0,10);}
export function janelaFinanceira(fuso,agora=new Date()){const hoje=diaNoFuso(agora,fuso);return {hoje,minimo:somarDias(hoje,-29),fuso};}
export function abaPendente(aba){return aba==='pendentes'||aba==='estornos';}
// A data do pedido organiza obrigações em aberto; liquidados usam o instante de liquidação.
export function campoDataFinanceiro(aba){if(aba==='recebidos')return 'financeiroRecebidoEm';if(aba==='estornados')return 'financeiroEstornadoEm';if(abaPendente(aba))return 'criadoEm';throw Error('Aba inválida.');}
export function periodoValido(p){return p===null||p===undefined||Boolean(p&&typeof p==='object'&&!Array.isArray(p)&&((Object.keys(p).length===1&&(p.antigas===true||p.todas===true))||(Object.keys(p).length===2&&p.todas===true&&dataValida(p.fim))||(Object.keys(p).length===2&&dataValida(p.inicio)&&dataValida(p.fim)&&p.inicio<=p.fim)));}
// Brasil: a meia-noite local é obtida pelo offset IANA no instante candidato,
// sem usar o fuso do computador. Iteração também corrige mudança de offset.
export function inicioDiaUtc(d,fuso){if(!dataValida(d))throw Error('Data inválida.');const base=Date.parse(d+'T00:00:00Z');const fmt=new Intl.DateTimeFormat('en-US',{timeZone:fuso,timeZoneName:'longOffset',hour:'2-digit'});let t=base;for(let i=0;i<3;i++){const z=fmt.formatToParts(new Date(t)).find(p=>p.type==='timeZoneName')?.value;const m=/^GMT([+-])(\d{2}):(\d{2})$/.exec(z??'');if(!m&&z!=='GMT')throw Error('Fuso inválido.');const offset=m?(Number(m[2])*60+Number(m[3]))*(m[1]==='-'?-1:1):0;const novo=base-offset*60000;if(novo===t)break;t=novo;}return new Date(t).toISOString();}
export function resolverPeriodo(aba,p,fuso,agora=new Date()){
 const janela=janelaFinanceira(fuso,agora),campo=campoDataFinanceiro(aba);
 if(!periodoValido(p))throw Error('Período inválido.');
 if(p?.antigas){if(!abaPendente(aba))throw Error('Somente pendências podem ser consultadas antes dos últimos 30 dias.');return {janela,campo,de:null,ate:inicioDiaUtc(janela.minimo,fuso),periodo:{antigas:true}};}
 if(p?.todas){if(!abaPendente(aba))throw Error('Somente obrigações em aberto podem ser consultadas sem limite inicial.');const fim=p.fim??janela.hoje;if(fim>janela.hoje||fim<janela.minimo)throw Error('Período inválido.');return {janela,campo,de:null,ate:inicioDiaUtc(somarDias(fim,1),fuso),periodo:{todas:true,fim}};}
 const inicio=p?.inicio??janela.minimo,fim=p?.fim??janela.hoje;
 if(inicio<janela.minimo||fim>janela.hoje||inicio>fim)throw Error('Selecione datas dentro dos últimos 30 dias.');
 return {janela,campo,de:inicioDiaUtc(inicio,fuso),ate:inicioDiaUtc(somarDias(fim,1),fuso),periodo:{inicio,fim}};
}
export const PAGINA_FINANCEIRO=10;
export function cursorFinanceiroValido(c){return c===null||typeof c==='string'&&/^(?:[A-Za-z0-9_-]{1,128}\|[A-Za-z0-9_-]{1,128}\|)?\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z\|p_[a-f0-9]{48}$/.test(c)&&Number.isFinite(Date.parse(c.split('|').at(-2)));}
// Atalhos relativos à janela do estabelecimento retornada pelo backend.
export function intervaloFinanceiroAtalho(janela,atalho){const dias={hoje:1,semana:7,quinze:15,trinta:30}[atalho];if(!dias)throw Error('Atalho inválido.');return {inicio:somarDias(janela.hoje,1-dias),fim:janela.hoje};}
export function intervaloFinanceiroValido(janela,p){return Boolean(janela&&p&&dataValida(p.inicio)&&dataValida(p.fim)&&p.inicio>=janela.minimo&&p.fim<=janela.hoje&&p.inicio<=p.fim);}
