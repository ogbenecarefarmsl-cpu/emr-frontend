import { useCallback, useEffect, useState } from 'react';

/**
 * Per-computer choice between the classic doctor screen and the new workspace.
 * Pilot switch: `?ui=new` or `?ui=classic` in the address sets it; the shell has a button too.
 */
export type DoctorWorkspaceVersion = 'classic' | 'new';

const STORAGE_KEY = 'emr.ui.doctorWorkspace';
const EVENT = 'emr:ui-preference-changed';

function read(): DoctorWorkspaceVersion {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'new' ? 'new' : 'classic';
  } catch {
    return 'classic';
  }
}

function write(value: DoctorWorkspaceVersion) {
  try {
    window.localStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Storage blocked: the choice lasts for this page only.
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: value }));
}

/** Applies `?ui=new|classic` from the current address once, then removes it from the address bar. */
function consumeUrlOverride(): DoctorWorkspaceVersion | null {
  try {
    const url = new URL(window.location.href);
    const ui = url.searchParams.get('ui');
    if (ui !== 'new' && ui !== 'classic') return null;
    write(ui);
    url.searchParams.delete('ui');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    return ui;
  } catch {
    return null;
  }
}

export function useDoctorWorkspaceVersion(): [DoctorWorkspaceVersion, (value: DoctorWorkspaceVersion) => void] {
  const [version, setVersion] = useState<DoctorWorkspaceVersion>(() => consumeUrlOverride() ?? read());

  useEffect(() => {
    const onChange = (e: Event) => setVersion((e as CustomEvent<DoctorWorkspaceVersion>).detail);
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, []);

  const set = useCallback((value: DoctorWorkspaceVersion) => {
    write(value);
    setVersion(value);
  }, []);

  return [version, set];
}
