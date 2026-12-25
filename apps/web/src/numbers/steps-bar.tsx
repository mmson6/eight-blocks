/** How far somebody is: three short lines, the ones behind them filled (Web 18.2). */
export const StepsBar = ({ step, of = 3 }: { readonly step: number; readonly of?: number }) => (
  <div className="steps-bar" role="img" aria-label={`Step ${step} of ${of}`}>
    {Array.from({ length: of }, (_, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: one mark for each step
      <span key={i} className={i < step ? "is-on" : undefined} />
    ))}
  </div>
);
