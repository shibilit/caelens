export type CampaignStatus = 'DRAFT' | 'SENDING' | 'SENT';

export interface Campaign {
  id: string;
  subject: string;
  body: string;
  status: CampaignStatus;
  createdAt: string;
  sentAt: string | null;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  skippedCount: number;
}

export interface CampaignList {
  items: Campaign[];
  subscriberCount: number;
}
