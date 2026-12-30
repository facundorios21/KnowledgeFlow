export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The services answer in English. The reasons a user can act on are translated here. */
const REASONS: [RegExp, string][] = [
  [/password-protected/i, 'El PDF tiene contraseña. Quitásela y volvé a subirlo.'],
  [/no text|does not contain.*text|has no .*text/i, 'No se encontró texto. Si es un escaneo, todavía no se puede leer.'],
  [/corrupt|not a valid pdf|expands beyond|is binary|binary file|too short/i, 'El archivo está dañado o no es del tipo que dice ser.'],
  [/exceeds|maximum allowed size|file too large/i, 'El archivo supera el tamaño máximo.'],
  [/too long to summarize/i, 'El documento es demasiado largo para resumirlo.'],
  [/executable|mime type|unsupported|extension/i, 'Ese tipo de archivo no se acepta. Subí un PDF, DOCX o TXT.'],
  [/empty or missing/i, 'El archivo está vacío.'],
  [/quota/i, 'Se agotó la cuota de Gemini por ahora. Probá de nuevo más tarde.'],
  [/not configured|rejected the configured|model does not exist/i, 'Falta configurar Gemini en el servidor.'],
  [/refused|rejected the request/i, 'Gemini no aceptó procesar este contenido.'],
  [/no ready documents/i, 'Todavía no hay documentos listos para consultar. Subí uno primero.'],
  [/search index/i, 'Hay que volver a procesar los documentos antes de consultarlos.'],
  [/documents do not exist or are not ready/i, 'Alguno de los documentos elegidos ya no está disponible.'],
  [/conversation not found/i, 'Esa conversación no existe o fue borrada.'],
  [/document with id|objectid/i, 'Ese documento no existe o fue borrado.'],
  [/unavailable|timed out|not reachable|did not finish|invalid response/i, 'Gemini no está respondiendo. Probá de nuevo en un momento.'],
];

export function explain(reason: string): string | undefined {
  return REASONS.find(([pattern]) => pattern.test(reason))?.[1];
}

function formatWait(seconds: number): string {
  if (seconds < 90) return `${seconds} segundos`;
  const minutes = Math.ceil(seconds / 60);
  return minutes < 90 ? `${minutes} minutos` : `${Math.ceil(minutes / 60)} horas`;
}

export function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Algo salió mal. Probá de nuevo.';
  if (error.status === 0) return 'No se pudo conectar con el servidor. Revisá que esté encendido.';
  const wait = /rate limit reached.* (\d+) seconds/i.exec(error.message)?.[1];
  if (wait) return `Llegaste al límite de uso. Probá de nuevo en ${formatWait(Number(wait))}.`;
  const known = explain(error.message);
  if (known) return known;
  if (error.status === 401) return 'Tu sesión venció. Volvé a ingresar.';
  if (error.status === 403) return 'No tenés permiso para ver esto.';
  if (error.status === 404) return 'No se encontró lo que buscabas.';
  return 'Algo salió mal. Probá de nuevo.';
}
