import NurseDashboard from './NurseDashboard';
import NurseHome from './NurseHome';
import { useWorkspaceVersion } from '@/lib/uiPreferences';

/** /nurse: the new nurse station for pilot users (`?ui=new`), the classic screen for everyone else. */
export default function NurseEntry() {
  const [version] = useWorkspaceVersion('nurse');
  return version === 'new' ? <NurseHome /> : <NurseDashboard />;
}
