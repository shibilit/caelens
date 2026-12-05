export type CouponKind = 'PERCENT' | 'FIXED';

/** Where a coupon stands right now, worked out by the server. */
export type CouponState = 'LIVE' | 'SCHEDULED' | 'EXPIRED' | 'USED_UP' | 'OFF';

export interface AdminCoupon {
  id: string;
  code: string;
  description: string;
  kind: CouponKind;
  percentOff: number | null;
  amountOffPaise: number | null;
  maxDiscountPaise: number | null;
  minSubtotalPaise: number;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  isActive: boolean;
  /** Advertised in the homepage banner while it is live. One coupon at most. */
  featuredOnHomepage: boolean;
  state: CouponState;
  /** Orders that count against its limits: not cancelled, not abandoned. */
  timesUsed: number;
  totalDiscountPaise: number;
  /**
   * Any order ever used it, cancelled ones included. Its code is then fixed
   * and removing it switches it off instead, as orders still refer to it.
   */
  everUsed: boolean;
  createdAt: string;
  updatedAt: string;
}
