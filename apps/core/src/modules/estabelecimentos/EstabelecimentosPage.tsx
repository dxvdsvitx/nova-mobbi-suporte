import {cacheCore} from '../../services/cache-sessao';
import { MobbiAqua, MobbiSkeleton } from '@mobbi/ui';
import { prepararGestaoUsuarios, consultarEstadoGestaoUsuarios } from './gestao-usuarios.service';
import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { Button, CheckboxField, ConfirmDialog, DataTable, IconButton, InlineNotice, Modal, PlanBadge, SectionHeader, SelectField, StatusBadge, TabNav, TextAreaField, TextField, UnsavedChangesDialog, ValidationSummary, useToast } from '@mobbi/ui';
import type { User } from 'firebase/auth';
import type { QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import {
  ABAS_ESTABELECIMENTO, TAMANHO_PAGINA, cadastroVazio, validarCadastro,
  normalizarCadastro, firestoreParaCadastro, cadastroParaFirestore, CATEGORIAS_ESTABELECIMENTO, FUSOS_BRASIL, PLANOS_MOBBI, planoMobbiValido,
  mascararCnpj, mascararCpf, mascararCep, mascararTelefone, somenteDigitos, sugerirFusoPorUf,
} from './estabelecimentos.model.mjs';
import { emailConviteValido } from './convites-web.model.mjs';
import {
  CORE_LISTA, CORE_NOVO, instalarGuardaNavegacao, irParaCore, urlAba,
} from './core-routes.mjs';
import { autorizarPrimeiroAcessoWeb, revogarConviteWeb, sincronizarConsultaPrimeiroAcessoPendente, sincronizarNomeConviteResponsavelPendente, type ConviteWeb } from './convites-web.service';
import { descreverConvite } from './convites-web.model.mjs';
import { listarUsuariosEstabelecimento, listarConvitesEstabelecimento, autorizarColaborador, revogarConviteColaborador, alterarAcessoUsuario, sincronizarNomeResponsavelWeb, type UsuarioEstabelecimento } from './usuarios-acessos.service';
import {
  buscarEstabelecimentos, criarEstabelecimento, atualizarEmailResponsavel, atualizarEstabelecimento, consultarEstabelecimento, definirLimiteColaboradores, definirPlanoEstabelecimento,
  type Estabelecimento,
} from './estabelecimentos.service';

// Somente cursores das páginas visitadas; nenhum polling ou cache de dados sensíveis no armazenamento local.
const cursores = new Map<string, QueryDocumentSnapshot<DocumentData>>();
export function limparCursoresCore(){cursores.clear();}
const chaveCursor = (busca:string, pagina:number) => JSON.stringify([cacheCore.estado().geracao,busca,pagina]);
const documentoExibido = (data:{cpf?:string;cnpj?:string}) => [data.cnpj ? mascararCnpj(data.cnpj) : '',data.cpf ? mascararCpf(data.cpf) : ''].filter(Boolean).join(' · ') || 'Não informado';
const texto = (value?:string) => value?.trim() || 'Não informado';
const rotaLista = (busca:string,pagina:number) => `${CORE_LISTA}${busca || pagina > 1 ? `?${new URLSearchParams({...(busca ? {busca} : {}),...(pagina > 1 ? {pagina:String(pagina)} : {})})}` : ''}`;
function LinkCore({ href, children, className = '' }: {href:string;children:ReactNode;className?:string}) {
  function click(event:MouseEvent<HTMLAnchorElement>) {
    if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault(); irParaCore(href);
  }
  return <a href={href} className={className} onClick={click}>{children}</a>;
}
function situacao(status:string) {
  if (status === 'ativo') return <StatusBadge tone="success">Ativo</StatusBadge>;
  if (status === 'suspenso') return <StatusBadge tone="danger">Suspenso</StatusBadge>;
  return <StatusBadge tone="warning">Aguardando ativação</StatusBadge>;
}
function situacaoConviteBadge(convite:ConviteWeb|null, carregando:boolean) {
  if (carregando) return <StatusBadge>Consultando...</StatusBadge>;
  const texto = descreverConvite(convite);
  const tone = convite?.situacao === 'aceito' ? 'success' : convite?.situacao === 'revogado' ? 'danger' : convite ? 'info' : 'neutral';
  return <StatusBadge tone={tone as 'neutral'|'success'|'warning'|'danger'|'info'}>{texto}</StatusBadge>;
}
function paginaCabecalho(titulo:string,descricao:string,acoes?:ReactNode) {
  return <header className="core-est__page-header"><div><h1>{titulo}</h1><p>{descricao}</p></div>{acoes && <div className="core-est__header-actions">{acoes}</div>}</header>;
}

export function ListaEstabelecimentos({ locationKey }: { locationKey:string }) {
  const params = new URLSearchParams(locationKey.split('?')[1] || '');
  const busca = (params.get('busca') || '').trim().slice(0,120);
  const paginaPedida = Number(params.get('pagina') || '1');
  const pagina = Number.isSafeInteger(paginaPedida) && paginaPedida > 0 && paginaPedida < 100000 ? paginaPedida : 1;
  const [termo, setTermo] = useState(busca);
  const [itens, setItens] = useState<Estabelecimento[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [temProxima, setTemProxima] = useState(false);
  useEffect(() => {
    let alive = true;
    const cursor = pagina > 1 ? cursores.get(chaveCursor(busca,pagina)) : undefined;
    if (pagina > 1 && !cursor) {
      // Após um refresh, cursores não são confiáveis; evita leitura de páginas anteriores em massa.
      irParaCore(rotaLista(busca,1),true);
      return;
    }
    setCarregando(true); setErro('');
    void buscarEstabelecimentos(busca,cursor).then(resultado => {
      if (!alive) return;
      setItens(resultado.itens); setTemProxima(Boolean(resultado.proximoCursor));
      if (resultado.proximoCursor) {cursores.set(chaveCursor(busca,pagina+1),resultado.proximoCursor);while(cursores.size>24){const primeiro=cursores.keys().next().value;if(primeiro===undefined)break;cursores.delete(primeiro);}}
    }).catch(err => {
      if (!alive) return;
      setErro(err?.code === 'permission-denied'
        ? 'O Firestore recusou a consulta. A regra da Etapa 2.1 precisa ser homologada e publicada antes do uso real.'
        : 'Não foi possível consultar os estabelecimentos. Verifique a conexão e tente novamente.');
    }).finally(() => { if (alive) setCarregando(false); });
    return () => { alive = false; };
  },[busca,pagina]);
  function pesquisar(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const novaBusca = termo.trim();
    if (novaBusca === busca && pagina === 1) return;
    irParaCore(rotaLista(novaBusca,1));
  }
  // Um único alvo visual: a linha. A âncora nativa fica oculta visualmente
  // apenas para navegação acessível por Tab/Enter, sem link sublinhado no nome.
  function abrirLinha(event:MouseEvent<HTMLTableRowElement>, id:string) {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.shiftKey) return;
    const alvo = event.target;
    if (alvo instanceof Element && alvo.closest('a,button,input,select,textarea')) return;
    const selecao = window.getSelection();
    if (selecao?.toString() && event.currentTarget.contains(selecao.anchorNode)) return;
    // Ctrl/Cmd+clique mantém o comportamento esperado de abrir em outra aba.
    if (event.ctrlKey || event.metaKey) {
      window.open(urlAba(id), '_blank', 'noopener,noreferrer');
      return;
    }
    irParaCore(urlAba(id));
  }
  return <div className="core-est">
    {paginaCabecalho('Estabelecimentos','Cadastre e administre os estabelecimentos vinculados à Mobbi.',
      <Button onClick={() => irParaCore(CORE_NOVO)}>+ Novo estabelecimento</Button>)}
    <section className="core-est__panel">
      <SectionHeader>Estabelecimentos cadastrados</SectionHeader>
      <form className="core-est__search" onSubmit={pesquisar} role="search">
        <div className="core-est__search-field"><TextField label="Pesquisar por nome, CPF ou CNPJ" id="core-est-busca" value={termo} maxLength={120}
          onChange={event => setTermo(event.target.value)} placeholder="Nome do estabelecimento ou documento"/></div>
        <Button type="submit" variant="secondary">Pesquisar</Button>
        {busca && <Button variant="quiet" onClick={() => irParaCore(CORE_LISTA)}>Limpar</Button>}
      </form>
      {erro && <ValidationSummary>{erro}</ValidationSummary>}
      {carregando ? <MobbiAqua/> : !erro && itens.length === 0
        ? <div className="core-est__empty"><strong>Nenhum estabelecimento encontrado.</strong><p>{busca ? 'Tente outro nome ou CNPJ.' : 'Use “Novo estabelecimento” para cadastrar o primeiro restaurante.'}</p></div>
        : !erro && <DataTable aria-label="Lista de estabelecimentos">
          <thead><tr><th>Estabelecimento</th><th>Documento</th><th>Responsável</th><th>Situação</th><th>Plano</th></tr></thead>
          <tbody>{itens.map(est => <tr key={est.id} className="core-est__selectable-row" onClick={event => abrirLinha(event,est.id)}>
            <td>
              <LinkCore href={urlAba(est.id)} className="core-est__row-keyboard-link">Abrir ficha de {est.nomeFantasia}</LinkCore>
              <span className="core-est__table-name">{est.nomeFantasia}</span>
            </td>
            <td>{documentoExibido(est)}</td><td>{texto(est.responsavel)}</td>
            <td>{situacao(est.situacao)}</td><td><PlanBadge plan={est.plano}/></td>
          </tr>)}</tbody>
        </DataTable>}
      {!carregando && !erro && <footer className="core-est__pagination">
        <span>Página {pagina} · {itens.length} registro(s) nesta página</span>
        <div><Button variant="secondary" disabled={pagina === 1} onClick={() => irParaCore(rotaLista(busca,pagina-1))}>Anterior</Button>
          <Button variant="secondary" disabled={!temProxima} onClick={() => irParaCore(rotaLista(busca,pagina+1))}>Próxima</Button></div>
      </footer>}
    </section>
  </div>;
}

type FormularioProps = {usuario:User; estabelecimento?:Estabelecimento; onSaved?:(data:Estabelecimento)=>void};
export function FormularioCadastro({ usuario, estabelecimento, onSaved }:FormularioProps) {
  const toast = useToast();
  const novo = !estabelecimento;
  const base = firestoreParaCadastro(estabelecimento ? {...estabelecimento} : {});
  const [valores, setValores] = useState<Record<string,string>>(base);
  const [versaoSalva, setVersaoSalva] = useState(base);
  const [erros, setErros] = useState<Record<string,string>>({});
  const [erroServidor, setErroServidor] = useState('');
  const [avisoSincronizacao, setAvisoSincronizacao] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [proximoDestino, setProximoDestino] = useState<{target:string;delta:number}|null>(null);
  const ignorarGuarda = useRef(false);
  const salvandoRef = useRef(false);
  const dirtyRef = useRef(false);
  const ultimoCepRef = useRef(somenteDigitos(base.cep));
  const versoesManuaisRef = useRef<Record<string,number>>({});
  const [situacaoCep,setSituacaoCep] = useState<''|'consultando'|'encontrado'|'nao-encontrado'|'falha'>('');
  const dirty = JSON.stringify(normalizarCadastro(valores)) !== JSON.stringify(normalizarCadastro(versaoSalva));
  dirtyRef.current = dirty;
  useEffect(() => instalarGuardaNavegacao((target,delta) => {
    if (ignorarGuarda.current || !dirtyRef.current) return true;
    setProximoDestino({target,delta}); return false;
  }),[]);
  useEffect(() => {
    const onUnload = (event:BeforeUnloadEvent) => {
      if (!dirtyRef.current || ignorarGuarda.current) return;
      event.preventDefault(); event.returnValue = '';
    };
    window.addEventListener('beforeunload',onUnload);
    return () => window.removeEventListener('beforeunload',onUnload);
  },[]);
  function alterar(campo:string, valor:string) {
    if (['logradouro','bairro','cidade','uf'].includes(campo)) versoesManuaisRef.current[campo] = (versoesManuaisRef.current[campo] ?? 0) + 1;
    const formatadores: Record<string,(value:string)=>string> = {
      cnpj:mascararCnpj,cpf:mascararCpf,cep:mascararCep,contatoTelefone:mascararTelefone,
    };
    const final = formatadores[campo] ? formatadores[campo](valor) : campo === 'uf' ? valor.toUpperCase().slice(0,2) : valor;
    setValores(previous => ({...previous,[campo]:final,
      ...(campo === 'uf' && previous.fusoHorario === '' && sugerirFusoPorUf(final)
        ? {fusoHorario:sugerirFusoPorUf(final)} : {}),
    }));
    setErros(previous => { if (!previous[campo]) return previous; const next = {...previous}; delete next[campo]; return next; });
    setErroServidor(''); setAvisoSincronizacao('');
  }
  function field(campo:string,label:string,options: {required?:boolean;type?:string;maxLength?:number;autoComplete?:string;inputMode?:'numeric'|'email'|'tel'|'text';placeholder?:string} = {}) {
    return <TextField key={campo} id={`core-est-${campo}`} label={label} value={valores[campo] ?? ''} error={erros[campo]} {...options}
      onChange={event => alterar(campo,event.target.value)} />;
  }
  // Consulta no último dígito: cancela requests anteriores e protege edições manuais feitas durante a busca.
  useEffect(() => {
    const cep = somenteDigitos(valores.cep);
    if (cep === ultimoCepRef.current) return;
    ultimoCepRef.current = cep;
    if (cep.length !== 8) { setSituacaoCep(''); return; }
    const controller = new AbortController();
    const versoes = {...versoesManuaisRef.current};
    setSituacaoCep('consultando');
    void fetch(`https://viacep.com.br/ws/${cep}/json/`,{signal:controller.signal})
      .then(async response => {if (!response.ok) throw new Error('ViaCEP indisponível'); return response.json();})
      .then((dados:unknown) => {
        if (controller.signal.aborted) return;
        if (!dados || typeof dados !== 'object' || 'erro' in dados && (dados as {erro?:boolean}).erro) {
          setSituacaoCep('nao-encontrado'); return;
        }
        const resultado = dados as Record<string,unknown>;
        const retorno:Record<string,string> = {
          logradouro:typeof resultado.logradouro === 'string' ? resultado.logradouro : '',
          bairro:typeof resultado.bairro === 'string' ? resultado.bairro : '',
          cidade:typeof resultado.localidade === 'string' ? resultado.localidade : '',
          uf:typeof resultado.uf === 'string' ? resultado.uf.toUpperCase() : '',
        };
        setValores(previous => {
          if (somenteDigitos(previous.cep) !== cep) return previous;
          const next={...previous};
          for (const [campo,valor] of Object.entries(retorno)) {
            if (valor && (versoesManuaisRef.current[campo] ?? 0) === (versoes[campo] ?? 0)) next[campo] = valor;
          }
          if (!next.fusoHorario && next.uf) next.fusoHorario = sugerirFusoPorUf(next.uf);
          return next;
        });
        setSituacaoCep('encontrado');
      })
      .catch(() => { if (!controller.signal.aborted) setSituacaoCep('falha'); });
    return () => controller.abort();
  },[valores.cep]);
  async function salvar(redirecionar = false):Promise<boolean> {
    if (salvandoRef.current) return false;
    const encontrados = validarCadastro(valores);
    setErros(encontrados); setErroServidor(''); setAvisoSincronizacao('');
    if (Object.keys(encontrados).length) return false;
    salvandoRef.current = true; setSalvando(true);
    try {
      if (novo) {
        const id = await criarEstabelecimento(valores,usuario.uid);
        ignorarGuarda.current = true;
        toast.success('Estabelecimento cadastrado. O acesso ao Web ainda não foi liberado.');
        if (redirecionar && proximoDestino?.delta) window.history.go(proximoDestino.delta);
        else irParaCore(redirecionar && proximoDestino ? proximoDestino.target : urlAba(id));
      } else {
        const statusFuso = await atualizarEstabelecimento(estabelecimento.id,valores,usuario.uid);
        setVersaoSalva({...valores}); dirtyRef.current = false;
        onSaved?.({...estabelecimento,...cadastroParaFirestore(valores)});
        if (statusFuso === 'pendente_permissao' || statusFuso === 'pendente_outro') {
          setAvisoSincronizacao(statusFuso === 'pendente_permissao'
            ? 'Cadastro salvo no Core. A sincronização do fuso com o Web foi negada pelo Firebase (planosWeb); a opção “Somente hoje” pode continuar indisponível até regularizar as Rules.'
            : 'Cadastro salvo no Core. A sincronização do fuso com o Web ainda está pendente. Verifique a projeção planosWeb antes de usar “Somente hoje”.');
          toast.info('Cadastro salvo no Core; sincronização do Web pendente.');
          setProximoDestino(null);
          return true;
        }
        toast.success('Cadastro atualizado.');
        if (!redirecionar) irParaCore(urlAba(estabelecimento.id));
        if (redirecionar && proximoDestino) {
          ignorarGuarda.current = true;
          if (proximoDestino.delta) window.history.go(proximoDestino.delta);
          else irParaCore(proximoDestino.target);
        }
      }
      setProximoDestino(null);
      return true;
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
      setErroServidor(code === 'permission-denied'
        ? 'O Firestore recusou a atualização do cadastro administrativo no Core. A projeção planosWeb não faz parte desta gravação. Confira as Rules do estabelecimento e a permissão administrativa.'
        : 'Não foi possível salvar o estabelecimento. Verifique a conexão e tente novamente.');
      return false;
    } finally { salvandoRef.current = false; setSalvando(false); }
  }
  function submit(event:FormEvent<HTMLFormElement>) {event.preventDefault();void salvar();}
  function descartar() {
    const destino = proximoDestino;
    setProximoDestino(null); ignorarGuarda.current = true;
    if (destino) {
      if (destino.delta) window.history.go(destino.delta);
      else irParaCore(destino.target);
    }
  }
  return <>
    <form id="core-est-form" onSubmit={submit} className="core-est__form" noValidate>
      {(Object.keys(erros).length > 0 || erroServidor) && <ValidationSummary>{erroServidor || 'Revise os campos indicados antes de salvar.'}</ValidationSummary>}
      {avisoSincronizacao && <InlineNotice>{avisoSincronizacao}</InlineNotice>}
      <div className="core-est__form-section">
        <SectionHeader>Identificação</SectionHeader>
        <div className="core-est__fields">
          {field('nomeFantasia','Nome do estabelecimento',{required:true,maxLength:120,autoComplete:'organization',placeholder:'Ex.: Marmitaria Central'})}
          {field('razaoSocial','Razão social (opcional)',{maxLength:160})}
          <SelectField id="core-est-categoria" label="Categoria (opcional)" value={valores.categoria} error={erros.categoria}
            placeholder="Selecione" options={CATEGORIAS_ESTABELECIMENTO} onChange={event=>alterar('categoria',event.target.value)} />
          {field('cnpj','CNPJ (opcional)',{maxLength:18,placeholder:'00.000.000/0000-00'})}
        </div>
      </div>
      <div className="core-est__form-section">
        <SectionHeader>Responsável e contato</SectionHeader>
        <div className="core-est__fields">
          {field('responsavel','Nome do responsável',{required:true,maxLength:120,autoComplete:'name'})}
          {field('contatoEmail','E-mail de contato',{required:true,maxLength:160,type:'email',inputMode:'email',autoComplete:'email'})}
          {field('contatoTelefone','Telefone (opcional)',{maxLength:15,type:'tel',inputMode:'tel',autoComplete:'tel',placeholder:'(00) 00000-0000'})}
          {field('cpf','CPF do responsável (opcional)',{maxLength:14,inputMode:'numeric',placeholder:'000.000.000-00'})}
        </div>
        <CheckboxField id="core-est-contatoWhatsapp" label="Este número também recebe WhatsApp" checked={valores.contatoWhatsapp === 'sim'}
          onChange={event => alterar('contatoWhatsapp',event.target.checked ? 'sim' : 'nao')} />
      </div>
      <div className="core-est__form-section">
        <SectionHeader>Localização (opcional)</SectionHeader>
        <div className="core-est__fields">
          {field('cep','CEP',{maxLength:9,inputMode:'numeric',autoComplete:'postal-code',placeholder:'00000-000'})}
          {field('logradouro','Logradouro',{maxLength:120,autoComplete:'address-line1'})}
          {field('numero','Número',{maxLength:20})}
          {field('complemento','Complemento',{maxLength:100})}
          {field('bairro','Bairro',{maxLength:120})}
          {field('cidade','Cidade',{maxLength:120,autoComplete:'address-level2'})}
          {field('uf','UF',{maxLength:2,placeholder:'AC',autoComplete:'address-level1'})}
          <SelectField id="core-est-fusoHorario" label="Fuso horário (opcional)" value={valores.fusoHorario}
            error={erros.fusoHorario} placeholder="Selecione / confirme" options={FUSOS_BRASIL}
            onChange={event=>alterar('fusoHorario',event.target.value)} />
        </div>
        {situacaoCep && <p className={`core-est__cep-status core-est__cep-status--${situacaoCep}`} role="status">{
          situacaoCep === 'consultando' ? 'Consultando CEP...' : situacaoCep === 'encontrado'
          ? 'Endereço localizado. Confira os dados e complete o número.' : situacaoCep === 'nao-encontrado'
          ? 'CEP não encontrado. Preencha o endereço manualmente.' : 'ViaCEP indisponível. Você pode preencher o endereço manualmente.'
        }</p>}
        <p className="core-est__help">Somente fusos brasileiros. Confirme o horário local do estabelecimento antes dos fechamentos mensais.</p>
      </div>
      <div className="core-est__form-section">
        <SectionHeader>Informações administrativas</SectionHeader>
        <TextAreaField id="core-est-observacoes" label="Observações internas (opcional)" value={valores.observacoes}
          onChange={event=>alterar('observacoes',event.target.value)} maxLength={800} rows={3} error={erros.observacoes}
          placeholder="Informações úteis para a administração da Mobbi. Não serão exibidas ao estabelecimento." />
      </div>
      {novo && <InlineNotice>O estabelecimento será criado com situação <strong>Aguardando ativação</strong>. Nenhum usuário será criado ou liberado automaticamente.</InlineNotice>}
      <div className="core-est__form-actions">
        <Button variant="secondary" disabled={salvando} onClick={() => irParaCore(novo ? CORE_LISTA : urlAba(estabelecimento.id))}>Voltar</Button>
        <Button type="submit" loading={salvando} loadingLabel="Salvando...">{novo ? 'Cadastrar estabelecimento' : 'Salvar alterações'}</Button>
      </div>
    </form>
    <UnsavedChangesDialog open={Boolean(proximoDestino)} saving={salvando} error={erroServidor}
      onContinue={() => setProximoDestino(null)} onDiscard={descartar}
      onSave={async () => { const ok = await salvar(true); if (!ok) setProximoDestino(null); }} />
  </>;
}

export function NovoEstabelecimento({usuario}:{usuario:User}) {
  return <div className="core-est">
    {paginaCabecalho('Novo estabelecimento','Cadastre os dados administrativos. Depois, defina o plano e autorize o primeiro acesso.')}
    <section className="core-est__panel"><FormularioCadastro usuario={usuario}/></section>
  </div>;
}

const textosAba:Record<string,{title:string;descricao:string;etapa:string}> = {
  situacao:{title:'Situação do estabelecimento',descricao:'Esta área administrará Regular, Irregular, Bloqueado e Inativo, com motivos, avisos, histórico e regras de acesso. Nenhuma suspensão comercial é aplicada nesta etapa.',etapa:'Etapa 2.4'},
  consumo:{title:'Consumo do estabelecimento',descricao:'Esta área será dedicada exclusivamente ao consumo de dados e infraestrutura atribuível a este estabelecimento.',etapa:'Etapa 2.5'},
  historico:{title:'Histórico administrativo',descricao:'Os eventos administrativos e as alterações de conta serão consultados aqui em etapa posterior.',etapa:'Etapa 2.6'},
};

/** Nova 2.2: plano real no Core, recursos futuros sem toggles decorativos. */
function PlanoRecursos({ registro, onRegistroAtualizado }: {registro:Estabelecimento; onRegistroAtualizado:(registro:Estabelecimento)=>void}) {
  const toast = useToast();
  const planoSalvo = planoMobbiValido(registro.plano) ? registro.plano || '' : '';
  const [selecionado,setSelecionado] = useState(planoSalvo);
  const [salvando,setSalvando] = useState(false);
  const [erro,setErro] = useState('');
  const [destinoPendente,setDestinoPendente] = useState<{target:string;delta:number}|null>(null);
  const dirtyRef = useRef(false);
  const ignorarGuardaRef = useRef(false);
  const salvandoRef = useRef(false);
  const alterado = selecionado !== planoSalvo;
  dirtyRef.current = alterado;
  useEffect(() => instalarGuardaNavegacao((target,delta) => {
    if (ignorarGuardaRef.current || !dirtyRef.current) return true;
    setDestinoPendente({target,delta});return false;
  }),[]);
  useEffect(() => {
    const sair = (event:BeforeUnloadEvent) => {
      if (!dirtyRef.current || ignorarGuardaRef.current) return;
      event.preventDefault(); event.returnValue = '';
    };
    window.addEventListener('beforeunload',sair);
    return () => window.removeEventListener('beforeunload',sair);
  },[]);
  async function salvar(navegarDepois = false) {
    if (salvandoRef.current) return;
    if (!planoMobbiValido(selecionado)) {setErro('Selecione Essencial, Plus ou Pro.');return;}
    if (!alterado) { if (navegarDepois) continuarNavegacao(); return; }
    salvandoRef.current = true;setSalvando(true);setErro('');
    try {
      await definirPlanoEstabelecimento(registro.id,selecionado);
      onRegistroAtualizado({...registro,plano:selecionado});
      toast.success('Plano do estabelecimento atualizado.');
      if (navegarDepois) continuarNavegacao();
    } catch (error: unknown) {
      // Diagnóstico controlado: somente o código Firebase, nunca dados do tenant ou credenciais.
      const codigo = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
        ? error.code : 'erro-sem-codigo';
      console.error('[MOBBI][PLANOS] Falha ao salvar plano. Código:', codigo);
      setErro(codigo === 'permission-denied'
        ? 'Não foi possível salvar o plano: acesso recusado pelo Firebase.'
        : codigo === 'unavailable' || codigo === 'deadline-exceeded'
          ? 'Não foi possível conectar ao Firebase. Verifique a conexão e tente novamente.'
          : 'Não foi possível salvar o plano. Confira o código no Console F12.');
    } finally {salvandoRef.current=false;setSalvando(false);}
  }
  function continuarNavegacao() {
    const destino = destinoPendente;
    setDestinoPendente(null);
    if (!destino) return;
    // Ao navegar pelo histórico, popstate é assíncrono; a guarda é liberada
    // até este componente desmontar (não deve bloquear novamente o mesmo Voltar).
    ignorarGuardaRef.current = true;
    if (destino.delta) window.history.go(destino.delta);
    else irParaCore(destino.target);
  }
  function descartar() {setSelecionado(planoSalvo);continuarNavegacao();}
  return <div className="core-est__plans-layout">
    <section className="core-est__record-card" aria-label="Plano do estabelecimento">
      <div className="core-est__record-card-heading"><SectionHeader>Plano contratado</SectionHeader>
        <p>Defina o plano antes de autorizar o primeiro acesso ao Mobbi Web.</p>
      </div>
      <div className="core-est__plans-body">
        <div className="core-est__plans-summary">
          <div><span className="core-est__plans-summary-label">Plano atual</span><PlanBadge plan={planoSalvo}/></div>
          <div><span className="core-est__plans-summary-label">Estado da configuração</span><StatusBadge tone={planoSalvo ? 'success' : 'warning'}>{planoSalvo ? 'Definido' : 'Pendente'}</StatusBadge></div>
        </div>
        <div className="core-est__plans-form">
          <div className="core-est__plans-select">
            <SelectField label="Plano do estabelecimento" value={selecionado} onChange={event => {setSelecionado(event.target.value);setErro('');}}
              placeholder="Selecione um plano" options={PLANOS_MOBBI}/>
          </div>
          <Button disabled={!alterado || !planoMobbiValido(selecionado)} loading={salvando} loadingLabel="Salvando..." onClick={() => void salvar()}>Salvar plano</Button>
        </div>
        {erro && <ValidationSummary>{erro}</ValidationSummary>}
      </div>
    </section>
    <section className="core-est__record-card" aria-label="Recursos do estabelecimento">
      <div className="core-est__record-card-heading"><SectionHeader>Recursos do estabelecimento</SectionHeader>
        <p>Os controles aparecerão conforme cada funcionalidade real do Mobbi Web for implementada.</p>
      </div>
      <div className="core-est__plans-body">
        <p className="core-est__plans-empty">Nenhum recurso individual configurável está disponível nesta etapa.</p>
      </div>
    </section>
    <UnsavedChangesDialog open={Boolean(destinoPendente)} saving={salvando} error={erro}
      onContinue={() => setDestinoPendente(null)} onDiscard={descartar}
      onSave={() => void salvar(true)}/>
  </div>;
}

/** Etapa 2.3 — responsável inicial + colaboradores, sem inventar permissões de módulos futuros. */
function AcessoInicialWeb({ registro, uidAdmin, onRegistroAtualizado }: { registro:Estabelecimento; uidAdmin:string; onRegistroAtualizado?:(registro:Estabelecimento)=>void }) {
  const toast=useToast();
  const [convites,setConvites]=useState<ConviteWeb[]>([]);
  const [usuarios,setUsuarios]=useState<UsuarioEstabelecimento[]>([]);
  const [carregando,setCarregando]=useState(true);
  const [enviando,setEnviando]=useState(false);
  const [erro,setErro]=useState('');
  const [editarEmailAberto,setEditarEmailAberto]=useState(false);
  const [novoEmail,setNovoEmail]=useState(registro.contatoEmail);
  const [salvandoEmail,setSalvandoEmail]=useState(false);
  const [erroEmail,setErroEmail]=useState('');
  const botaoEditarEmailRef=useRef<HTMLButtonElement|null>(null);
  const [novoColaboradorAberto,setNovoColaboradorAberto]=useState(false);
  const [nomeColaborador,setNomeColaborador]=useState('');
  const [emailColaborador,setEmailColaborador]=useState('');
  const [funcaoColaborador,setFuncaoColaborador]=useState('');
  const [erroColaborador,setErroColaborador]=useState('');
  const [usuarioAlteracao,setUsuarioAlteracao]=useState<UsuarioEstabelecimento|null>(null);
  const [motivoAlteracao,setMotivoAlteracao]=useState('');
  const [limite,setLimite]=useState(String(registro.limiteColaboradores ?? ''));
  const [limiteModalAberto,setLimiteModalAberto]=useState(false);
  const [salvandoLimite,setSalvandoLimite]=useState(false);
  const [erroLimite,setErroLimite]=useState('');
  const [preparandoEquipe,setPreparandoEquipe]=useState(false);
  const gestaoWebAtiva=import.meta.env.VITE_MOBBI_USUARIOS_REAL_ATIVO==='1';
  const [faseEquipe,setFaseEquipe]=useState<string|null>(null);
  const cadastroGeridoCore=import.meta.env.VITE_MOBBI_CORE_CONVITES_GERIDOS_ATIVOS==='1';
  const travaCadastroEquipe=gestaoWebAtiva&&faseEquipe!==null&&!(cadastroGeridoCore&&faseEquipe==='pronto');
  const [ocupadasReserva,setOcupadasReserva]=useState<number|null>(null);
  useEffect(()=>{if(!gestaoWebAtiva)return;let vivo=true;setFaseEquipe('consultando');setOcupadasReserva(null);void consultarEstadoGestaoUsuarios(registro.id).then(f=>{if(vivo){setFaseEquipe(f.fase);setOcupadasReserva(f.ocupadas);}}).catch(()=>{if(vivo)setFaseEquipe('erro');});return()=>{vivo=false;};},[registro.id,gestaoWebAtiva]);
  const [revogandoEmail,setRevogandoEmail]=useState<string|null>(null);
  const convite=convites.find(c=>c.email===registro.contatoEmail && c.papel==='responsavel') ?? null;
  const responsavelUsuario=usuarios.find(u=>u.papel==='responsavel');
  const responsavelAtivo=responsavelUsuario?.ativo === true;
  const podeEquipe=registro.situacao==='ativo' && planoMobbiValido(registro.plano);
  const colaboradores=usuarios.filter(u=>u.papel==='colaborador');
  const convitesColaboradores=convites.filter(c=>c.papel==='colaborador' && c.situacao!=='aceito' && !colaboradores.some(u=>u.email===c.email));
  const ocupacaoLegada=new Set([
    ...colaboradores.filter(u=>u.revogado!==true).map(u=>u.email),
    ...convitesColaboradores.filter(c=>c.situacao==='pendente').map(c=>c.email),
  ]).size;
  const colaboradoresOcupados=gestaoWebAtiva&&faseEquipe!==null?ocupadasReserva:ocupacaoLegada;
  const limiteColaboradores=registro.limiteColaboradores;
  const limiteAtingido=limiteColaboradores!==undefined && colaboradoresOcupados!==null && colaboradoresOcupados>=limiteColaboradores;

  async function carregar() {
    const [novosUsuarios,novosConvites,estabelecimentoAtual,reservaAtual]=await Promise.all([
      listarUsuariosEstabelecimento(registro.id),listarConvitesEstabelecimento(registro.id),consultarEstabelecimento(registro.id),gestaoWebAtiva?consultarEstadoGestaoUsuarios(registro.id):Promise.resolve(null),
    ]);
    setUsuarios(novosUsuarios);setConvites(novosConvites);
    if(reservaAtual){setFaseEquipe(reservaAtual.fase);setOcupadasReserva(reservaAtual.ocupadas);}
    if (estabelecimentoAtual) onRegistroAtualizado?.(estabelecimentoAtual);
  }
  useEffect(()=>{
    let ativo=true;
    setCarregando(true);setErro('');
    void Promise.all([listarUsuariosEstabelecimento(registro.id),listarConvitesEstabelecimento(registro.id)])
      .then(([listaUsuarios,listaConvites])=>{
        if(!ativo)return;
        setUsuarios(listaUsuarios);setConvites(listaConvites);
        // Migração pontual para autorizações V021/V022 anteriores à consulta da V023.
        // Não roda polling; escrita somente se a projeção ainda não existir/estiver defasada.
        const convitePrincipal=listaConvites.find(c=>c.email===registro.contatoEmail.trim().toLowerCase() && c.papel==='responsavel' && c.situacao==='pendente');
        if(convitePrincipal) {
          void sincronizarConsultaPrimeiroAcessoPendente(convitePrincipal)
            .catch(()=>{if(ativo)setErro('Não foi possível preparar a validação do primeiro acesso. Confira as Rules.');});
          // Nome legado do responsável: sem novo convite e sem e-mail enviado.
          void sincronizarNomeConviteResponsavelPendente(convitePrincipal,registro.responsavel)
            .catch(()=>{if(ativo)setErro('Não foi possível atualizar o nome do convite. Confira as Rules V025.');});
        }
        // Conta já ativada (como DU CHEFINHO): escreve uma única vez no vínculo.
        // O listener existente do Web recebe a mudança sem cron ou polling.
        void sincronizarNomeResponsavelWeb(registro.id,registro.responsavel,listaUsuarios)
          .then(alterou=>{if(ativo && alterou) setUsuarios(antigos=>antigos.map(u=>
            u.papel==='responsavel' ? {...u,nome:registro.responsavel.trim()} : u));})
          .catch(()=>{if(ativo)setErro('Não foi possível sincronizar o nome do responsável com o Web. Confira as Rules V025.');});
      })
      .catch(()=>{if(ativo)setErro('Não foi possível consultar usuários e convites. Confira as Rules da Etapa 2.3.');})
      .finally(()=>{if(ativo)setCarregando(false);});
    return ()=>{ativo=false;};
  },[registro.id,registro.contatoEmail,registro.responsavel]);
  useEffect(()=>{if(editarEmailAberto){setNovoEmail(registro.contatoEmail);setErroEmail('');}},[editarEmailAberto,registro.contatoEmail]);

  async function autorizar() {
    if(enviando || convite?.situacao==='aceito') return;
    if(!planoMobbiValido(registro.plano)) {setErro('Defina o plano em Planos e recursos antes de autorizar o primeiro acesso.');return;}
    setEnviando(true);setErro('');
    try {
      await autorizarPrimeiroAcessoWeb({email:registro.contatoEmail,estabelecimentoId:registro.id,nomeEstabelecimento:registro.nomeFantasia,uidAdmin});
      await carregar();toast.success('Primeiro acesso autorizado. O responsável já pode criar sua senha no Web.');
    } catch(err) {
      void carregar().catch(()=>undefined);
      setErro(err instanceof Error?err.message:'Não foi possível autorizar o convite.');
    } finally {setEnviando(false);}
  }
  async function revogar() {
    if(enviando || !convite || convite.situacao!=='pendente') return;
    setEnviando(true);setErro('');
    try {await revogarConviteWeb(registro.contatoEmail,registro.id,uidAdmin);await carregar();toast.success('Autorização revogada.');}
    catch(err){setErro(err instanceof Error?err.message:'Não foi possível revogar o convite.');}
    finally{setEnviando(false);}
  }
  async function salvarEmail() {
    const normalizado=novoEmail.trim().toLowerCase();
    if(!emailConviteValido(normalizado)){setErroEmail('Informe um e-mail válido.');return;}
    if(normalizado===registro.contatoEmail.trim().toLowerCase()){setEditarEmailAberto(false);return;}
    setSalvandoEmail(true);setErroEmail('');
    try {
      await atualizarEmailResponsavel(registro.id,normalizado,uidAdmin);
      onRegistroAtualizado?.({...registro,contatoEmail:normalizado});
      setEditarEmailAberto(false);toast.success('E-mail de contato atualizado. Autorização anterior revogada, se existia.');
    } catch(err){setErroEmail(err instanceof Error?err.message:'Não foi possível alterar o e-mail.');}
    finally{setSalvandoEmail(false);}
  }
  async function prepararEquipe() {
    if(preparandoEquipe)return;setPreparandoEquipe(true);setErro('');
    try {await prepararGestaoUsuarios(registro.id);setFaseEquipe('pronto');await carregar();toast.success('Equipe preparada para gerenciamento no Web.');}
    catch(err){setErro(err instanceof Error?err.message:'Falha ao preparar equipe.');setFaseEquipe('erro');}
    finally{setPreparandoEquipe(false);}
  }
  async function convidar() {
    if(enviando)return;
    setEnviando(true);setErroColaborador('');
    try {
      await autorizarColaborador({estabelecimentoId:registro.id,email:emailColaborador,nome:nomeColaborador,funcao:funcaoColaborador,uidAdmin});
      await carregar();setNovoColaboradorAberto(false);setNomeColaborador('');setEmailColaborador('');setFuncaoColaborador('');
      toast.success('Colaborador autorizado. Ele já pode criar a senha em Primeiro acesso.');
    } catch(err) {
      void carregar().catch(()=>undefined);
      setErroColaborador(err instanceof Error?err.message:'Não foi possível convidar o colaborador.');
    } finally{setEnviando(false);}
  }
  async function revogarColaborador(email:string) {
    if(enviando)return;
    setEnviando(true);setErro('');
    try {await revogarConviteColaborador(email,registro.id,uidAdmin);await carregar();toast.success('Autorização revogada.');}
    catch(err){setErro(err instanceof Error?err.message:'Não foi possível revogar o convite.');}
    finally{setEnviando(false);setRevogandoEmail(null);}
  }
  async function salvarLimite() {
    const numero=Number(limite);
    if (limite.trim()==='' || !Number.isSafeInteger(numero) || numero<0 || numero>100) {
      setErroLimite('Informe um número de 0 a 100.'); return;
    }
    setSalvandoLimite(true);setErroLimite('');
    try {
      await definirLimiteColaboradores(registro.id,numero);
      onRegistroAtualizado?.({...registro,limiteColaboradores:numero});
      setLimiteModalAberto(false);
      toast.success('Limite de colaboradores salvo.');
    } catch(err) { setErroLimite(err instanceof Error?err.message:'Não foi possível salvar o limite.'); }
    finally { setSalvandoLimite(false); }
  }
  async function alterarUsuario() {
    if(!usuarioAlteracao || enviando)return;
    setEnviando(true);setErro('');
    try {
      await alterarAcessoUsuario({usuario:usuarioAlteracao,ativo:!usuarioAlteracao.ativo,motivo:motivoAlteracao,uidAdmin});
      await carregar();toast.success(usuarioAlteracao.ativo?'Acesso desativado.':'Acesso reativado.');
      setUsuarioAlteracao(null);setMotivoAlteracao('');
    } catch(err){setErro(err instanceof Error?err.message:'Não foi possível alterar o acesso.');}
    finally{setEnviando(false);}
  }

  return <div className="core-est__initial-access">
    <section className="core-est__access-intro" aria-label="Primeiro acesso">
      <SectionHeader>Primeiro acesso</SectionHeader>
      <p>Autorize o e-mail no Core. A pessoa acessa <strong>Primeiro acesso</strong> no Web e define sua senha. Sem envio de mensagens.</p>
    </section>
    {!planoMobbiValido(registro.plano) && <InlineNotice>Defina o plano em <LinkCore href={urlAba(registro.id,'plano-recursos')}>Planos e recursos</LinkCore> antes de liberar o acesso.</InlineNotice>}

    <section className="core-est__access-section" aria-label="Responsável principal">
      <div className="core-est__access-heading">
        <SectionHeader>Responsável principal</SectionHeader>
        <StatusBadge tone={responsavelAtivo?'success':responsavelUsuario?'danger':convite?.situacao==='pendente'?'info':'neutral'}>
          {responsavelAtivo?'Ativo':responsavelUsuario?'Desativado':descreverConvite(convite)}
        </StatusBadge>
      </div>
      <div className="core-est__principal-record">
        <div className="core-est__principal-fields">
          <div className="core-est__principal-field">
            <span>Responsável</span><strong>{registro.responsavel}</strong>
          </div>
          <div className="core-est__principal-field">
            <span>E-mail de login</span>
            <div className="core-est__responsavel-email-content">
              <strong>{responsavelUsuario?.email || registro.contatoEmail}</strong>
              {!responsavelUsuario && <IconButton ref={botaoEditarEmailRef} label="Alterar e-mail do responsável" className="core-est__invite-edit-email" onClick={()=>setEditarEmailAberto(true)}><EditIcon/></IconButton>}
            </div>
          </div>
        </div>
        <div className="core-est__principal-actions">
          {registro.situacao==='aguardando_ativacao' && convite?.situacao!=='aceito' && convite?.situacao!=='pendente' &&
            <Button loading={enviando} loadingLabel="Autorizando..." disabled={carregando || !planoMobbiValido(registro.plano)} onClick={()=>void autorizar()}>Autorizar primeiro acesso</Button>}
          {convite?.situacao==='pendente' && registro.situacao==='aguardando_ativacao' &&
            <Button variant="secondary" disabled={enviando} onClick={()=>void revogar()}>Revogar autorização</Button>}
          {responsavelUsuario && <Button variant="secondary" disabled={enviando} onClick={()=>{setUsuarioAlteracao(responsavelUsuario);setMotivoAlteracao('');}}>
            {responsavelUsuario.ativo?'Desativar acesso':'Reativar acesso'}</Button>}
        </div>
      </div>
      {erro && <ValidationSummary>{erro}</ValidationSummary>}
    </section>

    <section className="core-est__access-section" aria-label="Colaboradores">
      <div className="core-est__access-heading">
        <SectionHeader>Colaboradores</SectionHeader>
        <Button disabled={!podeEquipe || enviando || limiteAtingido || preparandoEquipe || travaCadastroEquipe} onClick={()=>setNovoColaboradorAberto(true)}>+ Adicionar colaborador</Button>
      </div>
      <div className="core-est__access-toolbar">
        <div className="core-est__access-capacity">
          <strong>{colaboradoresOcupados??'—'}</strong>
          <span>{limiteColaboradores===undefined?'colaborador(es) · limite não definido':`de ${limiteColaboradores} colaboradores`}</span>
        </div>
        <div className="core-est__access-heading-actions">
          {gestaoWebAtiva&&<Button variant="quiet" disabled={!podeEquipe||preparandoEquipe||enviando||limiteColaboradores===undefined||faseEquipe==='pronto'||faseEquipe==='consultando'} onClick={()=>void prepararEquipe()}>{faseEquipe==='pronto'?'Gestão Web preparada':preparandoEquipe?'Preparando...':'Preparar gestão Web'}</Button>}
          <Button variant="quiet" onClick={()=>{setLimite(String(registro.limiteColaboradores ?? ''));setErroLimite('');setLimiteModalAberto(true);}}>Alterar limite</Button>
          <Button variant="quiet" disabled={carregando} onClick={()=>void carregar().catch(()=>setErro('Falha ao atualizar a lista.'))}>Atualizar lista</Button>
        </div>
      </div>
      {gestaoWebAtiva&&faseEquipe==='pronto'&&<InlineNotice>{cadastroGeridoCore?'O gestor administra a equipe no Web. O Core também pode autorizar ou revogar convites pendentes, respeitando as mesmas vagas.':'Novos convites e revogações de primeiro acesso são gerenciados pelo administrador no Web.'}</InlineNotice>}
      {carregando ? <MobbiSkeleton formato="lista"/> :
        colaboradores.length===0 && convitesColaboradores.length===0
          ? <div className="core-est__access-empty">
              <span>Nenhum colaborador cadastrado.</span>
              {!podeEquipe && <span className="core-est__access-hint">O responsável precisa concluir o primeiro acesso para liberar colaboradores.</span>}
            </div>
          : <DataTable aria-label="Colaboradores do estabelecimento"><thead><tr><th>Nome</th><th>E-mail</th><th>Função</th><th>Situação</th><th>Ação</th></tr></thead><tbody>
            {colaboradores.map(u=><tr key={u.uid}>
              <td>{u.nome || 'Colaborador'}</td><td>{u.email}</td><td>{u.funcao || '—'}</td>
              <td><StatusBadge tone={u.revogado?'neutral':u.ativo?'success':'danger'}>{u.revogado?'Revogado':u.ativo?'Ativo':'Desativado'}</StatusBadge></td>
              <td>{u.revogado?'Encerrado':<Button variant="secondary" onClick={()=>{setUsuarioAlteracao(u);setMotivoAlteracao('');}}>{u.ativo?'Desativar':'Reativar'}</Button>}</td>
            </tr>)}
            {convitesColaboradores.map(c=><tr key={c.email}>
              <td>{c.nome || 'Colaborador'}</td><td>{c.email}</td><td>{c.funcao || '—'}</td>
              <td><StatusBadge tone={c.situacao==='pendente'?'info':'neutral'}>{descreverConvite(c)}</StatusBadge></td>
              <td className="core-est__access-actions">
                {c.situacao==='pendente' ? <Button variant="secondary" disabled={enviando||preparandoEquipe||travaCadastroEquipe} onClick={()=>setRevogandoEmail(c.email)}>Revogar</Button> :
                  <Button variant="secondary" disabled={enviando || !podeEquipe||preparandoEquipe||travaCadastroEquipe||limiteAtingido||Boolean(c.aceitoPorUid)} onClick={()=>{setNomeColaborador(c.nome || '');setEmailColaborador(c.email);setFuncaoColaborador(c.funcao || '');setNovoColaboradorAberto(true);}}>Reautorizar</Button>}
              </td>
            </tr>)}
          </tbody></DataTable>}
    </section>

    <Modal open={limiteModalAberto} title="Limite de colaboradores" busy={salvandoLimite} onRequestClose={()=>!salvandoLimite && setLimiteModalAberto(false)}
      footer={<><Button variant="secondary" disabled={salvandoLimite} onClick={()=>setLimiteModalAberto(false)}>Cancelar</Button>
        <Button loading={salvandoLimite} loadingLabel="Salvando..." onClick={()=>void salvarLimite()}>Salvar limite</Button></>}>
      {erroLimite && <ValidationSummary>{erroLimite}</ValidationSummary>}
      <TextField label="Quantidade máxima de colaboradores" type="number" min={0} max={100} step={1} value={limite} onChange={e=>setLimite(e.target.value)} placeholder="0 a 100"/>
      <InlineNotice>O limite é definido pelo Core e controla quantos colaboradores o estabelecimento pode autorizar.</InlineNotice>
    </Modal>

    <Modal open={editarEmailAberto} title="Alterar e-mail do responsável" onRequestClose={()=>!salvandoEmail && setEditarEmailAberto(false)} busy={salvandoEmail} returnFocusRef={botaoEditarEmailRef}
      footer={<><Button variant="secondary" disabled={salvandoEmail} onClick={()=>setEditarEmailAberto(false)}>Cancelar</Button><Button loading={salvandoEmail} loadingLabel="Salvando..." onClick={()=>void salvarEmail()}>Salvar e-mail</Button></>}>
      {erroEmail && <ValidationSummary>{erroEmail}</ValidationSummary>}
      <TextField label="E-mail de contato" type="email" value={novoEmail} autoFocus autoComplete="email" onChange={e=>setNovoEmail(e.target.value)}/>
      <InlineNotice>Se houver uma autorização pendente, ela será revogada. Depois da ativação, o e-mail de login não será alterado aqui.</InlineNotice>
    </Modal>
    <Modal open={novoColaboradorAberto} title="Adicionar colaborador" busy={enviando} onRequestClose={()=>!enviando && setNovoColaboradorAberto(false)}
      footer={<><Button variant="secondary" disabled={enviando} onClick={()=>setNovoColaboradorAberto(false)}>Cancelar</Button><Button loading={enviando} loadingLabel="Salvando..." onClick={()=>void convidar()}>Autorizar colaborador</Button></>}>
      {erroColaborador && <ValidationSummary>{erroColaborador}</ValidationSummary>}
      <TextField label="Nome do colaborador" required maxLength={80} value={nomeColaborador} onChange={e=>setNomeColaborador(e.target.value)}/>
      <TextField label="E-mail de login" required type="email" maxLength={160} value={emailColaborador} onChange={e=>setEmailColaborador(e.target.value)}/>
      <TextField label="Função (opcional)" maxLength={60} value={funcaoColaborador} onChange={e=>setFuncaoColaborador(e.target.value)} placeholder="Ex.: Atendimento"/>
      <InlineNotice>{faseEquipe==='pronto'?'O colaborador será cadastrado sem permissões operacionais. O gestor poderá liberá-las em Usuários no Web.':'O colaborador terá acesso somente à base do Web. Os módulos futuros exigirão permissões próprias.'}</InlineNotice>
    </Modal>
    <Modal open={Boolean(usuarioAlteracao)} title={usuarioAlteracao?.ativo?'Desativar acesso':'Reativar acesso'} busy={enviando} onRequestClose={()=>!enviando && setUsuarioAlteracao(null)}
      footer={<><Button variant="secondary" disabled={enviando} onClick={()=>setUsuarioAlteracao(null)}>Cancelar</Button>
        <Button variant={usuarioAlteracao?.ativo?'danger':'primary'} loading={enviando} loadingLabel="Salvando..." disabled={motivoAlteracao.trim().length<5}
          onClick={()=>void alterarUsuario()}>{usuarioAlteracao?.ativo?'Desativar acesso':'Reativar acesso'}</Button></>}>
      <p className="core-est__access-help">{usuarioAlteracao?.email}</p>
      <TextAreaField label="Motivo obrigatório" value={motivoAlteracao} maxLength={300} rows={3} required onChange={e=>setMotivoAlteracao(e.target.value)}/>
      <InlineNotice>{usuarioAlteracao?.ativo?'Este usuário perderá a autorização operacional. Seus dados não serão apagados.':'O usuário recuperará o acesso ao Web sem precisar cadastrar outra conta.'}</InlineNotice>
    </Modal>
    <ConfirmDialog open={Boolean(revogandoEmail)} title="Revogar autorização" destructive confirmLabel="Revogar autorização"
      target={revogandoEmail || undefined} message="O colaborador não poderá concluir o Primeiro acesso com esta autorização." onCancel={()=>setRevogandoEmail(null)}
      onConfirm={async()=>{if(revogandoEmail)await revogarColaborador(revogandoEmail);}} />
  </div>;
}

function Info({rotulo,valor,children,span=1}:{rotulo:string;valor?:string;children?:ReactNode;span?:1|2|3}) {
  return <div className={`core-est__record-field${span > 1 ? ` core-est__record-field--span-${span}` : ''}`}>
    <dt>{rotulo}</dt>
    <dd className={!children && !valor?.trim() ? 'core-est__record-empty' : undefined}>{children ?? texto(valor)}</dd>
  </div>;
}
function formatarData(valor?:Estabelecimento['criadoEm']) {
  try {
    return valor?.toDate ? new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(valor.toDate()) : undefined;
  } catch { return undefined; }
}
function EditIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9"/><path d="M16.3 3.7a2.1 2.1 0 0 1 3 3L9.2 16.8 5 18l1.2-4.2L16.3 3.7Z"/>
  </svg>;
}
function CopyIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>
  </svg>;
}
function BackIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18 9 12l6-6"/><path d="M9 12h10"/></svg>;
}
export function DetalheEstabelecimento({ usuario, id, aba }: {usuario:User;id:string;aba:string}) {
  const toast = useToast();
  const [registro,setRegistro] = useState<Estabelecimento|null>(null);
  const [carregando,setCarregando] = useState(true);
  const [erro,setErro] = useState('');
  useEffect(() => {
    let alive = true; setCarregando(true);setErro('');setRegistro(null);
    void consultarEstabelecimento(id).then(resultado => { if (alive) setRegistro(resultado); })
      .catch(err => { if (alive) setErro(err?.code === 'permission-denied'
        ? 'Permissão negada pelo Firestore. Confira as regras da Etapa 2.1.'
        : 'Não foi possível consultar o estabelecimento.'); })
      .finally(() => { if (alive) setCarregando(false); });
    return () => {alive=false;};
  },[id]);
  if (carregando) return <div className="core-est"><MobbiAqua/></div>;
  if (erro) return <div className="core-est">{paginaCabecalho('Estabelecimento', '')}<ValidationSummary>{erro}</ValidationSummary><LinkCore href={CORE_LISTA}>Voltar à lista</LinkCore></div>;
  if (!registro) return <div className="core-est">{paginaCabecalho('Estabelecimento não encontrado', '')}<LinkCore href={CORE_LISTA}>Voltar à lista</LinkCore></div>;

  const editando = aba === 'editar';
  const end = registro.endereco || {};
  const rua = [end.logradouro,end.numero].filter(Boolean).join(', ');
  const endereco = [rua,end.complemento].filter(Boolean).join(' · ');
  const cidadeUf = [end.cidade,end.uf].filter(Boolean).join(' / ');
  const fuso = FUSOS_BRASIL.find(f=>f.value===registro.fusoHorario)?.label || registro.fusoHorario;
  const categoria = CATEGORIAS_ESTABELECIMENTO.find(c=>c.value===registro.categoria)?.label;
  const copiarIdentificador = async () => {
    try { await navigator.clipboard.writeText(registro.id); toast.success('Identificador copiado.'); }
    catch { toast.error('Não foi possível copiar o identificador.'); }
  };
  return <div className="core-est">
    <header className="core-est__detail-header">
      <div className="core-est__detail-heading">
        <h1>{editando ? 'Editar estabelecimento' : registro.nomeFantasia}</h1>
        {editando ? <p className="core-est__editing-context">{registro.nomeFantasia}</p> :
          <div className="core-est__badges">{situacao(registro.situacao)}<PlanBadge plan={registro.plano}/></div>}
      </div>
      <div className="core-est__header-actions">
        {aba === 'visao-geral' && <Button variant="primary" className="core-est__edit-button" onClick={() => irParaCore(urlAba(id,'editar'))}>
          <EditIcon/> Editar estabelecimento
        </Button>}
        <Button variant="quiet" onClick={() => irParaCore(editando ? urlAba(id) : CORE_LISTA)}>
          <BackIcon/> {editando ? 'Voltar para a ficha' : 'Voltar'}
        </Button>
      </div>
    </header>
    {!editando && <TabNav ariaLabel="Áreas do estabelecimento" activeHref={urlAba(id,aba)}
      items={ABAS_ESTABELECIMENTO.map(item => ({href:urlAba(id,item.slug),label:item.label}))}
      onNavigate={irParaCore} />}
    <section className={`core-est__panel ${editando ? 'core-est__panel--edit' : aba === 'visao-geral' ? 'core-est__panel--summary' : 'core-est__panel--detail'}`}>
      {aba === 'visao-geral' && <div className="core-est__record-layout">
        <section className="core-est__record-card" aria-label="Informações cadastrais">
          <div className="core-est__record-card-heading">
            <SectionHeader>Informações cadastrais</SectionHeader>
            <p>Identificação, responsável e localização do estabelecimento.</p>
          </div>
          <dl className="core-est__record-grid">
            <Info rotulo="Nome do estabelecimento" valor={registro.nomeFantasia}/>
            <Info rotulo="Razão social" valor={registro.razaoSocial}/>
            <Info rotulo="Categoria" valor={categoria}/>
            <Info rotulo="CNPJ" valor={registro.cnpj ? mascararCnpj(registro.cnpj) : undefined}/>
            <Info rotulo="Responsável" valor={registro.responsavel}/>
            <Info rotulo="CPF do responsável" valor={registro.cpf ? mascararCpf(registro.cpf) : undefined}/>
            <Info rotulo="E-mail de contato" valor={registro.contatoEmail}/>
            <Info rotulo="Telefone" valor={registro.contatoTelefone ? mascararTelefone(registro.contatoTelefone) : undefined}/>
            <Info rotulo="WhatsApp" valor={registro.contatoWhatsapp ? 'Sim' : 'Não informado'}/>
            <Info rotulo="Endereço" valor={endereco} span={2}/>
            <Info rotulo="CEP" valor={end.cep ? mascararCep(end.cep) : undefined}/>
            <Info rotulo="Bairro" valor={end.bairro}/>
            <Info rotulo="Cidade / UF" valor={cidadeUf}/>
            <Info rotulo="Fuso horário" valor={fuso}/>
          </dl>
        </section>
        <section className="core-est__record-card" aria-label="Informações administrativas">
          <div className="core-est__record-card-heading">
            <SectionHeader>Informações administrativas</SectionHeader>
            <p>Dados internos para identificação e acompanhamento da conta.</p>
          </div>
          <dl className="core-est__record-grid">
            <Info rotulo="Identificador interno">
              <span className="core-est__identifier">{registro.id}</span>
              <IconButton label="Copiar identificador" className="core-est__copy-id" onClick={() => void copiarIdentificador()}>
                <CopyIcon/>
              </IconButton>
            </Info>
            <Info rotulo="Criado em" valor={formatarData(registro.criadoEm)}/>
            <Info rotulo="Atualizado em" valor={formatarData(registro.atualizadoEm)}/>
            <Info rotulo="Observações internas" valor={registro.observacoes} span={3}/>
          </dl>
        </section>
      </div>}
      {editando && <>
        <SectionHeader>Dados cadastrais</SectionHeader>
        <FormularioCadastro key={registro.id} usuario={usuario} estabelecimento={registro} onSaved={setRegistro} />
      </>}
      {aba === 'plano-recursos' && <PlanoRecursos registro={registro} onRegistroAtualizado={setRegistro} />}
      {aba === 'usuarios' && <AcessoInicialWeb registro={registro} uidAdmin={usuario.uid} onRegistroAtualizado={setRegistro} />}
      {textosAba[aba] && <div className="core-est__future">
        <span className="core-est__future-stage">{textosAba[aba].etapa}</span>
        <h2>{textosAba[aba].title}</h2><p>{textosAba[aba].descricao}</p>
        <InlineNotice>Estrutura visual preparada. Nenhuma operação desta aba foi liberada na Etapa 2.1.</InlineNotice>
      </div>}
    </section>
  </div>;
}
