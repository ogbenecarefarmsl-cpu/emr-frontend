import api from './api';

export interface CareTaskPatient {
  _id: string;
  patientId?: string;
  firstName?: string;
  lastName?: string;
  age?: number;
  gender?: string;
  allergies?: string[];
}

interface CareTaskVisit {
  _id: string;
  visitNumber?: string;
  status?: string;
  room?: string;
}

export interface NurseInstruction {
  _id: string;
  text: string;
  urgent: boolean;
  status: 'open' | 'done' | 'not_done' | 'cancelled';
  createdByName?: string;
  closedByName?: string;
  closedAt?: string;
  closingNote?: string;
  createdAt: string;
}

export interface OpenInstruction extends NurseInstruction {
  patientId: CareTaskPatient | null;
  visitId: CareTaskVisit | null;
}

export interface ProcedureTask {
  _id: string;
  orderId: string;
  orderNumber: string;
  name: string;
  notes?: string;
  emergency: boolean;
  paid: boolean;
  /** Paid, or an emergency that goes ahead before payment */
  ready: boolean;
  requestedByName?: string;
  patientId: CareTaskPatient | null;
  visitId: CareTaskVisit | null;
  createdAt: string;
}

export interface NurseWorklist {
  instructions: OpenInstruction[];
  procedures: ProcedureTask[];
}

export interface ProcedureInput {
  serviceCode?: string;
  name?: string;
  price?: number;
}

export const careTaskService = {
  worklist: async (): Promise<NurseWorklist> => (await api.get('/care-tasks/worklist')).data,
  orderProcedures: async (data: { visitId: string; items: ProcedureInput[]; emergency?: boolean; notes?: string }) =>
    (await api.post('/care-tasks/procedures', data)).data,
  completeProcedure: async (orderId: string, itemId: string, note?: string) =>
    (await api.post(`/care-tasks/procedures/${orderId}/items/${itemId}/done`, { note })).data,
  instructionsForVisit: async (visitId: string): Promise<NurseInstruction[]> =>
    (await api.get('/care-tasks/instructions', { params: { visitId } })).data,
  createInstruction: async (data: { visitId: string; text: string; urgent?: boolean }): Promise<NurseInstruction> =>
    (await api.post('/care-tasks/instructions', data)).data,
  closeInstruction: async (id: string, outcome: 'done' | 'not_done', note?: string) =>
    (await api.post(`/care-tasks/instructions/${id}/close`, { outcome, note })).data,
  cancelInstruction: async (id: string) => (await api.post(`/care-tasks/instructions/${id}/cancel`)).data,
};
