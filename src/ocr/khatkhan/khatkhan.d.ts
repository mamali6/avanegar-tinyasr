export interface KhatkhanImage {
  w: number;
  h: number;
  c: number;
  data: Uint8Array;
}

export interface KhatkhanLine {
  box: number[][];
  text: string;
  conf: number;
  weakestDigit?: number;
  unsure?: boolean;
  nastaliq?: boolean;
  edition?: unknown;
  raised?: unknown;
}

export class Reader {
  static create(opts: {
    ort: unknown;
    bidi: unknown;
    det: Uint8Array;
    rec: Uint8Array;
    dict: string;
    lexicon: string;
    words: string;
    detPP: { thresh: number; boxThresh: number; unclipRatio: number };
    numbers?: Uint8Array | null;
    finder?: Uint8Array | null;
    recMeta?: unknown;
    sessionOptions?: { executionProviders: string[] };
  }): Promise<Reader>;

  readPage(
    img: KhatkhanImage,
    onProgress?: (stage: string, done: number, total: number) => void
  ): Promise<KhatkhanLine[]>;
}
