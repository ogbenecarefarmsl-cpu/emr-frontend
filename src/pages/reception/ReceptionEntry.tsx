import ReceptionDashboard from './ReceptionDashboard';
import ReceptionHome from './ReceptionHome';
import { useWorkspaceVersion } from '@/lib/uiPreferences';

/** /reception: the new front desk by default; the classic screen where this computer chose it (`?ui=classic`). */
export default function ReceptionEntry() {
  const [version] = useWorkspaceVersion('reception');
  return version === 'new' ? <ReceptionHome /> : <ReceptionDashboard />;
}
