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
