import { Navigate } from 'react-router-dom';
import ReceptionDashboard from './ReceptionDashboard';
import ReceptionHome from './ReceptionHome';
import RegisterPatient from './RegisterPatient';
import { useWorkspaceVersion } from '@/lib/uiPreferences';

/** /reception: the new front desk by default; the classic screen where this computer chose it (`?ui=classic`). */
export default function ReceptionEntry() {
  const [version] = useWorkspaceVersion('reception');
  return version === 'new' ? <ReceptionHome /> : <ReceptionDashboard />;
}

/**
 * /reception/register: on the new desk there is one registration form (with insurance), so send people there.
 * The classic screen keeps the old full page.
 */
export function RegisterPatientEntry() {
  const [version] = useWorkspaceVersion('reception');
  return version === 'new' ? <Navigate to="/reception?register=1" replace /> : <RegisterPatient />;
}
