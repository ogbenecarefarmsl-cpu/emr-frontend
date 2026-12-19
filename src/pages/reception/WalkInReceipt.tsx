import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Panel } from '@/components/dashboard/DashboardKit';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Loader2,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { UserRole } from '@/types/lis';
import { useMyBranch } from '@/hooks/useBranch';
import { usbPrinterService } from '@/services/usbPrinterService';
import { btPrinterService } from '@/services/bluetoothPrinterService';
import { medicationService } from '@/services/medicationService';
import {
  walkInSaleService,
  type WalkInSaleResult,
} from '@/services/walkInSaleService';
import { buildWalkInReceiptESCPOS } from '@/utils/escpos';

interface CartLine {
  productId: string;
  name: string;
  unit: string;
  unitPrice: number;
  stock: number;
  quantity: number;
}

interface CompletedSale {
  sale: WalkInSaleResult;
  lines: CartLine[];
  customerName: string;
  paymentMethod: string;
}

const makeKey = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `walkin-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const formatCurrency = (value: number) => `Le ${Number(value || 0).toLocaleString()}`;

/**
 * Price of one catalogue unit as the server charges it for a walk-in sale
 * (`retailUnitPrice` from GET /medications, same rule as the walk-in service).
 * Falls back to unitPrice only for an older backend that does not send it.
 */
const walkInPrice = (med: any) => Number(med?.retailUnitPrice ?? med?.unitPrice) || 0;

export default function WalkInReceipt() {
  const navigate = useNavigate();
  const { profile, primaryRole } = useAuth();
  const activeRole = (primaryRole === 'pharmacist' || primaryRole === 'admin'
    ? primaryRole
    : 'receptionist') as UserRole;
  const { data: branch } = useMyBranch();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  const [lastSale, setLastSale] = useState<CompletedSale | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printed, setPrinted] = useState(false);

  const { data: medications = [], isLoading } = useQuery({
    queryKey: ['medications', 'walk-in-sale'],
    queryFn: () => medicationService.findAll(),
    staleTime: 60_000,
  });

  const catalog = useMemo(() => {
    return (medications as any[])
      .filter((med) => (med?.isCafSourced || med?.__cafProduct) && med?.isActive !== false)
      .filter((med) => Number(med.stockQuantity) > 0)
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }, [medications]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = term
      ? catalog.filter((med) =>
          [med.name, med.genericName, med.medicationCode, med.strength]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(term)),
        )
      : catalog;
    return list.slice(0, 40);
  }, [catalog, search]);

  const total = useMemo(
    () => cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
    [cart],
  );

  const addProduct = (med: any) => {
    const stock = Number(med.stockQuantity) || 0;
    const unitPrice = walkInPrice(med);
    if (!(unitPrice > 0)) {
      toast.error(`${med.name} has no CAF price. Set a price in CAF first.`);
      return;
    }
    setCart((previous) => {
      const existing = previous.find((line) => line.productId === med._id);
      if (existing) {
        if (existing.quantity >= stock) {
          toast.error(`Only ${stock} ${existing.unit} of ${med.name} available.`);
          return previous;
        }
        return previous.map((line) =>
          line.productId === med._id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [
        ...previous,
        {
          productId: med._id,
          name: med.name,
          unit: med.baseUnit || med.unit || 'unit',
          unitPrice,
          stock,
          quantity: 1,
        },
      ];
    });
  };

  const setLineQuantity = (productId: string, value: number) => {
    setCart((previous) =>
      previous.map((line) =>
        line.productId === productId
          ? { ...line, quantity: Math.min(Math.max(1, Math.floor(value) || 1), line.stock) }
          : line,
      ),
    );
  };

  const removeLine = (productId: string) => {
    setCart((previous) => previous.filter((line) => line.productId !== productId));
  };

  const sendToPrinter = async (bytes: Uint8Array) => {
    let ok = false;
    if (usbPrinterService.isConnected) {
      try {
        await usbPrinterService.print(bytes);
        ok = true;
      } catch {
        // fall through to Bluetooth
      }
    }
    if (!ok && btPrinterService.isConnected) {
      try {
        await btPrinterService.print(bytes);
        ok = true;
      } catch {
        // no-op
      }
    }
    if (!ok && !usbPrinterService.isConnected) {
      try {
        if (await usbPrinterService.autoConnect()) {
          await usbPrinterService.print(bytes);
          ok = true;
        }
      } catch {
        // no-op
      }
    }
    if (!ok && !btPrinterService.isConnected) {
      try {
        if (await btPrinterService.autoConnect()) {
          await btPrinterService.print(bytes);
          ok = true;
        }
      } catch {
        // no-op
      }
    }
    return ok;
  };

  // The receipt prints the SERVER's line totals (what CAF charged), plus an explicit
  // adjustment line when CAF's total differs, so the lines always add up to the total.
  const receiptItems = (sale: WalkInSaleResult, fallbackLines: CartLine[]) => {
    const items = sale.items?.length
      ? sale.items.map((item) => ({
          description: `${item.name} × ${item.quantity} ${item.unit}`,
          amount: Number(item.lineTotal) || 0,
        }))
      : fallbackLines.map((line) => ({
          description: `${line.name} × ${line.quantity} ${line.unit}`,
          amount: line.unitPrice * line.quantity,
        }));
    const linesTotal = items.reduce((sum, item) => sum + item.amount, 0);
    const adjustment = Math.round((Number(sale.total || 0) - linesTotal) * 100) / 100;
    if (Math.abs(adjustment) >= 0.01) {
      items.push({ description: 'Price adjustment (CAF)', amount: adjustment });
    }
    return items;
  };

  const printReceipt = async (
    sale: WalkInSaleResult,
    lines: CartLine[],
    name: string,
    method: string,
  ) => {
    setIsPrinting(true);
    try {
      const bytes = buildWalkInReceiptESCPOS(
        {
          patientName: name || 'Walk-in Customer',
          paymentMethod: method,
          cashier: profile?.fullName || 'Cashier',
          receiptNumber: sale.receiptNumber,
          items: receiptItems(sale, lines),
          total: sale.total,
        },
        branch,
      );
      const ok = await sendToPrinter(bytes);
      setPrinted(ok);
      if (ok) {
        toast.success('Receipt printed');
      } else {
        toast.error('Sale saved, but no printer is connected. Use “Print again”.');
      }
    } catch (error: any) {
      toast.error(`Sale saved, but printing failed: ${error?.message || 'unknown error'}`);
    } finally {
      setIsPrinting(false);
    }
  };

  const completeMutation = useMutation({
    mutationFn: async () => {
      const snapshot = {
        lines: cart,
        customerName: customerName.trim(),
        paymentMethod,
      };
      const sale = await walkInSaleService.create({
        items: cart.map((line) => ({ productId: line.productId, quantity: line.quantity })),
        customerName: snapshot.customerName || undefined,
        paymentMethod,
        idempotencyKey,
      });
      return { sale, ...snapshot };
    },
    onSuccess: async ({ sale, lines, customerName: name, paymentMethod: method }) => {
      setLastSale({ sale, lines, customerName: name, paymentMethod: method });
      setCart([]);
      setCustomerName('');
      setIdempotencyKey(makeKey());
      setPrinted(false);
      queryClient.invalidateQueries({ queryKey: ['medications'] });
      queryClient.invalidateQueries({ queryKey: ['payments'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['payment-stats'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['daily-income'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['revenue'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['tills'], exact: false });
      toast.success(
        sale.receiptNumber
          ? `Sale completed · CAF receipt ${sale.receiptNumber}`
          : 'Sale completed',
      );
      const cartTotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
      if (Math.abs(Number(sale.total || 0) - cartTotal) >= 0.01) {
        toast.warning(`CAF charged ${formatCurrency(sale.total)} (cart showed ${formatCurrency(cartTotal)}). Collect ${formatCurrency(sale.total)}.`);
      }
      await printReceipt(sale, lines, name, method);
    },
    onError: (error: any) => {
      const msg = error?.response?.data?.message;
      toast.error((Array.isArray(msg) ? msg.join(', ') : msg) || 'Walk-in sale failed. Nothing was charged.');
    },
  });

  const canComplete = cart.length > 0 && !completeMutation.isPending;

  return (
    <RoleLayout
      title="Walk-in sale"
      subtitle="Over-the-counter sale. Stock and prices come from the branch CAF catalogue; completing it creates a CAF receipt."
      role={activeRole}
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button onClick={() => navigate(-1)} variant="outline" className="h-10 gap-2">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back
          </Button>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="border-purple-200 bg-purple-50 text-purple-700">
              CAF stock
            </Badge>
            <span>{catalog.length} products on the shelf</span>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
          <Panel title="Products" bodyClassName="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name, brand, code or strength…"
                className="h-10 pl-9"
              />
            </div>

            <div className="max-h-[520px] space-y-1.5 overflow-y-auto pr-1">
              {isLoading && (
                <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading CAF catalogue…
                </div>
              )}
              {!isLoading && filtered.length === 0 && (
                <div className="rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
                  No stocked CAF products match this search.
                </div>
              )}
              {filtered.map((med: any) => {
                const unitPrice = walkInPrice(med);
                const stock = Number(med.stockQuantity) || 0;
                const unit = med.baseUnit || med.unit || 'unit';
                const inCart = cart.find((line) => line.productId === med._id)?.quantity || 0;
                return (
                  <div
                    key={med._id}
                    className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 hover:bg-muted/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{med.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {[med.strength, med.medicationCode].filter(Boolean).join(' · ') || 'CAF product'}
                        {' · '}
                        {stock} {unit} in stock
                        {inCart > 0 ? ` · ${inCart} in cart` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums">
                        {unitPrice > 0 ? formatCurrency(unitPrice) : 'No price'}
                      </span>
                      <Button
                        size="sm"
                        className="h-8 gap-1"
                        onClick={() => addProduct(med)}
                        disabled={unitPrice <= 0}
                      >
                        <Plus className="h-3.5 w-3.5" /> Add
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {!isLoading && catalog.some((med: any) => !(walkInPrice(med) > 0)) && (
              <p className="flex items-start gap-1.5 text-[11px] text-amber-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Some products have no CAF price. They cannot be sold until a price is set in CAF.
              </p>
            )}
          </Panel>

          <div className="space-y-4">
            <Panel
              title="Cart"
              bodyClassName="space-y-3"
              actions={
                cart.length > 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-[11px] text-muted-foreground"
                    onClick={() => setCart([])}
                  >
                    Clear
                  </Button>
                ) : undefined
              }
            >
              {cart.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center">
                  <ShoppingCart className="h-6 w-6 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Add products from the shelf.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {cart.map((line) => (
                    <div key={line.productId} className="rounded-lg border px-3 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{line.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {formatCurrency(line.unitPrice)} / {line.unit}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-critical"
                          onClick={() => removeLine(line.productId)}
                          aria-label={`Remove ${line.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => setLineQuantity(line.productId, line.quantity - 1)}
                            aria-label={`Decrease ${line.name}`}
                          >
                            <Minus className="h-3 w-3" />
                          </Button>
                          <Input
                            type="number"
                            min={1}
                            max={line.stock}
                            value={line.quantity}
                            onChange={(event) =>
                              setLineQuantity(line.productId, Number(event.target.value))
                            }
                            className="h-7 w-14 text-center text-sm"
                            aria-label={`${line.name} quantity`}
                          />
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => setLineQuantity(line.productId, line.quantity + 1)}
                            aria-label={`Increase ${line.name}`}
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                          <span className="ml-1 text-[11px] text-muted-foreground">{line.unit}</span>
                        </div>
                        <span className="text-sm font-semibold tabular-nums">
                          {formatCurrency(line.unitPrice * line.quantity)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-between border-t pt-3 text-sm font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{formatCurrency(total)}</span>
              </div>
            </Panel>

            <Panel title="Payment" bodyClassName="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="walkin-name">Customer name (optional)</Label>
                <Input
                  id="walkin-name"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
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

              <Button
                className="h-11 w-full gap-2"
                onClick={() => completeMutation.mutate()}
                disabled={!canComplete}
              >
                {completeMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {completeMutation.isPending
                  ? 'Charging via CAF…'
                  : `Complete sale · ${formatCurrency(total)}`}
              </Button>
              <p className="text-[11px] text-muted-foreground">
                Completing the sale deducts stock in CAF and issues a CAF receipt. Prices are set by
                the CAF catalogue, not by this screen.
              </p>
            </Panel>

            {lastSale && (
              <Panel title="Last sale" bodyClassName="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">
                      {lastSale.sale.receiptNumber || 'Receipt issued'}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {lastSale.lines.length} line{lastSale.lines.length === 1 ? '' : 's'} ·{' '}
                      {lastSale.paymentMethod.replace('_', ' ')} ·{' '}
                      {formatCurrency(lastSale.sale.total)}
                    </p>
                  </div>
                  <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                    Paid
                  </Badge>
                </div>
                <Button
                  variant="outline"
                  className="h-9 w-full gap-2"
                  onClick={() =>
                    printReceipt(
                      lastSale.sale,
                      lastSale.lines,
                      lastSale.customerName,
                      lastSale.paymentMethod,
                    )
                  }
                  disabled={isPrinting}
                >
                  {isPrinting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Printer className="h-4 w-4" />
                  )}
                  {printed ? 'Print again' : 'Print receipt'}
                </Button>
              </Panel>
            )}
          </div>
        </div>
      </div>
    </RoleLayout>
  );
}
