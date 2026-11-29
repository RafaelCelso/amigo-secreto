/** Spread on a button while its action runs: shows the spinner (see globals.css) and tells screen readers. */
export const loading = (on: boolean) => (on ? { "aria-busy": true, "data-loading": true } : {});
