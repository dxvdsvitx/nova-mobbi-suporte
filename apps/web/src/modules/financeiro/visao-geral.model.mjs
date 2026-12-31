// Etapa 1: massa exclusivamente visual, em centavos. Nenhuma persistência.
export const PERMISSAO_VISAO_GERAL_PREVISTA=['financeiro.visao-geral.consultar','Consultar visão geral do Financeiro'];
export const PERIODOS_VISAO=[{value:'mes',label:'Este mês'},{value:'semana',label:'Últimos 7 dias'},{value:'anterior',label:'Mês passado'}];
export function ambienteVisaoGeralLocal({dev,mode,projeto,origem,sessao,flag}){return dev===true&&mode==='mobbi-cap-local'&&projeto==='demo-mobbi-contas-pagar'&&origem==='http://127.0.0.1:5173'&&Boolean(sessao)&&flag==='1';}
export function acessoVisaoGeralLocal(ambiente,tenant,responsavel){return ambiente===true&&tenant==='tenant-cap-ficticio'&&responsavel===true;}
const soma=a=>a.reduce((s,x)=>s+x,0);
const periodos={mes:{datas:'01 a 15 de dezembro de 2026',comparacao:'01 a 15 de novembro',grupos:['01–05','06–10','11–15'],entradas:[5200,6100,7150],saidas:[3200,3950,4130],receitas:[15450,3000],despesas:[6800,2980,1500],resultadoAnterior:5600},anterior:{datas:'01 a 30 de novembro de 2026',comparacao:'Outubro de 2026',grupos:['01–07','08–14','15–21','22–30'],entradas:[8200,9000,8100,9700],saidas:[5300,5900,5200,6100],receitas:[29400,5600],despesas:[13600,6000,2900],resultadoAnterior:11200},semana:{datas:'09 a 15 de dezembro de 2026',comparacao:'02 a 08 de dezembro',grupos:['09–10','11–12','13–15'],entradas:[2600,2800,4350],saidas:[1450,1650,2480],receitas:[8200,1550],despesas:[3200,1680,700],resultadoAnterior:3500}};
export function resumoVisaoGeral(periodo='mes',preenchido=true){
 const p=Object.hasOwn(periodos,periodo)?periodos[periodo]:periodos.mes;
 const c=n=>preenchido?n*100:0;
 const entradas=p.entradas.map(c),saidas=p.saidas.map(c),receitas=p.receitas.map(c),despesas=p.despesas.map(c),totalEntradas=soma(entradas),totalSaidas=soma(saidas),resultado=totalEntradas-totalSaidas,anterior=c(p.resultadoAnterior);
 const contas=[{nome:'Caixa físico',valor:c(850)},{nome:'Banco A',valor:c(8400)},{nome:'Banco B',valor:c(3600)}];
 return {datas:p.datas,comparacao:p.comparacao,grupos:p.grupos.slice(),entradas,saidas,totalEntradas,totalSaidas,resultado,variacao:anterior>0?(resultado-anterior)/anterior*100:null,receitas:[{nome:'Vendas',valor:receitas[0]},{nome:'Outras receitas',valor:receitas[1]}],despesas:[{nome:'Compras',valor:despesas[0]},{nome:'Operacionais',valor:despesas[1]},{nome:'Outras',valor:despesas[2]}],contas,saldo:soma(contas.map(x=>x.valor)),alertas:{receber:c(4200),receberQtd:preenchido?8:0,receberVencidos:preenchido?2:0,vencidos:c(650),vencidosQtd:preenchido?3:0,semana:c(1800),semanaQtd:preenchido?5:0,movimentos:preenchido?6:0,repasses:preenchido?2:0}};
}
// Parâmetros de atalho conhecidos, sem interpretar URLs arbitrárias nem conceder acesso.
export function atalhoVisaoGeral(busca,permitido){if(!permitido)return '';const xs=new URLSearchParams(busca).getAll('visao');return xs.length===1&&['pendentes','recebidos','nova-receita','pagos','vencido','semana','conciliar'].includes(xs[0])?xs[0]:'';}

// Composição percentual só é definida para saldo positivo sem contas negativas.
export function composicaoSaldoVisao(contas){
 const total=soma(contas.map(c=>c.valor));
 if(total<=0||contas.some(c=>!Number.isFinite(c.valor)||c.valor<0))return null;
 return contas.map(c=>({...c,percentual:c.valor/total*100}));
}
