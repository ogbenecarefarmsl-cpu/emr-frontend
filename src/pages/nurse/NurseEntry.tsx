import NurseDashboard from './NurseDashboard';
import NurseHome from './NurseHome';
import { useWorkspaceVersion } from '@/lib/uiPreferences';

/** /nurse: the new nurse station by default; the classic screen where this computer chose it (`?ui=classic`). */
export default function NurseEntry() {
  const [version] = useWorkspaceVersion('nurse');
  return version === 'new' ? <NurseHome /> : <NurseDashboard />;
}
