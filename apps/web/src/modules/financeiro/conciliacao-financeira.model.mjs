/** Etapa 1: domínio puramente local. Nenhum saldo, baixa ou documento externo é alterado. */
export const PERMISSOES_CONCILIACAO_PREVISTAS=Object.freeze([
 ['financeiro.conciliacao.consultar','Consultar conciliação financeira'],
 ['financeiro.conciliacao.conferir','Conciliar movimentações e repasses'],
 ['financeiro.conciliacao.revisar','Revisar divergências']
]);
export const ESTADOS=Object.freeze({pendentes:'A conciliar',recebidos:'Conciliado',estornos:'Divergência'});
const normalizar=s=>String(s??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
export function centavosConciliacao(s){if(typeof s!=='string'||!/^\d{1,9},\d{2}$/.test(s))return null;const n=Number(s.replace(',',''));return Number.isSafeInteger(n)?n:null;}
export function decimalConciliacao(n){return `${Math.floor(n/100)},${String(n%100).padStart(2,'0')}`;}
export function criarConciliacaoDemo(){
 const registro=(id,tipo,titulo,data,conta,descricao,previsto,direcao,bruto=null,taxaBp=null)=>({id,tipo,titulo,data,conta,descricao,previsto,direcao,bruto,taxaBp,conferido:null,estado:'pendentes',revisao:0});
 let base={registros:[
 registro('m1','movimentacoes','Recebimento de vendas','2026-12-14','Banco A','Entrada · Contas a receber',35000,'entrada'),
 registro('m2','movimentacoes','Pagamento de fornecedor','2026-12-14','Banco A','Saída · Contas a pagar',48000,'saida'),
 registro('m3','movimentacoes','Pagamento de energia','2026-12-13','Banco B','Saída · Contas a pagar',62000,'saida'),
 registro('m4','movimentacoes','Venda em dinheiro','2026-12-13','Caixa físico','Entrada · Pedido #108',18500,'entrada'),
 registro('m5','movimentacoes','Receita de encomenda','2026-12-12','Banco B','Entrada · Receita manual',85000,'entrada'),
 registro('r1','repasses','Crédito presencial','2026-12-15','Banco A','Repasse de cartão',96800,'entrada',100000,320),
 registro('r2','repasses','Débito presencial','2026-12-14','Banco A','Repasse de cartão',49250,'entrada',50000,150),
 registro('r3','repasses','Crédito presencial','2026-12-12','Banco A','Repasse de cartão',72600,'entrada',75000,320),
 registro('r4','repasses','Crédito presencial','2026-12-18','Banco B','Repasse de cartão',29040,'entrada',30000,320)
 ],historico:[]};
 for(const [id,valor,motivo,autor,data] of [['m2',48000,'Conferido no extrato.','Mariana','2026-12-14'],['m3',62500,'Verificar cobrança adicional.','Mariana','2026-12-14'],['m5',85000,'Crédito identificado.','Carlos','2026-12-14'],['r1',96000,'Diferença de taxa a verificar.','Mariana','2026-12-15'],['r3',72600,'Repasse conferido.','Carlos','2026-12-14']])base=conferirConciliacao(base,{id,revisao:0,valor,motivo,autor,data});
 return base;
}
export function conferirConciliacao(base,{id,revisao,valor,motivo='',autor='Gestor',data}){
 const r=base.registros.find(x=>x.id===id);
 if(!r||r.revisao!==revisao||r.estado==='recebidos')throw Error('Registro alterado ou já conciliado. Atualize a consulta.');
 if(!Number.isSafeInteger(valor)||valor<0||valor>99999999999)throw Error('Informe um valor válido.');
 if(typeof motivo!=='string'||motivo.trim().length>500)throw Error('A observação deve ter até 500 caracteres.');
 if(typeof data!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(data)||!Number.isFinite(Date.parse(data))||new Date(data).toISOString().slice(0,10)!==data)throw Error('Data de conferência inválida.');
 if(valor!==r.previsto&&!motivo.trim())throw Error('Informe uma observação para a divergência.');
 const novo={...r,conferido:valor,estado:valor===r.previsto?'recebidos':'estornos',revisao:r.revisao+1};
 const evento={...novo,eventoId:`${id}:${novo.revisao}`,autor,motivo:motivo.trim(),dataConferencia:data};
 return {registros:base.registros.map(x=>x.id===id?novo:x),historico:[evento,...base.historico]};
}
export function consultarConciliacao(base,{aba,conta='',inicio='',fim='',busca='',estado=''}){
 const termo=normalizar(busca);return (aba==='historico'?base.historico:base.registros.filter(r=>r.tipo===aba)).filter(r=>{
 const dia=r.dataConferencia??r.data;return (!conta||r.conta===conta)&&(!inicio||dia>=inicio)&&(!fim||dia<=fim)&&(!estado||r.estado===estado)&&(!termo||normalizar(`${r.titulo} ${r.descricao} ${r.conta} ${r.autor??''}`).includes(termo));
 }).sort((a,b)=>(b.dataConferencia??b.data).localeCompare(a.dataConferencia??a.data));
}
export function resumirConciliacao(registros){return Object.fromEntries(Object.keys(ESTADOS).map(estado=>{const rs=registros.filter(r=>r.estado===estado);return [estado,{quantidade:rs.length,totalCentavos:rs.reduce((s,r)=>s+(estado==='estornos'?Math.abs(r.previsto-r.conferido):r.previsto),0)}];}));}
