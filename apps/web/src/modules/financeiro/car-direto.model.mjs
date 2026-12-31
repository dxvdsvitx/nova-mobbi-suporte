/** Estado efetivo por receita, sem leitura das contas brutas ou do razão. */
import {validarCarManual,validarRegistroCar} from '../../../../../infra/cloudflare/pedidos/src/car-manual.mjs';
import {montarCarDireto} from '../../../../../infra/cloudflare/pedidos/src/car-direto-contrato.mjs';
import {canonFinanceiro} from '../../../../../infra/cloudflare/pedidos/src/recebimento-direto-contrato.mjs';
import {dataValida} from './periodo.model.mjs';
const erro=()=>Error('Não foi possível confirmar a receita. Consulte novamente.');
const exigir=x=>{if(!x)throw erro();};
export function receitaEfetiva(t,rid,base,sombra){
 if(base)validarRegistroCar(base,t,rid);
 if(sombra){
  exigir(sombra.esquema===1&&sombra.estabelecimentoId===t&&sombra.receitaId===rid&&Number.isSafeInteger(sombra.ordem)&&sombra.ordem>0);
  validarRegistroCar(sombra.registro,t,rid);
  if(!base||sombra.registro.revisao>base.revisao)return sombra.registro;
 }
 return base??null;
}
export function prepararCarDireto({tenant,uid,email,modo,head,entrada,fonte,shadow,apoio,hoje,criadoEm}){
 exigir(modo?.ativa===true&&dataValida(hoje));
 const p=structuredClone({...entrada,estabelecimentoId:tenant});
 if(p.acao==='criar')p.dados.descricao=p.dados.descricao.trim();
 if(typeof p.motivo==='string')p.motivo=p.motivo.trim();
 validarCarManual(p);
 const a=receitaEfetiva(tenant,p.receitaId,fonte,shadow);
 const cat=(k,i)=>{const d=apoio[k],r=d?.porId?.[i];exigir(d?.estabelecimentoId===tenant&&r?.id===i&&r.ativo===true);return r;};
 let z;
 if(p.acao==='criar'){
  exigir(!a&&p.dados.data<=hoje);
  const categoria=cat('car-lancar_categorias',p.dados.categoriaId);
  exigir(categoria.natureza==='Receita'&&(!categoria.paiId||cat('car-lancar_categorias',categoria.paiId)));
  const cliente=p.dados.clienteId?cat('car-lancar_pessoas',p.dados.clienteId):null;
  z={esquema:1,estabelecimentoId:tenant,id:p.receitaId,revisao:1,...p.dados,categoria:categoria.nome,cliente:cliente?.nome??'',estado:'pendentes',baixa:null,solicitacaoEstorno:null,estorno:null};
 }else{
  exigir(a&&a.revisao===p.revisao);z={...a,revisao:a.revisao+1};
 }
 const mid='cem_car_'+p.operacaoId;
 if(p.acao==='receber'||p.acao==='criar'&&p.baixa!==null){
  exigir(z.estado==='pendentes');
  const f=cat('car-receber_formas-de-pagamento',p.baixa.formaId),c=cat('car-receber_contas',f.contaId);
  exigir(f.prazoDias===0&&f.taxaBps===0&&f.tarifaCentavos===0&&f.parcelasMin===1&&f.parcelasMax===1&&p.baixa.data>=z.data&&p.baixa.data>=c.dataReferencia&&p.baixa.data<=hoje);
  z={...z,estado:'recebidos',baixa:{formaId:f.id,formaNome:f.nome,metodo:f.metodo,contaId:c.id,contaNome:c.nome,data:p.baixa.data,valorCentavos:z.totalCentavos,movimentoId:mid}};
 }else if(p.acao==='solicitar-estorno'){
  exigir(z.estado==='recebidos');z={...z,estado:'estornos',solicitacaoEstorno:{data:hoje,motivo:p.motivo,atorUid:uid}};
 }else if(p.acao==='cancelar-solicitacao-estorno'){
  exigir(z.estado==='estornos');z={...z,estado:'recebidos',solicitacaoEstorno:null,ultimoCancelamentoEstorno:{data:hoje,motivo:p.motivo,atorUid:uid}};
 }else if(p.acao==='estornar'){
  exigir(z.estado==='estornos'&&hoje>=z.baixa.data);z={...z,estado:'estornados',estorno:{data:hoje,motivo:p.motivo,movimentoId:mid,atorUid:uid}};
 }
 validarRegistroCar(z,tenant,p.receitaId);
 const ordem=(head?.ordem??0)+1,anteriorId=head?.ultimoId??'';
 exigir(!head||head.esquema===2&&Number.isSafeInteger(head.ordem)&&head.ordem>0);
 const intent=montarCarDireto(p,{uid,email,versao:modo.versao,ordem,anteriorId,criadoEm}),id='car_'+p.operacaoId;
 return {id,intent,head:{esquema:2,ordem,ultimoId:id},shadow:{esquema:1,estabelecimentoId:tenant,receitaId:p.receitaId,ordem,ultimaIntencaoId:id,registro:z},resultado:{id:z.id,revisao:z.revisao,estado:z.estado,repetida:false}};
}
export function repetirCarDireto(d,entrada,uid,email,t){
 const p=structuredClone({...entrada,estabelecimentoId:t});
 if(p.acao==='criar')p.dados.descricao=p.dados.descricao.trim();
 if(typeof p.motivo==='string')p.motivo=p.motivo.trim();
 exigir(d?.esquema===3&&d.modulo==='car'&&d.atorUid===uid&&d.atorEmail===email&&d.estabelecimentoId===t&&canonFinanceiro(d.entrada)===canonFinanceiro(p));
 return {id:p.receitaId,revisao:p.acao==='criar'?1:p.revisao+1,estado:p.acao==='criar'?(p.baixa?'recebidos':'pendentes'):p.acao==='solicitar-estorno'?'estornos':p.acao==='estornar'?'estornados':'recebidos',repetida:true};
}
