import ReceptionDashboard from './ReceptionDashboard';
import ReceptionHome from './ReceptionHome';
import { useWorkspaceVersion } from '@/lib/uiPreferences';

/** /reception: the new front desk for pilot users (`?ui=new`), the classic screen for everyone else. */
export default function ReceptionEntry() {
  const [version] = useWorkspaceVersion('reception');
  return version === 'new' ? <ReceptionHome /> : <ReceptionDashboard />;
}
