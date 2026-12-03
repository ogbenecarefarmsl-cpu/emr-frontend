import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useCreateDoctor, useDoctors } from '@/hooks/useDoctors';
import { useUsers } from '@/hooks/useUsers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { Loader2, Plus, Printer, Search, Stethoscope, User } from 'lucide-react';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const NO_LINKED_USER = '__none__';

export default function DoctorsPage() {
  const { profile } = useAuth();
  const { pathname } = useLocation();
  const role = pathname.startsWith('/reception') ? 'receptionist' : 'admin';

  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [facility, setFacility] = useState('');
  const [userId, setUserId] = useState('');

  const { data: doctors = [], isLoading } = useDoctors(search || undefined);
  const { data: users = [] } = useUsers();
  const createDoctor = useCreateDoctor();

  const doctorUsers = users.filter((u: any) =>
    u.user_roles?.some((r: any) => r.role === 'doctor' || r.role === 'specialist')
  );

  const doctorCount = useMemo(() => (Array.isArray(doctors) ? doctors.length : 0), [doctors]);

  const onAddDoctor = async () => {
    if (!name.trim()) {
      toast.error('Doctor name is required');
      return;
    }
    try {
      await createDoctor.mutateAsync({
        fullName: name.trim(),
        phone: phone.trim() || undefined,
        facility: facility.trim() || undefined,
        userId: userId || undefined,
      });
      setName('');
      setPhone('');
      setFacility('');
      setUserId('');
      toast.success('Doctor added');
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to add doctor');
    }
  };

  return (
    <RoleLayout
      title={role === 'receptionist' ? 'Doctor directory' : 'Doctors'}
      subtitle={role === 'receptionist' ? 'Find and register doctors for referrals, reports, and patient routing' : 'Manage referring doctors used in orders and monthly referral reports'}
      role={role as any}
      userName={profile?.fullName}
    >
      <style>{`
        @media print {
          .doctor-directory-no-print { display: none !important; }
          .doctor-directory-print { box-shadow: none !important; border: none !important; }
        }
      `}</style>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="doctor-directory-no-print space-y-3 rounded-lg border bg-card p-4 xl:col-span-1">
          <h2 className="text-sm font-semibold">Add doctor</h2>
          <div className="space-y-1.5">
            <Label htmlFor="doctor-name">Name</Label>
            <Input id="doctor-name" className="h-10" value={name} onChange={(e) => setName(e.target.value)} placeholder="Doctor full name" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="doctor-phone">Phone (optional)</Label>
            <Input id="doctor-phone" className="h-10" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="doctor-facility">Facility (optional)</Label>
            <Input id="doctor-facility" className="h-10" value={facility} onChange={(e) => setFacility(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Linked login user (optional)</Label>
            <Select value={userId || NO_LINKED_USER} onValueChange={(value) => setUserId(value === NO_LINKED_USER ? '' : value)}>
              <SelectTrigger className="h-10">
                <SelectValue placeholder="Select doctor login account" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_LINKED_USER}>None (external or referral only)</SelectItem>
                {doctorUsers.map((u: any) => (
                  <SelectItem key={u.id} value={u.id}>
                    <div className="flex items-center gap-2">
                      <User className="h-3 w-3 text-muted-foreground" />
                      <span>{u.full_name}</span>
                      <span className="text-xs text-muted-foreground">({u.email})</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Linking a user lets that doctor log in and see patients assigned to this doctor from triage.
            </p>
          </div>
          <Button className="h-10 w-full gap-2" onClick={onAddDoctor} disabled={createDoctor.isPending}>
            {createDoctor.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
            Save doctor
          </Button>
        </section>

        <section className="doctor-directory-print rounded-lg border bg-card xl:col-span-2">
          <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              Doctors
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{doctorCount}</span>
            </h2>
            <Button variant="outline" onClick={() => window.print()} className="doctor-directory-no-print h-10 gap-2">
              <Printer className="h-4 w-4" aria-hidden />
              Print
            </Button>
          </header>
          <div className="doctor-directory-no-print border-b p-3">
            <div className="relative w-full sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                className="h-10 pl-9"
                placeholder="Filter by doctor name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Filter doctors"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : doctorCount === 0 ? (
            <EmptyState
              icon={Stethoscope}
              title={search ? 'No matching doctors' : 'No doctors yet'}
              description={search ? 'Try another name.' : 'Add a doctor with the form to use them for referrals and routing.'}
              action={search ? <Button variant="outline" className="h-10" onClick={() => setSearch('')}>Clear filter</Button> : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="bg-muted/50">
                  <tr className="border-b">
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Name</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Phone</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Facility</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Linked user</th>
                  </tr>
                </thead>
                <tbody>
                  {doctors.map((doctor: any) => (
                    <tr key={doctor._id} className="border-b last:border-b-0">
                      <td className="px-4 py-2.5 font-medium">{doctor.fullName}</td>
                      <td className="px-4 py-2.5 tabular-nums">{doctor.phone || '—'}</td>
                      <td className="px-4 py-2.5">{doctor.facility || '—'}</td>
                      <td className="px-4 py-2.5">
                        {doctor.userId ? (
                          <Badge variant="neutral">
                            {users.find((u: any) => u.id === doctor.userId)?.full_name || doctor.userId}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </RoleLayout>
  );
}

