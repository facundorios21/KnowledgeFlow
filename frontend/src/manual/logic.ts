/**
 * The rules of the services that the demos reproduce. They are copies: if one changes there,
 * change it here too.
 */

export interface Chunk {
  content: string;
  start: number;
  end: number;
}

const BOUNDARIES = [/\n\n/g, /\n/g, /[.!?…]["'”»)]*\s/g, /\s/g];

/** Same cuts as ai-service/app/document_processing/chunking.py. */
export function splitText(text: string, size: number, overlap: number): Chunk[] {
  const chunks: Chunk[] = [];
  let start = skipSpaces(text, 0);
  while (start < text.length) {
    const cut = findCut(text, start, size);
    const content = text.slice(start, cut).trimEnd();
    chunks.push({ content, start, end: start + content.length });
    if (cut >= text.length) break;
    start = nextStart(text, start, cut, overlap);
  }
  return chunks;
}

function findCut(text: string, start: number, size: number): number {
  const limit = start + size;
  if (limit >= text.length) return text.length;
  const earliest = start + Math.floor(size / 2) + 1;
  const window = text.slice(earliest, limit);
  for (const boundary of BOUNDARIES) {
    const last = [...window.matchAll(boundary)].at(-1);
    if (last) return earliest + last.index + last[0].length;
  }
  return limit;
}

function nextStart(text: string, start: number, cut: number, overlap: number): number {
  let candidate = cut - overlap;
  if (overlap && !/\s/.test(text[candidate - 1]!)) {
    const space = text.slice(candidate, cut).search(/\s/);
    if (space >= 0) candidate += space + 1;
  }
  return Math.max(skipSpaces(text, candidate), start + 1);
}

function skipSpaces(text: string, position: number): number {
  while (position < text.length && /\s/.test(text[position]!)) position++;
  return position;
}

/** Same as backend/src/documents/vector-store/exact-vector-store.ts. */
export function cosineSimilarity(a: number[], b: number[]): number {
  const dot = (x: number[], y: number[]) => x.reduce((sum, value, i) => sum + value * y[i]!, 0);
  return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
}

export interface SampleFile {
  name: string;
  sizeMb: number;
  /** First bytes, which tell the real type */
  starts: string;
}

export interface Check {
  label: string;
  /** Reason of the backend, in English like the real one. Undefined if it passed. */
  problem?: string;
}

/** Same order as backend/src/documents/validators/file-validation.service.ts: stops at the first problem. */
export function checkFile({ name, sizeMb, starts }: SampleFile): Check[] {
  const extension = name.slice(name.lastIndexOf('.'));
  const signature = { '.pdf': '%PDF', '.docx': 'PK' }[extension];
  const all: Check[] = [
    { label: 'Pesa 15 MB o menos', problem: sizeMb > 15 ? 'exceeds maximum allowed size' : undefined },
    {
      label: 'El nombre termina en .pdf, .docx o .txt',
      problem: ['.pdf', '.docx', '.txt'].includes(extension) ? undefined : 'Unsupported file extension',
    },
    { label: 'No es un programa disfrazado', problem: starts === 'MZ' ? 'Executables are prohibited' : undefined },
    {
      label: 'Por dentro es del tipo que dice el nombre',
      problem: signature && !starts.startsWith(signature) ? 'Corrupted or invalid file' : undefined,
    },
  ];
  const failed = all.findIndex(({ problem }) => problem);
  return failed === -1 ? all : all.slice(0, failed + 1);
}

/** Same rule as ai-service/app/rag/answering.py: what cites nothing real is not shown. */
export function isShown(answered: boolean, citations: number[], sources: number): boolean {
  return answered && citations.some((number) => number >= 1 && number <= sources);
}

/** Same windows as backend/src/rate-limit: seconds to wait, or 0 if the request can go on. */
export function secondsToWait(count: number, limit: number, now: number, windowSeconds: number): number {
  return count > limit ? windowSeconds - (now % windowSeconds) : 0;
}
