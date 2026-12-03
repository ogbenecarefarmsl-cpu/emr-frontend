import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ListRow, Panel } from '@/components/dashboard/DashboardKit';
import { toast } from 'sonner';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import {
  Calendar, Clock, UserPlus, Search, Loader2, User,
} from 'lucide-react';

export default function AppointmentsPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [form, setForm] = useState({
    patientId: '',
    doctorId: '',
    date: '',
    time: '',
    reason: '',
    notes: '',
  });
  const [patientSearch, setPatientSearch] = useState('');

  const { data: appointments = [], isLoading: appointmentsLoading, isError: appointmentsError, refetch: refetchAppointments } = useQuery({
    queryKey: ['appointments'],
    queryFn: async () => {
      const res = await api.get('/appointments');
      return res.data || [];
    },
    refetchInterval: 30 * 1000,
  });

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => {
      const res = await api.get('/doctors');
      return res.data || [];
    },
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients', 'search', patientSearch],
    queryFn: async () => {
      if (!patientSearch) return [];
      const res = await api.get('/patients/search', { params: { q: patientSearch } });
      return res.data || [];
    },
    enabled: patientSearch.length > 0,
  });

  const { data: todayAppointments = [] } = useQuery({
    queryKey: ['appointments', 'today'],
    queryFn: async () => {
      const res = await api.get('/appointments/today');
      return res.data || [];
    },
    refetchInterval: 30 * 1000,
  });

  const createAppointment = useMutation({
    mutationFn: async (data: any) => {
      const res = await api.post('/appointments', data, {
        params: { userId: profile?._id },
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Appointment booked successfully');
      setShowForm(false);
      setForm({ patientId: '', doctorId: '', date: '', time: '', reason: '', notes: '' });
      setPatientSearch('');
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      queryClient.invalidateQueries({ queryKey: ['appointments', 'today'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Failed to book appointment');
    },
  });

  const checkIn = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.patch(`/appointments/${id}/check-in`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Patient checked in');
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      queryClient.invalidateQueries({ queryKey: ['appointments', 'today'] });
    },
  });

  const filteredAppointments = searchTerm
    ? appointments.filter((a: any) =>
        `${a.patientId?.firstName} ${a.patientId?.lastName}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
        a.appointmentNumber?.toLowerCase().includes(searchTerm.toLowerCase()),
      )
    : appointments;

  const today = new Date().toISOString().split('T')[0];

  return (
    <RoleLayout
      title="Appointments"
      subtitle="Schedule and manage patient appointments"
      role="receptionist"
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 flex-1 sm:max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              placeholder="Filter appointments"
              aria-label="Filter appointments"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-10 pl-9"
            />
          </div>
          <Button className="h-10" variant={showForm ? 'outline' : 'default'} onClick={() => setShowForm(!showForm)}>
            <Calendar className="mr-2 h-4 w-4" aria-hidden />
            {showForm ? 'Cancel' : 'Book appointment'}
          </Button>
        </div>

        {/* Booking form */}
        {showForm && (
          <Panel title="New appointment" icon={UserPlus}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label>Patient *</Label>
                <div className="relative mt-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    placeholder="Search patient"
                    className="h-10 pl-9"
                  />
                </div>
                {patientSearch && patients.length > 0 && (
                  <div className="mt-1 max-h-40 overflow-y-auto rounded-md border">
                    {patients.slice(0, 5).map((p: any) => (
                      <button
                        type="button"
                        key={p._id}
                        className="block w-full border-b px-3 py-2.5 text-left text-sm last:border-b-0 hover:bg-muted/50"
                        onClick={() => {
                          setForm({ ...form, patientId: p._id });
                          setPatientSearch(`${p.firstName} ${p.lastName}`);
                        }}
                      >
                        {p.firstName} {p.lastName} <span className="text-muted-foreground">({p.patientId})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <Label>Doctor *</Label>
                <Select value={form.doctorId} onValueChange={(v) => setForm({ ...form, doctorId: v })}>
                  <SelectTrigger className="mt-1 h-10">
                    <SelectValue placeholder="Select doctor" />
                  </SelectTrigger>
                  <SelectContent>
                    {doctors.map((d: any) => (
                      <SelectItem key={d._id} value={d._id}>{d.fullName}{d.department ? ` — ${d.department}` : ''}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Date *</Label>
                <Input
                  type="date"
                  value={form.date}
                  min={today}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="mt-1 h-10"
                />
              </div>
              <div>
                <Label>Time *</Label>
                <Input
                  type="time"
                  value={form.time}
                  onChange={(e) => setForm({ ...form, time: e.target.value })}
                  className="mt-1 h-10"
                />
              </div>
              <div className="md:col-span-2">
                <Label>Reason</Label>
                <Textarea
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  placeholder="Reason for appointment"
                  className="mt-1"
                  rows={2}
                />
              </div>
              <div className="md:col-span-2">
                <Label>Notes</Label>
                <Textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Additional notes"
                  className="mt-1"
                  rows={2}
                />
              </div>
            </div>
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" className="h-10" onClick={() => setShowForm(false)}>Cancel</Button>
              <Button
                className="h-10"
                onClick={() => createAppointment.mutate(form)}
                disabled={createAppointment.isPending || !form.patientId || !form.doctorId || !form.date || !form.time}
              >
                {createAppointment.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : <Calendar className="mr-2 h-4 w-4" aria-hidden />}
                Book appointment
              </Button>
            </div>
          </Panel>
        )}

        {/* Today's appointments */}
        {todayAppointments.length > 0 && (
          <Panel title="Today's schedule" icon={Clock} count={todayAppointments.length} flush>
            {todayAppointments.map((apt: any) => (
              <ListRow
                key={apt._id}
                leading={
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">
                    <User className="h-4 w-4 text-muted-foreground" aria-hidden />
                  </div>
                }
                title={`${apt.patientId?.firstName ?? ''} ${apt.patientId?.lastName ?? ''}`}
                meta={<span className="tabular-nums">{apt.time} · {apt.doctorId?.fullName} · {apt.reason || 'No reason given'}</span>}
                trailing={
                  <>
                    <Badge variant={apt.status === 'checked_in' ? 'success' : 'neutral'} className="capitalize">
                      {apt.status.replace('_', ' ')}
                    </Badge>
                    {apt.status === 'scheduled' && (
                      <Button size="sm" className="h-10" onClick={() => checkIn.mutate(apt._id)}>
                        Check in
                      </Button>
                    )}
                  </>
                }
              />
            ))}
          </Panel>
        )}

        {/* All appointments */}
        <Panel title="All appointments" flush>
          {appointmentsLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : appointmentsError ? (
            <EmptyState
              title="Appointments could not load"
              description="Check the connection, then try again."
              action={<Button variant="outline" className="h-10" onClick={() => refetchAppointments()}>Try again</Button>}
            />
          ) : filteredAppointments.length > 0 ? filteredAppointments.slice(0, 20).map((apt: any) => (
            <ListRow
              key={apt._id}
              title={`${apt.patientId?.firstName ?? ''} ${apt.patientId?.lastName ?? ''}`}
              meta={<span className="tabular-nums">{apt.appointmentNumber} · {new Date(apt.date).toLocaleDateString()} {apt.time} · {apt.doctorId?.fullName}</span>}
              trailing={
                <Badge
                  variant={apt.status === 'completed' ? 'success' : apt.status === 'cancelled' ? 'critical' : apt.status === 'checked_in' ? 'info' : 'neutral'}
                  className="capitalize"
                >
                  {apt.status.replace('_', ' ')}
                </Badge>
              }
            />
          )) : (
            <EmptyState
              icon={Calendar}
              title={searchTerm ? 'No appointments match this filter' : 'No appointments yet'}
              description={searchTerm ? 'Clear the filter to see all appointments.' : 'Book an appointment to see it here.'}
              action={!searchTerm && !showForm ? <Button className="h-10" onClick={() => setShowForm(true)}>Book appointment</Button> : undefined}
            />
          )}
        </Panel>
      </div>
    </RoleLayout>
  );
}
