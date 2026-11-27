export type ReportStatus = 'PENDING' | 'VALIDATED' | 'DISCARDED';
export interface ReportReview { decision: Exclude<ReportStatus, 'PENDING'>; reason: string; reviewedAt: string }
export interface Report {
  id: string; domain: string; description: string; declaredSeller: string | null;
  status: ReportStatus; version: number; createdAt: string; reviews: ReportReview[];
}
export interface ReportConnection { nodes: Report[]; pageInfo: { endCursor: string | null; hasNextPage: boolean } }
