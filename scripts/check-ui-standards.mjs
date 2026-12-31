/** Anti-divergência UI. Rodar com npm run check:ui e antes de novos módulos. */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const failures = [];
function check(condition, explanation) { if (!condition) failures.push(explanation); }
function scan(dir) {
  const results = [];
  for (const entry of readdirSync(resolve(root, dir), { withFileTypes: true })) {
    const relative = join(dir, entry.name);
    if (entry.isDirectory()) results.push(...scan(relative));
    else if (['.ts', '.tsx', '.css'].includes(extname(entry.name))) results.push(relative.replaceAll('\\', '/'));
  }
  return results;
}
const index = read('packages/ui/src/index.tsx');
const tokens = read('packages/ui/src/tokens.css');
const controls = read('packages/ui/src/components.css');
const modal = read('packages/ui/src/modal.tsx');
const shell = read('packages/ui/src/home-shell.tsx');
check(tokens === read('packages/ui/src/styles/tokens.css'), 'Tokens duplicados divergentes: manter espelho sincronizado.');
for (const component of ['Button','ContinueEditingButton','IconButton','TextField','ModalProvider','Modal','ConfirmDialog','UnsavedChangesDialog','ToastProvider','useToast','ValidationSummary','SectionHeader','StatusBadge','PlanBadge','DataTable','TabNav','MobbiAqua','MobbiSkeleton']) {
  check(index.includes(component), `Exportação obrigatória ausente em packages/ui: ${component}`);
}
for (const app of ['web', 'core']) {
  const main = read(`apps/${app}/src/main.tsx`);
  check(/<ToastProvider><ModalProvider><App\s*\/><\/ModalProvider><\/ToastProvider>/.test(main), `App ${app} sem os providers compartilhados.`);
  check(main.includes("'@mobbi/ui/components.css'"), `App ${app} não importa CSS canônico.`);
  const source = read(`apps/${app}/src/App.tsx`);
  check(source.includes('useToast') && source.includes('showGallery={import.meta.env.DEV'), `App ${app} sem toasts ou galeria local autenticada.`);
}
check(!/mobbi-shell__dialog|mobbi-shell__btn\b|mobbi-shell__fields/.test(shell + read('packages/ui/src/home-shell.css')), 'Modal/formulário/botão paralelo remanescente no HomeShell.');
check(/createPortal/.test(modal) && /ModalProvider/.test(modal) && /onRequestClose/.test(modal), 'Modal deve usar portal centralizado com fechamento controlado.');
check(/event\.key === 'Escape'/.test(modal) && /event\.key !== 'Tab'/.test(modal) && /document\.body\.style\.overflow/.test(modal), 'Proteção de foco/teclado/scroll do modal ausente.');
check(/background:rgb\(23 16 32 \/ 30%\)/.test(controls) && /width:min\(100%,480px\)/.test(controls), 'Medidas homologadas do modal foram alteradas.');
check(/\.mb-table tbody tr \{ height:44px; \}/.test(controls), 'Altura de linhas desktop deve ser 44 px.');
check(/@media \(max-width:700px\)/.test(controls) && /font-size:16px/.test(controls), 'Acessibilidade de entrada mobile ausente.');
check(/\.mb-button--danger/.test(controls) && /\.mb-button--secondary/.test(controls), 'Variantes de ações incompletas.');
check(/\.mb-button--soft/.test(controls) && /ContinueEditingButton/.test(read('packages/ui/src/primitives.tsx')), 'Ação Continuar editando deve usar a variante lavanda global.');
check(/\.mb-plan-badge--essencial/.test(controls) && /\.mb-plan-badge--plus/.test(controls) && /\.mb-plan-badge--pro/.test(controls), 'Faltam estilos globais para as três pills de plano.');
check(/<PlanBadge/.test(shell) && /accountPlan/.test(shell), 'Web deve usar pill global com plano real, sem fallback Essencial.');
check(!/environment === 'core' \? 'Admin' : 'Essencial'/.test(shell), 'Fallback Essencial obsoleto ainda presente no HomeShell.');
check(/<ContinueEditingButton/.test(modal) && /<ContinueEditingButton/.test(shell), 'Modais atuais devem usar o componente global Continuar editando.');
// Novas telas não podem reintroduzir um botão Continuar editando com variante local.
for (const file of [...scan('apps/web/src'), ...scan('apps/core/src'), ...scan('packages/ui/src')]) {
  if (!file.endsWith('.tsx') || file === 'packages/ui/src/primitives.tsx') continue;
  check(!/>\s*Continuar editando\s*<\/Button>/.test(read(file)), `Use ContinueEditingButton compartilhado em ${file}, sem novo estilo local.`);
}
check(/\[type="password"\]::-ms-reveal/.test(controls), 'Controle nativo duplicado de senha no Edge deve permanecer oculto.');
const reserved = /\.(?:mb-button|mb-field|mb-modal|mb-toast|mb-status|mb-plan-badge|mb-table|mb-spinner|mb-validation-summary|mb-inline-notice)(?:\b|_|-|:)/;
for (const file of [...scan('apps/web/src'), ...scan('apps/core/src'), 'packages/ui/src/home-shell.css']) {
  if (!file.endsWith('.css')) continue;
  // O CSS de cada aplicativo não deve redefinir os estilos internos do sistema compartilhado.
  check(!reserved.test(read(file)), `CSS paralelo de Design System detectado em ${file}`);
}
const allowedNativeButtonClasses = new Set(['help-trigger','login-back','login-inline-link','help-popover__preview','login-preview-link','mobbi-shell__scrim','mobbi-shell__nav-link','mobbi-shell__nav-link is-active']);
for (const file of ['apps/web/src/App.tsx','apps/core/src/App.tsx','packages/ui/src/home-shell.tsx']) {
  const source = read(file);
  for (const match of source.matchAll(/<button\b[^>]*?className="([^"]+)"/g)) {
    check(allowedNativeButtonClasses.has(match[1]), `Botão nativo sem componente compartilhado em ${file}: ${match[1]}`);
  }
}
for (const file of [...scan('apps/web/src'), ...scan('apps/core/src'), ...scan('packages/ui/src')]) {
  if (!file.endsWith('.tsx')) continue;
  check(!/className=["']mb-spinner["']/.test(read(file)), `Use o padrão de carregamento compartilhado em ${file}.`);
}
if (failures.length) {
  console.error('Mobbi UI: PADRÃO REPROVADO\n' + failures.map((error, i) => `${i + 1}. ${error}`).join('\n'));
  process.exitCode = 1;
} else { console.log('Mobbi UI: padrões compartilhados e verificações anti-divergência OK.'); }
