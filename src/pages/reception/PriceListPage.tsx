import { useState, useMemo } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useActiveTests } from '@/hooks/useTestCatalog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2, Search, Printer, X } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { EscPosBuilder, LINE_WIDTH, buildBranchHeaderESCPOS, FALLBACK_BRANCH } from '@/utils/escpos';
import { usbPrinterService } from '@/services/usbPrinterService';
import { thermalPrintStyles } from '@/components/receipts/ThermalReceipt';
import { BranchLetterhead, BranchFooterText } from '@/components/receipts/BranchLetterhead';
import { useMyBranch } from '@/hooks/useBranch';
import { cn } from '@/lib/utils';
import { LIS_LOGO_URL } from '@/lib/branding';

function padLine(label: string, value: string, width = LINE_WIDTH): string {
  const spaces = width - label.length - value.length;
  return spaces > 0 ? label + ' '.repeat(spaces) + value : `${label} ${value}`;
}

function formatCurrency(n: number): string {
  return `Le ${n.toLocaleString('en-US')}`;
}

export default function PriceListPage() {
  const { profile, primaryRole } = useAuth();
  const { data: branch } = useMyBranch();
  const currentRole = primaryRole === 'admin' ? 'admin' : 'receptionist';
  const { data: tests, isLoading } = useActiveTests();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isPrinting, setIsPrinting] = useState(false);

  const allTests = useMemo(() => (Array.isArray(tests) ? tests : []) as any[], [tests]);

  const groupedTests = useMemo(() => {
    const filtered = allTests.filter(t => {
      if (!searchTerm) return true;
      const s = searchTerm.toLowerCase();
      return (
        t.name?.toLowerCase().includes(s) ||
        t.code?.toLowerCase().includes(s) ||
        t.category?.toLowerCase().includes(s)
      );
    });
    return filtered.reduce<Record<string, any[]>>((acc, t) => {
      const cat = t.category || 'Other';
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(t);
      return acc;
    }, {});
  }, [allTests, searchTerm]);

  const allFilteredIds = useMemo(
    () => Object.values(groupedTests).flat().map((t: any) => t.id || t._id),
    [groupedTests]
  );
  const allSelected = allFilteredIds.length > 0 && allFilteredIds.every(id => selectedIds.has(id));

  const selectedTests = useMemo(
    () => allTests.filter((t: any) => selectedIds.has(t.id || t._id)),
    [allTests, selectedIds]
  );
  const selectedTotal = useMemo(
    () => selectedTests.reduce((sum: number, t: any) => sum + (t.price || 0), 0),
    [selectedTests]
  );

  function toggleTest(id: string) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); } else { next.add(id); }
      return next;
    });
  }

  function toggleAll() {
    if (allSelected) {
      setSelectedIds(prev => { const next = new Set(prev); allFilteredIds.forEach(id => next.delete(id)); return next; });
    } else {
      setSelectedIds(prev => { const next = new Set(prev); allFilteredIds.forEach(id => next.add(id)); return next; });
    }
  }

  const itemsToPrint = selectedTests.length > 0 ? selectedTests : allTests;

  async function printESCPOS(items: any[]) {
    const grouped = items.reduce<Record<string, any[]>>((acc, t) => {
      const cat = t.category || 'Other';
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(t);
      return acc;
    }, {});

    const b = new EscPosBuilder();
    buildBranchHeaderESCPOS(b, branch);
    b.separator('=');
    b.bold(true).line(selectedTests.length > 0 ? 'SELECTED TESTS — QUOTATION' : 'FULL PRICE LIST').bold(false);
    b.line(format(new Date(), 'dd/MM/yyyy HH:mm'));
    b.separator('=');
    b.align('left');

    for (const [cat, catItems] of Object.entries(grouped).sort(([a], [bb]) => a.localeCompare(bb))) {
      b.bold(true).line(cat.toUpperCase()).bold(false);
      b.separator('-');
      for (const t of catItems) {
        const name = t.name.length > 22 ? t.name.slice(0, 20) + '..' : t.name;
        b.line(padLine(`${t.code}  ${name}`, formatCurrency(t.price || 0)));
      }
      b.line('');
    }

    if (selectedTests.length > 0) {
      b.separator('=');
      b.bold(true).line(padLine('TOTAL:', formatCurrency(selectedTotal))).bold(false);
    }

    b.separator('=');
    b.align('center');
    b.line('Prices subject to change');
    b.line('Thank you for choosing us!');
    b.feed(3);
    b.cut();

    await usbPrinterService.print(b.build());
  }

  function printBrowser(items: any[]) {
    const grouped = items.reduce<Record<string, any[]>>((acc, t) => {
      const cat = t.category || 'Other';
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(t);
      return acc;
    }, {});

    const rows = Object.entries(grouped)
      .sort(([a], [bb]) => a.localeCompare(bb))
      .map(([cat, catItems]) => `
        <div class="section">
          <div class="section-title">${cat}</div>
          ${catItems.map(t => `
            <div class="item-row">
              <div class="item-name">
                <span style="font-weight:bold">${t.code}</span>
                <span style="font-size:10px;margin-left:4px">${t.name}</span>
              </div>
              <div class="item-price">${formatCurrency(t.price || 0)}</div>
            </div>`).join('')}
        </div>`).join('');

    const totalRow = selectedTests.length > 0
      ? `<div class="total-row grand-total" style="margin-top:8px"><span>TOTAL:</span><span>${formatCurrency(selectedTotal)}</span></div>`
      : '';

    const br = { ...(branch || FALLBACK_BRANCH), logoUrl: LIS_LOGO_URL };
    const headerLines = [
      br.logoUrl ? `<img class="logo-image" src="${br.logoUrl}" alt="Logo" />` : '<div class="logo">🏥</div>',
      `<div class="company-name">${(br.name || '').toUpperCase()}</div>`,
      br.tagline ? `<div class="company-tagline">${br.tagline}</div>` : '',
      br.address ? `<div class="company-info">${br.address}</div>` : '',
      br.phone ? `<div class="company-info">Tel: ${br.phone}</div>` : '',
      br.email ? `<div class="company-info">${br.email}</div>` : '',
      br.website ? `<div class="company-info">${br.website}</div>` : '',
      br.operatingHours ? `<div class="company-info company-info-muted">${br.operatingHours}</div>` : '',
    ].filter(Boolean).join('\n          ');

    const html = `<html><head><title>Price List</title><style>
      ${thermalPrintStyles}
      .item-row{display:flex;justify-content:space-between;margin:4px 0;font-size:11px}
      .item-name{flex:1;padding-right:8px}
      .item-price{white-space:nowrap;font-weight:bold}
    </style></head><body>
      <div class="receipt">
        <div class="header branch-letterhead">
          ${headerLines}
        </div>
        <div class="copy-type">${selectedTests.length > 0 ? 'SELECTED TESTS — QUOTATION' : 'FULL PRICE LIST'}</div>
        <div class="company-info" style="text-align:center;margin-bottom:8px">${format(new Date(), 'dd/MM/yyyy HH:mm')}</div>
        ${rows}
        ${totalRow}
        <div class="footer" style="margin-top:12px">
          <div>${br.footerText || 'Prices subject to change'}</div>
        </div>
      </div>
    </body></html>`;

    const w = window.open('', '', 'width=320,height=700');
    if (!w) { toast.error('Popup blocked — allow popups and retry'); return; }
    w.document.write(html);
    w.document.close();
    setTimeout(() => { w.print(); setTimeout(() => w.close(), 500); }, 300);
  }

  async function handlePrint() {
    if (itemsToPrint.length === 0) { toast.error('No tests to print'); return; }
    setIsPrinting(true);
    try {
      if (!usbPrinterService.isConnected) await usbPrinterService.autoConnect();
      if (usbPrinterService.isConnected) {
        await printESCPOS(itemsToPrint);
        toast.success('Price list sent to printer');
      } else {
        printBrowser(itemsToPrint);
      }
    } catch {
      printBrowser(itemsToPrint);
    } finally {
      setIsPrinting(false);
    }
  }

  return (
    <RoleLayout
      title="Price list"
      subtitle="Select tests to quote prices and print"
      role={currentRole as any}
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 flex-1 basis-full sm:basis-auto sm:max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              placeholder="Filter by name, code or category"
              aria-label="Filter tests"
              className="h-10 pl-10"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex h-10 items-center gap-2">
            <Checkbox id="select-all" checked={allSelected} onCheckedChange={toggleAll} />
            <label htmlFor="select-all" className="cursor-pointer select-none text-sm">Select all</label>
          </div>
          {selectedIds.size > 0 && (
            <Button variant="ghost" className="h-10 gap-1 text-muted-foreground" onClick={() => setSelectedIds(new Set())}>
              <X className="h-4 w-4" aria-hidden />
              Clear {selectedIds.size} selected
            </Button>
          )}
          <Button className="h-10 sm:ml-auto" onClick={handlePrint} disabled={isPrinting}>
            {isPrinting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Printer className="mr-2 h-4 w-4" aria-hidden />}
            {selectedIds.size > 0 ? `Print selected (${selectedIds.size})` : 'Print all'}
          </Button>
        </div>

        {/* Running total */}
        {selectedIds.size > 0 && (
          <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-3">
            <span className="text-sm text-muted-foreground tabular-nums">
              {selectedIds.size} test{selectedIds.size !== 1 ? 's' : ''} selected
            </span>
            <span className="text-xl font-semibold tabular-nums">{formatCurrency(selectedTotal)}</span>
          </div>
        )}

        {/* Test list */}
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : (
          <div className="space-y-4">
            {Object.entries(groupedTests)
              .sort(([a], [bb]) => a.localeCompare(bb))
              .map(([category, items]) => (
                <Panel
                  key={category}
                  title={category}
                  count={items.length}
                  flush
                >
                  <div className="divide-y">
                    {items.map((t: any) => {
                      const id = t.id || t._id;
                      const checked = selectedIds.has(id);
                      return (
                        <div
                          key={id}
                          className={cn(
                            'flex min-h-12 cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50',
                            checked && 'bg-accent'
                          )}
                          onClick={() => toggleTest(id)}
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleTest(id)}
                            onClick={e => e.stopPropagation()}
                            aria-label={`Select ${t.name}`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                                {t.code}
                              </span>
                              <span className="truncate text-sm font-medium">{t.name}</span>
                            </div>
                            {t.sampleType && (
                              <p className="mt-0.5 text-xs text-muted-foreground">{t.sampleType}</p>
                            )}
                          </div>
                          <span className="whitespace-nowrap text-right text-sm font-semibold tabular-nums">
                            {formatCurrency(t.price || 0)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </Panel>
              ))}
            {Object.keys(groupedTests).length === 0 && (
              <section className="rounded-lg border bg-card">
                <EmptyState
                  icon={Search}
                  title={searchTerm ? 'No tests match this filter' : 'No tests in the price list'}
                  description={searchTerm ? 'Try another name, code or category.' : 'Active tests from the test catalogue show up here.'}
                  action={searchTerm ? <Button variant="outline" className="h-10" onClick={() => setSearchTerm('')}>Clear filter</Button> : undefined}
                />
              </section>
            )}
          </div>
        )}
      </div>
    </RoleLayout>
  );
}
