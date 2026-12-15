/** Where an announcement stands right now, worked out by the server. */
export type AnnouncementState = 'SHOWING' | 'COVERED' | 'SCHEDULED' | 'ENDED' | 'OFF';

export interface AdminAnnouncement {
  id: string;
  message: string;
  linkUrl: string | null;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  state: AnnouncementState;
  createdAt: string;
}
