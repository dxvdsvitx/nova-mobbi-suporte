import type { MouseEvent, ReactNode } from 'react';

/** Abas como links reais: URLs, teclado, histórico e abrir em nova guia preservados.
 * Ação adjacente opcional: nunca aninhar botões dentro de links.
 */
export function TabNav({ items, activeHref, onNavigate, ariaLabel = 'Abas da seção', trailing, renderLabel }: {
  items: ReadonlyArray<{ href:string; label:string }>;
  activeHref:string;
  onNavigate: (href:string) => void;
  ariaLabel?:string;
  renderLabel?: (item:{href:string;label:string}) => ReactNode;
  trailing?: (item:{href:string;label:string}) => ReactNode;
}) {
  function click(event:MouseEvent<HTMLAnchorElement>, href:string) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault(); onNavigate(href);
  }
  return <nav className="mb-tabs" aria-label={ariaLabel}>
    {items.map(item => {
      const ativo=activeHref===item.href;
      const action=trailing?.(item);
      const link=<a key={item.href} href={item.href}
        className={`mb-tabs__link${ativo ? ' is-active' : ''}`}
        aria-current={ativo ? 'page' : undefined}
        onClick={event => click(event,item.href)}>{renderLabel ? renderLabel(item) : item.label}</a>;
      return action == null ? link : <span key={item.href} className={`mb-tabs__entry${ativo ? ' is-active' : ''}`}>
        {link}<span className="mb-tabs__entry-action">{action}</span>
      </span>;
    })}
  </nav>;
}
