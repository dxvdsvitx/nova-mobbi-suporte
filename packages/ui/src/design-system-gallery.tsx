import { useState } from 'react';
import { Button, ContinueEditingButton, DataTable, IconButton, PlanBadge, SectionHeader, StatusBadge, TextField, ValidationSummary } from './primitives';
import { ConfirmDialog, UnsavedChangesDialog } from './modal';
import { useToast } from './toast';
/** Galeria local de homologação. Exibida apenas por Web/Core com usuário autenticado e ?ui=gallery em DEV. */
export function DesignSystemGallery() {
  const toast = useToast();
  const [dialog, setDialog] = useState<'none' | 'confirm' | 'delete' | 'critical' | 'unsaved'>('none');
  const [name, setName] = useState('');
  const [formError, setFormError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [records, setRecords] = useState(['Restaurante Exemplo', 'Loja de Homologação']);
  const [selectedRecord, setSelectedRecord] = useState('Restaurante Exemplo');
  async function demoSave() {
    setBusy(true);
    try { await new Promise<void>(resolve => setTimeout(resolve, 500)); setDialog('none'); toast.success('Exemplo salvo com sucesso.'); }
    finally { setBusy(false); }
  }
  return <div className="mb-gallery" aria-label="Galeria do Design System Mobbi">
    <section className="mb-gallery__group"><SectionHeader>Botões homologados</SectionHeader>
      <p className="mb-gallery__description">Ação primária única por região, Cancelar cinza, Excluir com borda vermelha, foco roxo e loading estável.</p>
      <div className="mb-gallery__row"><Button onClick={() => setDialog('confirm')}>Confirmar</Button><Button variant="secondary" onClick={() => toast.info('Ação cancelada.')}>Cancelar</Button><Button variant="danger" onClick={() => setDialog('delete')}>Excluir</Button><ContinueEditingButton onClick={() => toast.info('Prévia do botão Continuar editando.')}/><IconButton label="Abrir confirmação" onClick={() => setDialog('confirm')}>✎</IconButton><Button loading loadingLabel="Salvando...">Salvar</Button><Button disabled>Indisponível</Button></div>
    </section>
    <section className="mb-gallery__group"><SectionHeader>Formulários e validação</SectionHeader>
      <div className="mb-gallery__fields"><TextField id="gallery-name" label="Nome da loja" placeholder="Informe o nome" value={name} onChange={e => { setName(e.target.value); setFormError(false); }} error={formError ? 'O nome é obrigatório.' : undefined}/><TextField label="Campo desabilitado" disabled value="Somente leitura" /></div>
      {formError && <ValidationSummary>Verifique os campos obrigatórios antes de salvar.</ValidationSummary>}
      <div className="mb-gallery__row"><Button onClick={() => name.trim() ? toast.success('Validação concluída.') : setFormError(true)}>Validar formulário</Button><Button variant="secondary" onClick={() => setDialog('unsaved')}>Alterações não salvas</Button></div>
    </section>
    <section className="mb-gallery__group"><SectionHeader>Mensagens e situações</SectionHeader>
      <div className="mb-gallery__row"><Button onClick={() => toast.success('Operação concluída.')}>Toast de sucesso</Button><Button variant="secondary" onClick={() => toast.error('Não foi possível concluir a operação.')}>Toast de erro</Button><StatusBadge tone="success">Ativo</StatusBadge><StatusBadge tone="warning">Pendente</StatusBadge><StatusBadge tone="danger">Bloqueado</StatusBadge><StatusBadge>Neutro</StatusBadge></div>
    </section>
    <section className="mb-gallery__group"><SectionHeader>Identidade dos planos</SectionHeader>
      <div className="mb-gallery__row"><PlanBadge plan="essencial"/><PlanBadge plan="plus"/><PlanBadge plan="pro"/><PlanBadge/></div>
    </section>
    <section className="mb-gallery__group"><SectionHeader>Tabela compacta</SectionHeader>
      <DataTable aria-label="Exemplo de estabelecimentos"><thead><tr><th>Estabelecimento</th><th>Situação</th><th>Ação</th></tr></thead><tbody>{records.map(item => <tr key={item}><td>{item}</td><td><StatusBadge tone="success">Ativo</StatusBadge></td><td><Button variant="danger" onClick={() => { setSelectedRecord(item); setDialog('critical'); }}>Excluir</Button></td></tr>)}</tbody></DataTable>
    </section>
    <ConfirmDialog open={dialog === 'confirm'} title="Confirmar alteração" message="Esta ação demonstra a confirmação positiva com faixa informativa." onCancel={() => setDialog('none')} onConfirm={demoSave}/>
    <ConfirmDialog open={dialog === 'delete'} title="Excluir configuração" target="Configuração de demonstração" destructive confirmLabel="Excluir" message="O registro selecionado será excluído." onCancel={() => setDialog('none')} onConfirm={demoSave}/>
    <ConfirmDialog open={dialog === 'critical'} title="Excluir estabelecimento" target={selectedRecord} criticalName={selectedRecord} destructive confirmLabel="Excluir permanentemente" message="Exemplo de ação crítica irreversível; confirme digitando o nome." onCancel={() => setDialog('none')} onConfirm={() => { setRecords(r => r.filter(x => x !== selectedRecord)); setDialog('none'); toast.success('Registro de exemplo excluído.'); }}/>
    <UnsavedChangesDialog open={dialog === 'unsaved'} saving={busy} onContinue={() => setDialog('none')} onDiscard={() => { setName(''); setDialog('none'); toast.info('Alterações de demonstração descartadas.'); }} onSave={demoSave}/>
  </div>;
}
