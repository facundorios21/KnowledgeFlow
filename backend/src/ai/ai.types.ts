export interface ProcessDocumentInput {
  documentId: string;
  fileName: string;
  mimeType: string;
  content: Buffer;
}

export interface ExtractedChunk {
  chunkIndex: number;
  content: string;
  charStart: number;
  charEnd: number;
  pageNumber: number | null;
}

/** Response of `POST /documents/process` in ai-service (app/models/documents.py). */
export interface ProcessedDocument {
  documentId: string;
  textLength: number;
  pageCount: number | null;
  chunks: ExtractedChunk[];
}
