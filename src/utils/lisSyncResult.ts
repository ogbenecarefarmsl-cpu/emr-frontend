import { toast } from 'sonner';

interface LisSyncResponse {
  lisSync?: { status?: string; message?: string };
  lisSyncStatus?: string;
  lisSyncError?: string;
}

/**
 * Say what a manual "send to LIS" really did. The request succeeds even when the lab
 * system is not set up or refuses the order, so a 200 alone does not mean it was sent.
 */
export function showLisSyncResult(result: LisSyncResponse | undefined, what: 'Order' | 'Payment' = 'Order'): void {
  const status = result?.lisSync?.status ?? result?.lisSyncStatus;
  const message = result?.lisSync?.message ?? result?.lisSyncError;
  if (status === 'synced') {
    toast.success(`${what} sent to the lab system (LIS)`);
  } else if (status === 'not_configured') {
    toast.warning('Not sent', { description: message || 'The lab system (LIS) is not set up for this branch.' });
  } else {
    toast.error(`${what} was not sent to the lab system (LIS)`, { description: message || 'Try again, or tell the lab team.' });
  }
}
