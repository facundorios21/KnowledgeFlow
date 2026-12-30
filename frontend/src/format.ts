const date = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });

export const formatDate = (value: string): string => date.format(new Date(value));

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toLocaleString('es-AR', { maximumFractionDigits: 1 })} ${units[unit]}`;
}

export const formatNumber = (value: number): string => value.toLocaleString('es-AR');

export const formatDuration = (ms: number): string =>
  ms < 1000
    ? `${ms} ms`
    : `${(ms / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} s`;
