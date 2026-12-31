import {planoAtencao,resumirAtencao} from './vg-atencao.model.mjs';
import {alertasVisao,calcularVisaoAgregada,fluxosVisao,intervalosVisao} from '../../../../../infra/cloudflare/pedidos/src/visao-geral.mjs';
import {planejarVencimentos,resumirVencimentos} from './vg-alertas.model.mjs';
import {dataValida} from './periodo.model.mjs';
export const VG_COLECAO='financeiroContingenciaVg';
export const VG_CAMPOS=['vendas','outrasReceitas','compras','operacionais','outrasDespesas'];
const periodos=['mes','semana','anterior'];
const erro=()=>Error('Dados financeiros temporariamente indisponíveis. Atualize a consulta.');
const exigir=x=>{if(!x)throw erro();};
const soma=(a,b)=>{const n=a+b;exigir(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&Number.isSafeInteger(n)&&n>=0);return n;};
const vazio=()=>Object.fromEntries(VG_CAMPOS.map(k=>[k,0]));
const chave=(n,c)=>VG_CAMPOS[(n>0?0:2)+c];
export function intervaloVg(hoje){const i=periodos.map(p=>intervalosVisao(hoje,p));return {inicio:i.map(x=>x.compararInicio).sort()[0],fim:hoje};}
export function deltaVg(z,e,{original}={}){
 const m=e.movimento,d=z.intent;
 if(!m||['transferencia','ajuste'].includes(m.tipo))return null;
 if(d.modulo==='cem'&&d.acao==='estornar'){exigir(original?.id===m.estornoDe);if(['transferencia','ajuste'].includes(original.tipo))return null;}
 exigir(m.entradas.length===1&&dataValida(m.data));
 const n=m.entradas[0].centavos;exigir(Number.isSafeInteger(n));if(!n)return null;
 const venda=d.modulo==='pedido'||d.modulo==='car'&&!d.entrada.receitaId;
 let c=n>0?(venda?0:1):2;
 if(n<0&&d.modulo==='cap'){const r=z.shadow.obrigacao.registro;c=r.tipo==='compra'?0:/^(despesas )?operacionais$/i.test(r.nomeCategoria??'')?1:2;}
 return {data:m.data,...vazio(),[chave(n,c)]:Math.abs(n)};
}
export function planejarVgDireta(tenant,versao,fontes,marca,{vencimentos=false,atencao=false}={}){
 exigir(Number.isSafeInteger(versao)&&versao>0&&marca&&Number.isSafeInteger(marca.ordem)&&marca.ordem>=0);
 const {hoje}=fontes,i=intervaloVg(hoje),dias=new Map();
 for(const f of fluxosVisao(fontes)){
  if(f.data<i.inicio||f.data>i.fim)continue;
  const d=dias.get(f.data)??vazio(),k=chave(f.n,f.categoria);d[k]=soma(d[k],Math.abs(f.n));dias.set(f.data,d);
 }
 const base='estabelecimentos/'+tenant+'/'+VG_COLECAO+'/'+versao;
 const mapas=vencimentos||atencao?Object.entries(planejarVencimentos(fontes,marca.ordem)).map(([k,dados])=>({path:base+'/vencimentos/'+k,dados})):[];
 return {config:{visaoVersao:versao,visaoDesde:i.inicio,...(vencimentos||atencao?{vgVencimentos:true}:{}),...(atencao?{vgAtencao:true}:{})},writes:[...mapas,...(atencao?planoAtencao(tenant,versao,fontes):[]),...Array.from(dias,([data,d])=>({path:base+'/dias/'+data,dados:{esquema:1,data,ordem:marca.ordem,intencaoId:'',...d}})),{path:base+'/resumos/alertas',dados:{esquema:1,hoje,marca,alertas:alertasVisao(fontes)}}]};
}
export function painelVgDireto({hoje,contas,dias,alertas=null,ordem,vencimentos=null,atencao=null}){
 const i=intervaloVg(hoje),vistos=new Set(),fluxos=[];
 for(const d of dias){
  exigir(d?.esquema===1&&dataValida(d.data)&&d.data>=i.inicio&&d.data<=i.fim&&!vistos.has(d.data)&&Number.isSafeInteger(d.ordem)&&d.ordem>=0&&d.ordem<=ordem);
  vistos.add(d.data);
  for(const [k,c] of VG_CAMPOS.map((k,n)=>[k,n])){const v=d[k];exigir(Number.isSafeInteger(v)&&v>=0);if(v)fluxos.push({data:d.data,n:c<2?v:-v,categoria:c<2?c:c-2});}
 }
 exigir(new Set(contas.map(c=>c.id)).size===contas.length&&contas.every(c=>typeof c.nome==='string'&&Number.isSafeInteger(c.valor)));
 if(alertas!==null){const ch=['receber','receberQtd','receberVencidos','vencidos','vencidosQtd','semana','semanaQtd','movimentos','repasses'];exigir(ch.every(k=>Number.isSafeInteger(alertas[k])&&alertas[k]>=0));}
 const parciais=vencimentos?resumirVencimentos(hoje,vencimentos.cap,vencimentos.car):null;
 if(atencao){exigir(parciais);alertas=resumirAtencao(parciais,atencao.pedidos,atencao.movimentos,atencao.repasses);}
 return Object.fromEntries(periodos.map(periodo=>[periodo,{...calcularVisaoAgregada({hoje,periodo,contas,fluxos,alertas}),...(alertas===null&&parciais?{alertasVencimentos:parciais}:{})}]));
}
