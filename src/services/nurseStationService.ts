import api from './api';

/**
 * Calls used only by the new nurse station. Everything else comes from the shared
 * services (visitsAPI, admissionsAPI, prescriptionService).
 */

export type StationRapidTest =
  | {
      testType: 'malaria' | 'typhoid' | 'pregnancy_test' | 'hiv_rdt' | 'syphilis_rdt' | 'hepb_rdt';
      result: 'positive' | 'negative';
      notes?: string;
    }
  | { testType: 'urine_dipstick'; result: string; notes?: string }
  | { testType: 'blood_glucose'; result: string; value: number; unit: 'mmol/L' | 'mg/dL'; notes?: string };

export const nurseStationService = {
  /** PATCH /visits/:id/rapid-test-result (bedside tests done at triage) */
  async addRapidTestResult(visitId: string, data: StationRapidTest) {
    const response = await api.patch(`/visits/${visitId}/rapid-test-result`, data);
    return response.data;
  },
};
