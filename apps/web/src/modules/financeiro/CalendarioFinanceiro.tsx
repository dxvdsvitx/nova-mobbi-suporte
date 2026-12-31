import {SelectField,TextField,InlineNotice} from '@mobbi/ui';
import {intervaloFinanceiroAtalho,intervaloFinanceiroValido,type JanelaFinanceira,type PeriodoFinanceiro} from './periodo.model.mjs';
const rotulo=(d:string)=>d.split('-').reverse().join('/');
export type IntervaloFinanceiro={inicio:string;fim:string};
export function CalendarioFinanceiro({janela,periodo,pendente,todasSituacoes=false,disabled,onChange,onPersonalizar}:{janela:JanelaFinanceira|null;periodo:PeriodoFinanceiro|null;pendente:boolean;todasSituacoes?:boolean;disabled:boolean;onChange:(p:PeriodoFinanceiro|null)=>void;onPersonalizar:()=>void}){
 const escolhido=periodo&&'inicio' in periodo?periodo:null;
 const atalhos=janela?(['hoje','semana','quinze','trinta'] as const).find(a=>{const p=intervaloFinanceiroAtalho(janela,a);return escolhido?.inicio===p.inicio&&escolhido?.fim===p.fim;}):undefined;
 const valor=escolhido?(atalhos??'intervalo'):(pendente||todasSituacoes?'padrao':'trinta');
 return <SelectField label="Período" disabled={disabled||!janela} value={valor} options={[
 ...(pendente||todasSituacoes?[{value:'padrao',label:todasSituacoes?'Período padrão':'Todas as pendências'}]:[]),
 {value:'hoje',label:'Hoje'},{value:'semana',label:'Últimos 7 dias'},{value:'quinze',label:'Últimos 15 dias'},
 {value:'trinta',label:'Últimos 30 dias'},
 ...(valor==='intervalo'&&escolhido?[{value:'intervalo',label:`${rotulo(escolhido.inicio)} – ${rotulo(escolhido.fim)}`}]:[]),{value:'personalizar',label:'Selecionar período'}
 ]} onChange={e=>{const v=e.target.value;if(v==='personalizar'){onPersonalizar();return;}if(v==='padrao'){onChange(null);return;}if(janela&&(v==='hoje'||v==='semana'||v==='quinze'||v==='trinta'))onChange(intervaloFinanceiroAtalho(janela,v));}}/>;
}
export function CamposPeriodoFinanceiro({janela,intervalo,onChange}:{janela:JanelaFinanceira;intervalo:IntervaloFinanceiro;onChange:(p:IntervaloFinanceiro)=>void}){
 return <div className="web-financeiro__periodo-modal-campos">
 <InlineNotice>Selecione um dia ou intervalo dentro dos últimos 30 dias.</InlineNotice>
 <div className="web-financeiro__datas-modal">
 <TextField label="Data inicial" type="date" required min={janela.minimo} max={janela.hoje} value={intervalo.inicio} onChange={e=>onChange({...intervalo,inicio:e.target.value})}/>
 <TextField label="Data final" type="date" required min={intervalo.inicio>=janela.minimo&&intervalo.inicio<=janela.hoje?intervalo.inicio:janela.minimo} max={janela.hoje} value={intervalo.fim} onChange={e=>onChange({...intervalo,fim:e.target.value})}/>
 </div>
 {intervalo.inicio&&intervalo.fim&&!intervaloFinanceiroValido(janela,intervalo)&&<InlineNotice tone="danger">Confira as datas e o limite de 30 dias.</InlineNotice>}
 </div>;
}
