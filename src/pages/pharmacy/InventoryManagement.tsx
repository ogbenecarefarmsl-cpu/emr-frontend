import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { medicationService } from '@/services/medicationService';
import { useAuth } from '@/context/AuthContext';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { UserRole } from '@/types/lis';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Loader2, Search, AlertTriangle, Package, PlugZap, RefreshCw, Settings, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function InventoryManagement() {
  const { profile, primaryRole } = useAuth();
  const activeRole = (primaryRole === 'admin' || primaryRole === 'receptionist' ? primaryRole : 'pharmacist') as UserRole;
  const isAdmin = primaryRole === 'admin';
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');

  const { data: rawMedications = [], isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['medications', 'caf-inventory'],
    queryFn: () => medicationService.findAll(),
    staleTime: 30 * 1000,
  });

  // Active items only, one row per product: a local copy of a CAF product (same
  // cafProductId or name) is not listed or counted twice. CAF entries come first.
  const medications = useMemo(() => {
    const seen = new Set<string>();
    const out: any[] = [];
    for (const m of rawMedications as any[]) {
      if (m?.isActive === false) continue;
      const keys = [m.cafProductId, m.isCafSourced || m.__cafProduct ? m._id : null, String(m.name || '').toLowerCase().trim()]
        .filter(Boolean)
        .map(String);
      if (keys.some((k) => seen.has(k))) continue;
      keys.forEach((k) => seen.add(k));
      out.push(m);
    }
    return out;
  }, [rawMedications]);

  const { data: cafStatus } = useQuery({
    queryKey: ['medications', 'my-caf-status'],
    queryFn: () => medicationService.getMyCafStatus(),
    staleTime: 60 * 1000,
  });

  const cafCount = useMemo(
    () => medications.filter((m: any) => m.__cafProduct || m.isCafSourced).length,
    [medications],
  );

  const lowStock = useMemo(
    () =>
      medications.filter((m: any) => {
        const stock = Number(m.stockQuantity ?? 0);
        const threshold = typeof m.reorderLevel === 'number' && m.reorderLevel > 0 ? m.reorderLevel : 10;
        return stock > 0 && stock <= threshold;
      }),
    [medications],
  );

  const outOfStock = useMemo(
    () => medications.filter((m: any) => Number(m.stockQuantity ?? 0) <= 0),
    [medications],
  );

  const filtered = useMemo(() => {
    let base = medications;
    if (stockFilter === 'low') {
      base = lowStock;
    } else if (stockFilter === 'out') {
      base = outOfStock;
    }
    if (!searchTerm.trim()) return base;
    const q = searchTerm.toLowerCase();
    return base.filter(
      (m: any) =>
        m.name?.toLowerCase().includes(q) ||
        m.genericName?.toLowerCase().includes(q) ||
        m.medicationCode?.toLowerCase().includes(q),
    );
  }, [medications, lowStock, outOfStock, stockFilter, searchTerm]);

  return (
    <RoleLayout
      title="CAF Pharmacy Catalog & Live Stock"
      subtitle="Live medication catalog, pack sizes, and branch stock synced from your CAF tenant"
      role={activeRole}
      userName={profile?.fullName}
    >
      {/* CAF Source of Truth Banner */}
      <div
        className={cn(
          'rounded-xl border p-4 mb-5 flex flex-wrap items-center justify-between gap-3',
          cafStatus?.cafConfigured === false || cafStatus?.cafConnected === false || cafStatus?.userBranchMismatch || (cafStatus?.cafConfigured && cafCount === 0)
            ? 'bg-amber-50 border-amber-200 text-amber-950'
            : 'bg-purple-50/60 border-purple-200 text-slate-900',
        )}
      >
        <div className="flex items-start gap-3">
          <PlugZap className={cn('w-5 h-5 shrink-0 mt-0.5', cafStatus?.cafConfigured === false || cafStatus?.cafConnected === false || cafCount === 0 ? 'text-amber-600' : 'text-purple-700')} />
          <div>
            <p className="text-sm font-semibold">
              {cafStatus?.cafConfigured === false
                ? 'CAF Tenant Connection Needed for This Branch'
                : cafStatus?.cafConnected === false
                  ? 'CAF Connection Error — Check Branch Credentials'
                  : cafStatus?.userBranchMismatch
                    ? 'CAF Branch Mismatch Detected'
                    : cafCount === 0
                      ? `CAF Connected — 0 Products in CAF Branch ${cafStatus?.cafBranchId || ''}`
                      : `Synced with CAF Pharmacy Tenant (${cafCount} CAF SKUs loaded)`}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {cafStatus?.hint || 'Stock receipts, supplier purchasing, batches, and price updates are managed directly inside CAF. Dispensing a prescription in EMR automatically deducts stock in CAF.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => refetch()} className="gap-1.5 text-xs">
            <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            Refresh CAF Stock
          </Button>
          {isAdmin && (
            <Link to="/admin/branches">
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <Settings className="w-3.5 h-3.5" />
                Branch CAF API
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Interactive Metric Filter Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        <button
          type="button"
          onClick={() => setStockFilter('all')}
          className={cn(
            'bg-card border rounded-xl px-4 py-3 text-left transition-all',
            stockFilter === 'all' && 'ring-2 ring-primary/30 border-primary',
          )}
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Total Catalog SKUs</p>
              <p className="text-2xl font-bold mt-0.5">{medications.length}</p>
            </div>
            <Package className="w-5 h-5 text-primary" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter(stockFilter === 'low' ? 'all' : 'low')}
          className={cn(
            'bg-card border rounded-xl px-4 py-3 text-left transition-all',
            stockFilter === 'low' && 'ring-2 ring-amber-400 border-amber-400',
          )}
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">At or below reorder level (10 if not set)</p>
              <p className={cn('text-2xl font-bold mt-0.5', lowStock.length > 0 && 'text-amber-600')}>
                {lowStock.length}
              </p>
            </div>
            <AlertTriangle className={cn('w-5 h-5', lowStock.length > 0 ? 'text-amber-500' : 'text-muted-foreground')} />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter(stockFilter === 'out' ? 'all' : 'out')}
          className={cn(
            'bg-card border rounded-xl px-4 py-3 text-left transition-all',
            stockFilter === 'out' && 'ring-2 ring-red-400 border-red-400',
          )}
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Out of Stock (0 in CAF)</p>
              <p className={cn('text-2xl font-bold mt-0.5', outOfStock.length > 0 && 'text-red-600')}>
                {outOfStock.length}
              </p>
            </div>
            <XCircle className={cn('w-5 h-5', outOfStock.length > 0 ? 'text-red-500' : 'text-muted-foreground')} />
          </div>
        </button>
      </div>

      {/* Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search CAF drugs by name, brand, or SKU..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        {stockFilter !== 'all' && (
          <Button variant="ghost" size="sm" onClick={() => setStockFilter('all')} className="text-xs">
            Clear filter ({stockFilter === 'low' ? 'Low stock' : 'Out of stock'})
          </Button>
        )}
      </div>

      {/* Medications table */}
      <div className="bg-card border rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-center justify-between">
          <h3 className="font-semibold text-sm">Medication &amp; Pack Availability</h3>
          <span className="text-xs text-muted-foreground">{filtered.length} item{filtered.length === 1 ? '' : 's'}</span>
        </div>
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <AlertTriangle className="w-5 h-5 text-amber-600" />
            <p>
              Could not load stock:{' '}
              {(error as any)?.response?.data?.message || (error as any)?.message || 'check the connection'}
            </p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Medication</TableHead>
                <TableHead>Source / SKU</TableHead>
                <TableHead>Pack Configurations</TableHead>
                <TableHead className="text-right">Available Stock</TableHead>
                <TableHead className="text-right">Unit Price</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground text-sm">
                    {searchTerm ? 'No CAF medications match your search' : 'No medications returned from CAF tenant'}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((m: any) => {
                  const stock = Number(m.stockQuantity ?? 0);
                  const threshold = typeof m.reorderLevel === 'number' && m.reorderLevel > 0 ? m.reorderLevel : 10;
                  const isOut = stock <= 0;
                  const isLow = !isOut && stock <= threshold;
                  const isCaf = Boolean(m.__cafProduct || m.isCafSourced);
                  const packs = Array.isArray(m.packSizes) ? m.packSizes : [];

                  return (
                    <TableRow key={m._id}>
                      <TableCell>
                        <p className="font-medium text-sm">{m.name}</p>
                        {m.genericName && <p className="text-xs text-muted-foreground">{m.genericName}</p>}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px]',
                              isCaf ? 'border-purple-200 bg-purple-50 text-purple-700' : 'text-slate-600',
                            )}
                          >
                            {isCaf ? 'CAF' : 'Local'}
                          </Badge>
                          <span className="font-mono text-muted-foreground">{m.medicationCode || '—'}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {packs.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {packs.map((p: any, idx: number) => (
                              <span key={idx} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">
                                {p.name || 'Pack'} ({p.unitsPerPack || p.quantityPerPack || 1}) · Le {Number(p.sellingPrice || 0).toLocaleString()}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">{m.dosageForm || m.unit || 'Single unit'}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant={isOut ? 'destructive' : 'outline'}
                          className={cn(
                            isLow && 'border-amber-300 bg-amber-50 text-amber-800',
                            !isOut && !isLow && 'border-emerald-200 bg-emerald-50 text-emerald-800',
                          )}
                        >
                          {stock} {m.unit || m.baseUnit || 'units'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-sm font-medium">
                        Le {Number(m.unitPrice || 0).toLocaleString()}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        )}
      </div>
    </RoleLayout>
  );
}
