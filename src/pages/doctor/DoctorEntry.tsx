import DoctorDashboard from './DoctorDashboard';
import DoctorHome from './DoctorHome';
import { useDoctorWorkspaceVersion } from '@/lib/uiPreferences';

/** /doctor: the new clinical shell for pilot users, the classic screen for everyone else. */
export default function DoctorEntry() {
  const [version] = useDoctorWorkspaceVersion();
  return version === 'new' ? <DoctorHome /> : <DoctorDashboard />;
}
