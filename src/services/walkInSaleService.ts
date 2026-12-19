import api from './api';

export interface WalkInSaleItemInput {
  productId: string;
  quantity: number;
}

export interface CreateWalkInSalePayload {
  items: WalkInSaleItemInput[];
  customerName?: string;
  paymentMethod: string;
  idempotencyKey: string;
}

export interface WalkInSaleResult {
  _id: string;
  status: 'pending' | 'completed' | 'failed';
  customerName?: string;
  paymentMethod: string;
  total: number;
  /** CAF total minus the sum of line totals (0 when they agree); print it as its own line. */
  priceAdjustment?: number;
  receiptNumber?: string;
  cafSaleId?: string;
  items: Array<{
    productId: string;
    name: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  createdAt?: string;
}

export const walkInSaleService = {
  async create(payload: CreateWalkInSalePayload): Promise<WalkInSaleResult> {
    const response = await api.post('/walk-in-sales', payload);
    return response.data;
  },

  async recent(): Promise<WalkInSaleResult[]> {
    const response = await api.get('/walk-in-sales');
    return response.data;
  },
};
