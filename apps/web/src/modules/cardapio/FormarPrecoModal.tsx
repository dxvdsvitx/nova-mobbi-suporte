import { useEffect, useMemo, useState } from 'react';
import { Button, Modal, SelectField, TextField, ValidationSummary } from '@mobbi/ui';
import { exibirPreco, mascaraMoeda, precoEmCentavos, precoParaCampo } from './cardapio.model.mjs';
import { FORMACAO_PRECO_VAZIA, bpsParaPercentual, calcularFormacaoPreco, percentualParaBps, type FormacaoPreco } from './precificacao.model.mjs';

type Campo='compra'|'frete'|'outros'|'impostos'|'taxas'|'percentual';
type Campos=Record<Campo,string> & {metodo:'margem'|'acrescimo';simplificacao:'nenhuma'|'inteiro'|'final90'|'final99'};
function camposDe(d:FormacaoPreco):Campos {return {
  compra:precoParaCampo(d.custoCentavos),frete:precoParaCampo(d.freteCentavos),outros:precoParaCampo(d.outrosCentavos),
  impostos:bpsParaPercentual(d.impostosBps),taxas:bpsParaPercentual(d.taxasBps),
  percentual:bpsParaPercentual(d.percentualBps),metodo:d.metodo,simplificacao:d.simplificacao||'nenhuma',
};}
function ler(d:Campos):FormacaoPreco | null {
  const custoCentavos=precoEmCentavos(d.compra),freteCentavos=precoEmCentavos(d.frete),outrosCentavos=precoEmCentavos(d.outros);
  const impostosBps=percentualParaBps(d.impostos),taxasBps=percentualParaBps(d.taxas),percentualBps=percentualParaBps(d.percentual,d.metodo==='acrescimo'?50000:10000);
  if([custoCentavos,freteCentavos,outrosCentavos,impostosBps,taxasBps,percentualBps].some(x=>x===null))return null;
  return {custoCentavos:custoCentavos!,freteCentavos:freteCentavos!,outrosCentavos:outrosCentavos!,
    impostosBps:impostosBps!,taxasBps:taxasBps!,percentualBps:percentualBps!,metodo:d.metodo,
    ...(d.simplificacao!=='nenhuma'?{simplificacao:d.simplificacao}:{})};
}
const CORES=['#8550DF','#B69CED','#E7A15B','#56A28E'];
/** Modal somente para Produto. Aplicar não salva Firestore: devolve o preço ao formulário principal. */
export function FormarPrecoModal({open,inicial,onClose,onApply}:{
  open:boolean;inicial?:FormacaoPreco;onClose:()=>void;onApply:(preco:string,dados:FormacaoPreco)=>void;
}){
  const [campos,setCampos]=useState<Campos>(()=>camposDe(inicial||FORMACAO_PRECO_VAZIA));
  const [erro,setErro]=useState('');
  useEffect(()=>{if(open){setCampos(camposDe(inicial||FORMACAO_PRECO_VAZIA));setErro('');}},[open,inicial]);
  const calculo=useMemo(()=>{try{const d=ler(campos);return d?{dados:d,resultado:calcularFormacaoPreco(d),erro:''}:{dados:null,resultado:null,erro:'Confira os valores e percentuais.'};}
    catch(e){return {dados:null,resultado:null,erro:e instanceof Error?e.message:'Formação inválida.'};}},[campos]);
  function campo(k:Campo,value:string){setCampos(p=>({...p,[k]:['compra','frete','outros'].includes(k)?mascaraMoeda(value):value}));setErro('');}
  function aplicar(){if(!calculo.resultado||!calculo.dados){setErro(calculo.erro);return;}
    onApply(precoParaCampo(calculo.resultado.precoCentavos),calculo.dados);
  }
  const setores=calculo.resultado ? [calculo.resultado.custoTotalCentavos,calculo.resultado.impostoCentavos,calculo.resultado.taxaCentavos,Math.max(0,calculo.resultado.lucroCentavos)] : [0,0,0,0];
  let acumulado=0;const percentual=setores.map(v=>{const p=calculo.resultado?.precoCentavos ? v/calculo.resultado.precoCentavos*100:0;const antes=acumulado;acumulado+=p;return {p,antes};});
  return <Modal open={open} title="Formar preço" className="web-card__price-modal" onRequestClose={onClose}
    footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={aplicar} disabled={!calculo.resultado}>Aplicar preço</Button></>}>
    <div className="web-card__price-form">
      <div className="web-card__price-form-grid">
        <TextField label="Custo de compra unitário (R$)" inputMode="numeric" value={campos.compra} onFocus={e=>e.currentTarget.select()} onChange={e=>campo('compra',e.target.value)}/>
        <TextField label="Frete unitário (R$)" inputMode="numeric" value={campos.frete} onFocus={e=>e.currentTarget.select()} onChange={e=>campo('frete',e.target.value)}/>
        <TextField label="Outros custos unitários (R$)" inputMode="numeric" value={campos.outros} onFocus={e=>e.currentTarget.select()} onChange={e=>campo('outros',e.target.value)}/>
        <TextField label="Impostos sobre a venda (%)" inputMode="decimal" value={campos.impostos} onChange={e=>campo('impostos',e.target.value)}/>
        <TextField label="Taxas de pagamento (%)" inputMode="decimal" value={campos.taxas} onChange={e=>campo('taxas',e.target.value)}/>
        <SelectField label="Método de formação" value={campos.metodo} options={[{value:'margem',label:'Margem sobre a venda'},{value:'acrescimo',label:'Acréscimo sobre o custo'}]}
          onChange={e=>{setCampos(p=>({...p,metodo:e.target.value as Campos['metodo']}));setErro('');}}/>
        <TextField label={campos.metodo==='margem'?'Margem desejada (%)':'Acréscimo desejado (%)'} inputMode="decimal" value={campos.percentual} onChange={e=>campo('percentual',e.target.value)}/>
        <SelectField label="Simplificação de preço" value={campos.simplificacao}
          options={[{value:'nenhuma',label:'Sem ajuste'},{value:'inteiro',label:'Arredondar para ,00'},{value:'final90',label:'Finalizar em ,90'},{value:'final99',label:'Finalizar em ,99'}]}
          onChange={e=>{setCampos(p=>({...p,simplificacao:e.target.value as Campos['simplificacao']}));setErro('');}}/>
      </div>
      {campos.simplificacao!=='nenhuma'&&<p className="web-card__help web-card__simplification-help">A simplificação ajusta o preço sugerido sempre para cima. Impostos, taxas e lucro são recalculados sobre o valor final.</p>}
      {erro&&<ValidationSummary>{erro}</ValidationSummary>}
      <div className="web-card__price-summary">
        <div className="web-card__price-donut" role="img" aria-label="Distribuição estimada do preço: custo, impostos, taxas e lucro">
          <svg viewBox="0 0 160 160" aria-hidden="true">
            <circle cx="80" cy="80" r="54" fill="none" stroke="#EEEAF5" strokeWidth="18"/>
            {percentual.map(({p,antes},i)=><circle key={i} cx="80" cy="80" r="54" fill="none" stroke={CORES[i]} strokeWidth="18"
              strokeDasharray={`${Math.max(0,p)*3.39292} ${339.292}`} strokeDashoffset={-antes*3.39292}
              transform="rotate(-90 80 80)"/>)}
          </svg>
          <div className="web-card__price-donut-center"><small>Sugerido</small><strong>{calculo.resultado?exibirPreco(calculo.resultado.precoCentavos):'—'}</strong></div>
        </div>
        <div className="web-card__price-legend">
          {['Custo unitário total','Impostos','Taxas','Lucro estimado'].map((nome,i)=><div key={nome} className="web-card__price-legend-row">
            <span className="web-card__price-legend-dot" style={{backgroundColor:CORES[i]}}/><span>{nome}</span><strong>{calculo.resultado?exibirPreco(setores[i]):'—'}</strong>
          </div>)}
        </div>
      </div>
      {calculo.erro&&<p className="web-card__help web-card__price-invalid" role="status">{calculo.erro}</p>}
      <p className="web-card__help">Os valores são estimativas por unidade. Confira as alíquotas do estabelecimento. Aplicar preço preenche o cadastro; o item só será gravado ao salvar.</p>
    </div>
  </Modal>;
}
