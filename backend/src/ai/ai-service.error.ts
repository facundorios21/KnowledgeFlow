/**
 * Failure of a call to ai-service. `retryable` tells a temporary problem (service down,
 * timeout) from a permanent one (corrupt file), which would fail again on every retry.
 * The message is stored in the document and shown to its owner: keep internals out of it.
 */
export class AiServiceError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'AiServiceError';
  }
}
