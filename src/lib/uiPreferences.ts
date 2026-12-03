import { useCallback, useEffect, useState } from 'react';

/**
 * Per-computer choice between a role's classic screen and its new workspace.
 * The new workspace is the default. `?ui=classic` (or the workspace's "Switch to classic view"
 * menu item) keeps the classic screen on that computer; `?ui=new` switches back.
 */
export type WorkspaceVersion = 'classic' | 'new';
export type WorkspaceArea = 'doctor' | 'nurse' | 'reception';

/** Kept for existing imports. */
export type DoctorWorkspaceVersion = WorkspaceVersion;

const STORAGE_KEYS: Record<WorkspaceArea, string> = {
  doctor: 'emr.ui.doctorWorkspace',
  nurse: 'emr.ui.nurseWorkspace',
  reception: 'emr.ui.receptionWorkspace',
};
const EVENT = 'emr:ui-preference-changed';

function read(area: WorkspaceArea): WorkspaceVersion {
  try {
    return window.localStorage.getItem(STORAGE_KEYS[area]) === 'classic' ? 'classic' : 'new';
  } catch {
    return 'new';
  }
}

function write(area: WorkspaceArea, value: WorkspaceVersion) {
  try {
    window.localStorage.setItem(STORAGE_KEYS[area], value);
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { area, value } }));
}

/** Applies `?ui=new|classic` from the current address once, then removes it from the address bar. */
function consumeUrlOverride(area: WorkspaceArea): WorkspaceVersion | null {
  try {
    const url = new URL(window.location.href);
    const ui = url.searchParams.get('ui');
    if (ui !== 'new' && ui !== 'classic') return null;
    write(area, ui);
    url.searchParams.delete('ui');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    return ui;
  } catch {
    return null;
  }
}

export function useWorkspaceVersion(area: WorkspaceArea): [WorkspaceVersion, (value: WorkspaceVersion) => void] {
  const [version, setVersion] = useState<WorkspaceVersion>(() => consumeUrlOverride(area) ?? read(area));

  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<{ area: WorkspaceArea; value: WorkspaceVersion }>).detail;
      if (detail?.area === area) setVersion(detail.value);
    };
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [area]);

  const set = useCallback((value: WorkspaceVersion) => {
    write(area, value);
    setVersion(value);
  }, [area]);

  return [version, set];
}

export function useDoctorWorkspaceVersion() {
  return useWorkspaceVersion('doctor');
}
