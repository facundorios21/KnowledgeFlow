import { DocumentSourceDto } from '../documents/dto/ask-document.dto';

/** Numbers everything the agent has seen, so that its answer can cite it. */
export class SourceRegistry {
  private readonly sources: DocumentSourceDto[] = [];
  private readonly numbers = new Map<string, number>();

  get count(): number {
    return this.sources.length;
  }

  /** The number of the source, from 1. The same `key` always gets the same number. */
  add(key: string, source: DocumentSourceDto): number {
    const known = this.numbers.get(key);
    if (known) {
      return known;
    }
    this.sources.push(source);
    this.numbers.set(key, this.sources.length);
    return this.sources.length;
  }

  cited(numbers: number[]): DocumentSourceDto[] {
    return numbers.flatMap((number) => this.sources[number - 1] ?? []);
  }
}
