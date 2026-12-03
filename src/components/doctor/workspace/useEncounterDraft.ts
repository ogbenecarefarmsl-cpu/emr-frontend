import { useCallback, useEffect, useRef, useState } from 'react';
import { apiErrorMessage, encounterService } from '@/services/encounterService';
import { draftPayload, noteFromVisit, visitKey, type AnyVisit, type NoteDraft } from './encounterUtils';

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

/**
 * Drafts survive switching between encounter tabs within the session (the workspace remounts per visit).
 * The server copy is the clinical-draft endpoint; this cache only holds edits not yet confirmed saved.
 */
const draftCache = new Map<string, NoteDraft>();

if (typeof window !== 'undefined') {
  const clearAllDrafts = () => draftCache.clear();
  window.addEventListener('auth:signed-out', clearAllDrafts);
  window.addEventListener('auth:unauthorized', clearAllDrafts);
}

export function forgetDraft(visitId: string) {
  draftCache.delete(visitId);
}

const AUTOSAVE_MS = 1500;

export function useEncounterDraft(visit: AnyVisit, enabled: boolean) {
  const visitId = visitKey(visit);
  const [note, setNote] = useState<NoteDraft>(() => draftCache.get(visitId) ?? noteFromVisit(visit));
  const [state, setState] = useState<SaveState>(() => (draftCache.has(visitId) ? 'dirty' : 'idle'));
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  const latest = useRef(note);
  const pending = useRef(draftCache.has(visitId));
  const timer = useRef<number | null>(null);
  const inflight = useRef<Promise<boolean> | null>(null);

  const save = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (inflight.current) await inflight.current;
    if (!pending.current || !enabled) return !pending.current;
    const snapshot = latest.current;
    pending.current = false;
    setState('saving');
    const run = encounterService
      .saveDraft(visitId, draftPayload(snapshot))
      .then(() => {
        if (latest.current === snapshot) draftCache.delete(visitId);
        setSavedAt(new Date());
        setError(null);
        setState(pending.current ? 'dirty' : 'saved');
        return true;
      })
      .catch((err) => {
        pending.current = true;
        setError(apiErrorMessage(err, 'Could not save the note'));
        setState('error');
        return false;
      })
      .finally(() => {
        inflight.current = null;
      });
    inflight.current = run;
    return run;
  }, [visitId, enabled]);

  const update = useCallback(
    (patch: Partial<NoteDraft>) => {
      setNote((prev) => {
        const next = { ...prev, ...patch };
        latest.current = next;
        draftCache.set(visitId, next);
        return next;
      });
      pending.current = true;
      setState('dirty');
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), AUTOSAVE_MS);
    },
    [visitId, save],
  );

  // Save whatever is left when the doctor switches encounter or leaves the screen
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
      if (pending.current && enabled) {
        encounterService.saveDraft(visitId, draftPayload(latest.current)).then(
          () => draftCache.delete(visitId),
          () => undefined,
        );
      }
    },
    [visitId, enabled],
  );

  return { note, update, save, state, savedAt, error };
}
