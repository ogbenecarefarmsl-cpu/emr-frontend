import { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Button } from '@/components/ui/button';
import { Printer, Check, ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { useAuth } from '@/context/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { visitsAPI } from '@/services/api';
import { useMyBranch } from '@/hooks/useBranch';
import { BranchLetterhead, BranchFooterText } from '@/components/receipts/BranchLetterhead';
import { thermalPrintStyles } from '@/components/receipts/ThermalReceipt';
import { usbPrinterService } from '@/services/usbPrinterService';
import { btPrinterService } from '@/services/bluetoothPrinterService';
import { buildVisitReceiptESCPOS } from '@/utils/escpos';
import type { BranchHeaderData } from '@/utils/escpos';

interface VisitReceiptData {
  visitId: string;
  visitNumber: string;
  patientName: string;
  patientId: string;
  serviceLabel: string;
  procedureType?: string;
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  cashier: string;
  branch: any;
}

export default function VisitReceipt() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const visitId = searchParams.get('visitId');
  const { profile } = useAuth();
  const { data: branch } = useMyBranch();
  const receiptRef = useRef<HTMLDivElement>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printed, setPrinted] = useState(false);
  const [receiptData, setReceiptData] = useState<VisitReceiptData | null>(null);
  const autoPrintTriggeredRef = useRef(false);

  // Fetch the visit
  const { data: visit, isLoading } = useQuery<any>({
    queryKey: ['visit', visitId],
    queryFn: async () => {
      if (!visitId) return null;
      return visitsAPI.getById(visitId);
    },
    enabled: !!visitId,
  });

  // Hydrate receipt data when visit loads
  useState(() => {
    if (visit && branch) {
      setReceiptData({
        visitId: visit._id || visit.id,
        visitNumber: visit.visitNumber,
        patientName: `${visit.patientId?.firstName || ''} ${visit.patientId?.lastName || ''}`.trim(),
        patientId: visit.patientId?.patientId || '',
        serviceLabel: visit.serviceType || 'consultation',
        procedureType: visit.procedureType,
        amount: visit.consultationFee || 0,
        paymentMethod: visit.consultationPaymentMethod || 'cash',
        paymentDate: visit.consultationPaidAt || new Date().toISOString(),
        cashier: profile?.fullName || 'Cashier',
        branch,
      });
    }
  });

  // Re-hydrate when visit/branch arrive
  if (visit && branch && (!receiptData || receiptData.visitId !== (visit._id || visit.id))) {
    setReceiptData({
      visitId: visit._id || visit.id,
      visitNumber: visit.visitNumber,
      patientName: `${visit.patientId?.firstName || ''} ${visit.patientId?.lastName || ''}`.trim(),
      patientId: visit.patientId?.patientId || '',
      serviceLabel: visit.serviceType || 'consultation',
      procedureType: visit.procedureType,
      amount: visit.consultationFee || 0,
      paymentMethod: visit.consultationPaymentMethod || 'cash',
      paymentDate: visit.consultationPaidAt || new Date().toISOString(),
      cashier: profile?.fullName || 'Cashier',
      branch,
    });
  }

  const handlePrint = async () => {
    if (!receiptData) return;
    setIsPrinting(true);
    try {
      const branchHeader: BranchHeaderData | null = receiptData.branch ? {
        name: receiptData.branch.name || '',
        address: receiptData.branch.address,
        phone: receiptData.branch.phone,
        email: receiptData.branch.email,
        tagline: receiptData.branch.tagline,
        website: receiptData.branch.website,
        operatingHours: receiptData.branch.operatingHours,
        footerText: receiptData.branch.footerText,
      } : null;

      const serviceLabelMap: Record<string, string> = {
        normal_consultation: 'Normal Consultation',
        specialist_consultation: 'Specialist Consultation',
        observation_4h: 'Observation (4 hours)',
        procedure: 'Procedure',
      };

      const bytes = buildVisitReceiptESCPOS({
        visitNumber: receiptData.visitNumber,
        patientName: receiptData.patientName,
        patientId: receiptData.patientId,
        serviceLabel: serviceLabelMap[receiptData.serviceLabel] || receiptData.serviceLabel,
        procedureType: receiptData.procedureType,
        amount: receiptData.amount,
        paymentMethod: receiptData.paymentMethod,
        paymentDate: receiptData.paymentDate,
        cashier: receiptData.cashier,
      }, branchHeader);

      let printed = false;
      let lastError: any = null;

      if (usbPrinterService.isConnected) {
        try {
          await usbPrinterService.print(bytes);
          printed = true;
        } catch (err) {
          lastError = err;
        }
      }

      if (!printed && btPrinterService.isConnected) {
        try {
          await btPrinterService.print(bytes);
          printed = true;
        } catch (err) {
          lastError = err;
        }
      }

      if (!printed && !usbPrinterService.isConnected) {
        try {
          const ok = await usbPrinterService.autoConnect();
          if (ok) {
            await usbPrinterService.print(bytes);
            printed = true;
          }
        } catch (err) {
          lastError = err;
        }
      }

      if (!printed && !btPrinterService.isConnected) {
        try {
          const ok = await btPrinterService.autoConnect();
          if (ok) {
            await btPrinterService.print(bytes);
            printed = true;
          }
        } catch (err) {
          lastError = err;
        }
      }

      if (printed) {
        setPrinted(true);
        toast.success('Visit receipt printed');
      } else {
        toast.error('No printer connected. Connect a USB or Bluetooth thermal printer.');
      }
    } catch (err: any) {
      console.error('Print: final error:', err);
      toast.error(`Print failed: ${err.message}`);
    } finally {
      setIsPrinting(false);
    }
  };

  // Auto-print 2 copies on mount after payment
  useEffect(() => {
    if (!receiptData || autoPrintTriggeredRef.current) return;
    autoPrintTriggeredRef.current = true;
    const timer = setTimeout(async () => {
      await handlePrint();
      // Print second copy after delay
      setTimeout(() => handlePrint(), 1000);
    }, 500);
    return () => clearTimeout(timer);
  }, [receiptData]);

  const formatCurrency = (n: number) => `Le ${n.toLocaleString()}`;

  const serviceLabelDisplay = (label: string) => {
    const map: Record<string, string> = {
      normal_consultation: 'Normal Consultation',
      specialist_consultation: 'Specialist Consultation',
      observation_4h: 'Observation (4 hours)',
      procedure: 'Procedure',
    };
    return map[label] || label;
  };

  return (
    <RoleLayout
      title="Visit receipt"
      subtitle={receiptData ? `${receiptData.visitNumber} · paid` : 'Loading'}
      role="receptionist"
      userName={profile?.fullName}
    >
      <div className="max-w-2xl space-y-4">
        {/* Action bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button onClick={() => navigate(-1)} variant="outline" className="h-10 gap-2">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back
          </Button>
          <Button onClick={handlePrint} disabled={isPrinting || !receiptData} className="h-10 gap-2">
            {isPrinting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : printed ? (
              <Check className="h-4 w-4" aria-hidden />
            ) : (
              <Printer className="h-4 w-4" aria-hidden />
            )}
            {printed ? 'Printed' : 'Print receipt'}
          </Button>
        </div>

        {/* Printable receipt */}
        {receiptData && <style>{thermalPrintStyles}</style>}
        <div ref={receiptRef} className="receipt bg-white p-4 rounded shadow mx-auto" style={{ maxWidth: '58mm' }}>
          {isLoading ? (
            <div className="text-center p-8 text-muted-foreground">
              <Loader2 className="w-6 h-6 mx-auto animate-spin" />
            </div>
          ) : !visitId ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No visit was given. Open the receipt from the patient's visit.</div>
          ) : !visit ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Visit not found. Go back and open it again.</div>
          ) : receiptData ? (
            <>
              {/* Header (branch letterhead) */}
              <div className="header">
                <BranchLetterhead compact branch={receiptData.branch} />
              </div>

              {/* Title */}
              <div className="copy-type">🩺 VISIT FEE</div>

              {/* Visit info */}
              <div className="section">
                <div className="info-row">
                  <span className="info-label">Visit No:</span>
                  <span className="info-value">{receiptData.visitNumber}</span>
                </div>
                <div className="info-row">
                  <span className="info-label">Date:</span>
                  <span className="info-value">{format(new Date(receiptData.paymentDate), 'dd/MM/yyyy HH:mm')}</span>
                </div>
              </div>

              {/* Patient */}
              <div className="section">
                <div className="section-title">PATIENT</div>
                <div className="info-row">
                  <span className="info-label">Name:</span>
                  <span className="info-value">{receiptData.patientName}</span>
                </div>
                <div className="info-row">
                  <span className="info-label">ID:</span>
                  <span className="info-value">{receiptData.patientId}</span>
                </div>
              </div>

              <div className="separator" />

              {/* Service */}
              <div className="section">
                <div className="section-title">SERVICE</div>
                <div className="info-row">
                  <span className="info-label">Type:</span>
                  <span className="info-value">{serviceLabelDisplay(receiptData.serviceLabel)}</span>
                </div>
                {receiptData.procedureType && (
                  <div className="info-row">
                    <span className="info-label">Procedure:</span>
                    <span className="info-value">{receiptData.procedureType}</span>
                  </div>
                )}
              </div>

              <div className="separator" />

              {/* Totals */}
              <div className="section">
                <div className="info-row" style={{ fontWeight: 'bold' }}>
                  <span className="info-label">TOTAL PAID:</span>
                  <span className="info-value">{formatCurrency(receiptData.amount)}</span>
                </div>
                <div className="info-row">
                  <span className="info-label">Method:</span>
                  <span className="info-value">{receiptData.paymentMethod.toUpperCase()}</span>
                </div>
                <div className="info-row">
                  <span className="info-label">Cashier:</span>
                  <span className="info-value">{receiptData.cashier}</span>
                </div>
              </div>

              <div className="separator" />

              {/* Footer */}
              <div className="footer">
                <BranchFooterText branch={receiptData.branch} />
                <div style={{ marginTop: '10px', fontSize: '9px' }}>
                  Computer-generated receipt
                </div>
                <div style={{ fontSize: '9px' }}>
                  Printed: {format(new Date(), 'dd/MM/yyyy HH:mm:ss')}
                </div>
                {receiptData.branch?._id && (
                  <div style={{ fontSize: '9px', marginTop: '4px' }}>
                    Outlet: {receiptData.branch.code}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </RoleLayout>
  );
}
