/**
 * Standard API envelopes. Every CAELENS endpoint returns one of these shapes so
 * clients can handle success and failure uniformly.
 */
export interface ApiErrorBody {
  statusCode: number;
  /** Stable machine-readable code, e.g. 'VALIDATION_FAILED'. */
  code: string;
  message: string;
  /** Field-level validation details, when applicable. */
  details?: Record<string, string[]>;
  path: string;
  timestamp: string;
  /** Correlates a response with server logs. */
  requestId?: string;
  /**
   * What changed under a shopper mid-checkout, on a 409 from placing an
   * order. The checkout re-prices itself from these.
   */
  adjustments?: unknown[];
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
}
