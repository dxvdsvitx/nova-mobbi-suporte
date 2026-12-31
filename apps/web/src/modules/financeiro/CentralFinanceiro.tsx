import type {MouseEvent,ReactNode} from 'react';
import {Button,InlineNotice} from '@mobbi/ui';
import {FINANCEIRO_HOME} from './recebimentos.model.mjs';
import {FINANCEIRO_CONTAS_PAGAR} from './financeiro.routes.mjs';
import {irParaWeb} from '../cardapio/web-routes.mjs';
import './central-financeiro.css';

// Links reais permitem copiar/abrir URL e preservam a guarda da SPA no clique normal.
function navegar(e:MouseEvent<HTMLAnchorElement>,href:string){
 if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 e.preventDefault();irParaWeb(href);
}
function Seta({voltar=false}:{voltar?:boolean}){return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={voltar?'m15 18-6-6 6-6':'m9 18 6-6-6-6'}/></svg>;}
// Rota de entrada preservada para links antigos, breadcrumb e futura Visão geral.
export function CentralFinanceiro(){return <section className="web-financeiro"><header className="web-financeiro__cabecalho"><div><h1>Financeiro</h1><p>Gerencie as operações financeiras do estabelecimento.</p></div></header><InlineNotice>A Visão geral estará disponível em breve. Selecione uma seção no menu lateral para continuar.</InlineNotice></section>;}
export function SecaoFinanceiro({titulo,children,filho,hrefPai=FINANCEIRO_CONTAS_PAGAR}:{titulo:string;children:ReactNode;filho?:string;hrefPai?:string}){return <div className="web-central-financeiro__secao"><div className="web-central-financeiro__topbar"><nav className="web-central-financeiro__caminho" aria-label="Caminho do Financeiro"><a href={FINANCEIRO_HOME} onClick={e=>navegar(e,FINANCEIRO_HOME)} aria-label={filho?'Financeiro (nível anterior)':undefined} title={filho?'Financeiro':undefined}>{filho?'...':<><Seta voltar/>Financeiro</>}</a><span aria-hidden="true">/</span>{filho?<><a href={hrefPai} onClick={e=>navegar(e,hrefPai)}>{titulo}</a><span aria-hidden="true">/</span><span aria-current="page">{filho}</span></>:<span aria-current="page">{titulo}</span>}</nav><Button variant="secondary" onClick={()=>irParaWeb(filho?hrefPai:FINANCEIRO_HOME)}>Voltar</Button></div>{children}</div>;}
