import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Panel } from '@/components/dashboard/DashboardKit';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Printer, Check, ArrowLeft, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { useAuth } from '@/context/AuthContext';
import { UserRole } from '@/types/lis';
import { useMyBranch } from '@/hooks/useBranch';
import { usbPrinterService } from '@/services/usbPrinterService';
import { btPrinterService } from '@/services/bluetoothPrinterService';
import { buildWalkInReceiptESCPOS } from '@/utils/escpos';

interface WalkInItem {
  description: string;
  amount: number;
}

export default function WalkInReceipt() {
  const navigate = useNavigate();
  const { profile, primaryRole } = useAuth();
  const activeRole = (primaryRole === 'pharmacist' || primaryRole === 'admin' ? primaryRole : 'receptionist') as UserRole;
  const { data: branch } = useMyBranch();
  const [isPrinting, setIsPrinting] = useState(false);
  const [printed, setPrinted] = useState(false);

  const [patientName, setPatientName] = useState('Walk-in Customer');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [items, setItems] = useState<WalkInItem[]>([
    { description: '', amount: 0 },
  ]);

  const total = items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
  const canPrint = items.some((it) => it.description.trim() && Number(it.amount) > 0);

  const addItem = () => setItems([...items, { description: '', amount: 0 }]);
  const removeItem = (idx: number) => setItems(items.filter((_, i) => i !== idx));
  const updateItem = (idx: number, field: 'description' | 'amount', value: any) => {
    setItems(items.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  };

  const handlePrint = async () => {
    if (!canPrint) return;
    setIsPrinting(true);
    try {
      const validItems = items.filter(it => it.description.trim() && Number(it.amount) > 0);
      const bytes = buildWalkInReceiptESCPOS(
        {
          patientName: patientName || 'Walk-in',
          paymentMethod,
          cashier: profile?.fullName || 'Cashier',
          items: validItems.map(it => ({ description: it.description, amount: Number(it.amount) })),
          total,
        },
        branch
      );

      let printed = false;
      if (usbPrinterService.isConnected) {
        try { await usbPrinterService.print(bytes); printed = true; } catch {}
      }
      if (!printed && btPrinterService.isConnected) {
        try { await btPrinterService.print(bytes); printed = true; } catch {}
      }
      if (!printed && !usbPrinterService.isConnected) {
        try { if (await usbPrinterService.autoConnect()) { await usbPrinterService.print(bytes); printed = true; } } catch {}
      }
      if (!printed && !btPrinterService.isConnected) {
        try { if (await btPrinterService.autoConnect()) { await btPrinterService.print(bytes); printed = true; } } catch {}
      }

      if (printed) {
        setPrinted(true);
        toast.success('Walk-in receipt printed');
      } else {
        toast.error('No printer connected. Connect a USB or Bluetooth thermal printer.');
      }
    } catch (err: any) {
      toast.error(`Print failed: ${err.message}`);
    } finally {
      setIsPrinting(false);
    }
  };

  const formatCurrency = (n: number) => `Le ${n.toLocaleString()}`;

  return (
    <RoleLayout
      title="Walk-in receipt"
      subtitle="Print a receipt for over-the-counter sales. No patient file needed."
      role={activeRole}
      userName={profile?.fullName}
    >
      <div className="max-w-3xl space-y-4">
        {/* Action bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button onClick={() => navigate(-1)} variant="outline" className="h-10 gap-2">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back
          </Button>
          <Button onClick={handlePrint} disabled={isPrinting || !canPrint} className="h-10 gap-2">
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

        <Panel title="Walk-in details" bodyClassName="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="walkin-name">Customer name</Label>
              <Input
                id="walkin-name"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Walk-in Customer"
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="walkin-method">Payment method</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger id="walkin-method" className="h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="orange_money">Orange Money</SelectItem>
                  <SelectItem value="afrimoney">Afrimoney</SelectItem>
                  <SelectItem value="qmoney">QMoney</SelectItem>
                  <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Items</Label>
              <Button variant="outline" onClick={addItem} className="h-10 gap-1.5">
                <Plus className="h-4 w-4" aria-hidden /> Add row
              </Button>
            </div>
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input
                  placeholder="Description, e.g. wound dressing"
                  value={item.description}
                  onChange={(e) => updateItem(idx, 'description', e.target.value)}
                  className="h-10 min-w-0 flex-1"
                  aria-label={`Item ${idx + 1} description`}
                />
                <Input
                  type="number"
                  placeholder="0"
                  min={0}
                  value={item.amount || ''}
                  onChange={(e) => updateItem(idx, 'amount', Number(e.target.value) || 0)}
                  className="h-10 w-24 text-right tabular-nums sm:w-32"
                  aria-label={`Item ${idx + 1} amount`}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => removeItem(idx)}
                  disabled={items.length === 1}
                  className="h-10 w-10 shrink-0 text-muted-foreground hover:text-critical"
                  aria-label={`Remove item ${idx + 1}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <div className="flex justify-between border-t pt-3 text-sm font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatCurrency(total)}</span>
            </div>
          </div>
        </Panel>
      </div>
    </RoleLayout>
  );
}
