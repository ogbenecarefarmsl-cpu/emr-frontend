import DoctorDashboard from './DoctorDashboard';
import DoctorHome from './DoctorHome';
import { useDoctorWorkspaceVersion } from '@/lib/uiPreferences';

/** /doctor: the new clinical shell by default; the classic screen where this computer chose it (`?ui=classic`). */
export default function DoctorEntry() {
  const [version] = useDoctorWorkspaceVersion();
  return version === 'new' ? <DoctorHome /> : <DoctorDashboard />;
}
