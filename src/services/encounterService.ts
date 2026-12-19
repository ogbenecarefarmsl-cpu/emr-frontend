import api from './api';

/**
 * Doctor encounter calls for the multi-patient consultation workspace.
 * Backend: PATCH /visits/:id/park, /call-back, /clinical-draft, /complete (see emr-backend visits.controller.ts).
 */

export type EncounterPresence = 'in_room' | 'outside' | null;
export type EncounterOutcome = 'home' | 'follow_up' | 'admit' | 'refer';

/** Body accepted by PATCH /visits/:id/clinical-draft (ClinicalVisitDraftDto) */
export interface ClinicalDraft {
  chiefComplaint?: string;
  temperature?: number;
  bloodPressure?: string;
  heartRate?: number;
  respiratoryRate?: number;
  weight?: number;
  height?: number;
  oxygenSaturation?: number;
  subjectiveNotes?: string;
  objectiveNotes?: string;
  assessmentNotes?: string;
  planNotes?: string;
  diagnosis?: string;
}

/** Body accepted by PATCH /visits/:id/complete (CompleteVisitDto) */
export interface CompleteEncounterInput extends ClinicalDraft {
  outcome?: EncounterOutcome;
  /** YYYY-MM-DD */
  followUpDate?: string;
  /** HH:mm, 24 h */
  followUpTime?: string;
  followUpNotes?: string;
}

export interface PresenceResult {
  visit: Record<string, any>;
  parkedVisitIds: string[];
}

export interface PresenceChangedEvent {
  visitId: string;
  presence: EncounterPresence;
  parkedVisitIds: string[];
}

export interface ResultsReadyEvent {
  visitId: string;
  patientId?: string;
}

export const MAX_OPEN_ENCOUNTERS_DEFAULT = 4;

/** GET /visits/:id/completion-check: what the backend will refuse on PATCH /complete. */
export interface CompletionCheck {
  canComplete: boolean;
  /** Plain-language reasons, e.g. "1 lab order is not paid yet (...)". Empty when it can complete. */
  blockers: string[];
}

/** Turn an axios error into the message the backend sent (400/409 bodies carry `message`). */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const data = (error as any)?.response?.data;
  const message = data?.message ?? (error as any)?.message;
  if (Array.isArray(message)) return message.join(', ');
  return typeof message === 'string' && message ? message : fallback;
}

export const encounterService = {
  /** Patient leaves the consulting room; the encounter stays open. */
  async park(visitId: string): Promise<Record<string, any>> {
    const response = await api.patch(`/visits/${visitId}/park`);
    return response.data;
  },

  /** Bring a parked patient back into the room. Any other in-room encounter is parked by the backend. */
  async callBack(visitId: string): Promise<PresenceResult> {
    const response = await api.patch(`/visits/${visitId}/call-back`);
    return response.data;
  },

  /** Autosave the consultation note (no cache invalidation, so typing never refetches the worklist). */
  async saveDraft(visitId: string, draft: ClinicalDraft): Promise<Record<string, any>> {
    const response = await api.patch(`/visits/${visitId}/clinical-draft`, draft);
    return response.data;
  },

  /**
   * Ask the backend what still blocks finishing the visit for this outcome. Pharmacy never
   * blocks a home outcome; unpaid or unresulted lab orders do (RDT-only orders with a recorded
   * bedside result do not).
   */
  async completionCheck(visitId: string, outcome?: EncounterOutcome): Promise<CompletionCheck> {
    const response = await api.get(`/visits/${visitId}/completion-check`, { params: outcome ? { outcome } : undefined });
    return response.data;
  },

  async complete(visitId: string, input: CompleteEncounterInput): Promise<Record<string, any>> {
    const response = await api.patch(`/visits/${visitId}/complete`, input);
    return response.data;
  },
};
