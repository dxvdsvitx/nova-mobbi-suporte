/** Estrutura neutra para conteúdo pendente; não representa dados financeiros. */
export function MobbiSkeleton({ formato = 'detalhes' }: { formato?: 'detalhes' | 'formulario' | 'lista' }) {
  return <div className={`mb-skeleton mb-skeleton--${formato}`} role="status" aria-label="Carregando conteúdo" aria-busy="true">
    <div aria-hidden="true" className="mb-skeleton__layout">
      {formato === 'detalhes' ? <>
        <span className="mb-skeleton__line mb-skeleton__line--title"/><span className="mb-skeleton__line mb-skeleton__line--short"/>
        <div className="mb-skeleton__summary">{[0,1].map(i => <div key={i}><span className="mb-skeleton__line mb-skeleton__line--short"/><span className="mb-skeleton__line mb-skeleton__line--value"/></div>)}</div>
        <div className="mb-skeleton__fields">{[0,1,2,3].map(i => <div key={i}><span className="mb-skeleton__line mb-skeleton__line--short"/><span className="mb-skeleton__line"/></div>)}</div>
        <div className="mb-skeleton__history"><span className="mb-skeleton__line mb-skeleton__line--title"/><span className="mb-skeleton__line"/><span className="mb-skeleton__line mb-skeleton__line--short"/></div>
      </> : formato === 'formulario' ? <>{[0,1,2].map(i => <div key={i} className="mb-skeleton__field"><span className="mb-skeleton__line mb-skeleton__line--short"/><span className="mb-skeleton__line mb-skeleton__line--control"/></div>)}</> : <>{[0,1,2].map(i => <div key={i} className="mb-skeleton__row"><span className="mb-skeleton__line"/><span className="mb-skeleton__line mb-skeleton__line--short"/></div>)}</>}
    </div>
  </div>;
}
