export type NewsletterStatus = 'PENDING' | 'CONFIRMED' | 'UNSUBSCRIBED';

export interface Subscriber {
  id: string;
  email: string;
  status: NewsletterStatus;
  source: string;
  createdAt: string;
  confirmedAt: string | null;
  unsubscribedAt: string | null;
}

export interface SubscriberCounts {
  /** Confirmed: the only ones ever mailed. */
  confirmed: number;
  /** Asked, but have not followed the link yet. */
  pending: number;
  unsubscribed: number;
}
