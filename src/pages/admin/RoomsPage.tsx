import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { roomsAPI } from '@/services/api';
import { apiErrorMessage } from '@/lib/apiError';
import { EmptyState, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { LoadError } from '@/components/dashboard/LoadError';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Loader2, Pencil, Plus, DoorOpen, Trash2, Wrench, CheckCircle, XCircle } from 'lucide-react';
import { format } from 'date-fns';

interface Room {
  _id: string;
  name: string;
  roomType: string;
  status: 'available' | 'occupied' | 'maintenance' | 'reserved';
  capacity?: number;
  floor?: string;
  notes?: string;
  updatedAt?: string;
}

const ROOM_TYPES = [
  { value: 'consultation', label: 'Consultation' },
  { value: 'treatment', label: 'Treatment' },
  { value: 'procedure', label: 'Procedure' },
  { value: 'emergency', label: 'Emergency' },
  { value: 'observation', label: 'Observation' },
  { value: 'triage', label: 'Triage' },
];

const STATUS: Record<Room['status'], { label: string; variant: 'success' | 'info' | 'warning' | 'neutral' }> = {
  available: { label: 'Available', variant: 'success' },
  occupied: { label: 'Occupied', variant: 'info' },
  maintenance: { label: 'Maintenance', variant: 'warning' },
  reserved: { label: 'Reserved', variant: 'neutral' },
};

const EMPTY_FORM = { name: '', roomType: 'consultation', floor: '', capacity: '1', notes: '' };

export default function RoomsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Room | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<Room | null>(null);

  const roomsQuery = useQuery<Room[]>({
    queryKey: ['rooms', 'admin-list'],
    queryFn: async () => {
      const data = await roomsAPI.getAll();
      return Array.isArray(data) ? data : [];
    },
  });
  const rooms = roomsQuery.data ?? [];
  const visibleRooms = rooms.filter(
    (r) => (filterType === 'all' || r.roomType === filterType) && (filterStatus === 'all' || r.status === filterStatus),
  );
  const countOf = (status: Room['status']) => rooms.filter((r) => r.status === status).length;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['rooms'] });

  const saveMutation = useMutation({
    mutationFn: ({ id, data }: { id?: string; data: Record<string, unknown> }) =>
      id ? roomsAPI.update(id, data) : roomsAPI.create(data),
    onSuccess: (_room, { id }) => {
      refresh();
      toast.success(id ? 'Room updated' : 'Room added');
      setFormOpen(false);
    },
    onError: (e, { id }) => toast.error(apiErrorMessage(e, id ? 'Failed to update room' : 'Failed to add room')),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'available' | 'maintenance' }) => roomsAPI.update(id, { status }),
    onSuccess: (_room, { status }) => {
      refresh();
      toast.success(status === 'maintenance' ? 'Room set to maintenance' : 'Room is available');
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Failed to change room status')),
  });

  const releaseMutation = useMutation({
    mutationFn: (id: string) => roomsAPI.releaseRoom(id),
    onSuccess: () => {
      refresh();
      toast.success('Room released');
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Failed to release room')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => roomsAPI.delete(id),
    onSuccess: () => {
      refresh();
      toast.success('Room deleted');
      setDeleteTarget(null);
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Failed to delete room')),
  });

  const seedMutation = useMutation({
    mutationFn: () => roomsAPI.seed(),
    onSuccess: (data) => {
      refresh();
      toast.success(data?.message || 'Standard rooms added');
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Failed to add standard rooms')),
  });

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (room: Room) => {
    setEditing(room);
    setForm({
      name: room.name,
      roomType: room.roomType,
      floor: room.floor || '',
      capacity: String(room.capacity || 1),
      notes: room.notes || '',
    });
    setFormOpen(true);
  };

  const handleSave = () => {
    if (!form.name.trim()) { toast.error('Room name is required'); return; }
    const capacity = Number(form.capacity);
    if (!Number.isInteger(capacity) || capacity < 1) { toast.error('Capacity must be 1 or more'); return; }
    saveMutation.mutate({
      id: editing?._id,
      data: {
        name: form.name.trim(),
        roomType: form.roomType,
        floor: form.floor.trim(),
        capacity,
        notes: form.notes.trim(),
      },
    });
  };

  return (
    <RoleLayout title="Rooms" subtitle="Consultation, treatment and other clinic rooms" role="admin" userName={profile?.fullName}>
      <div className="space-y-4">
        {roomsQuery.isSuccess && (
          <StatGrid>
            <StatTile label="All rooms" value={rooms.length} icon={DoorOpen} />
            <StatTile label="Available" value={countOf('available')} />
            <StatTile label="Occupied" value={countOf('occupied')} />
            <StatTile label="Maintenance" value={countOf('maintenance')} />
          </StatGrid>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="h-10 w-full sm:w-44" aria-label="Room type"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {ROOM_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="h-10 w-full sm:w-44" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {Object.entries(STATUS).map(([value, s]) => <SelectItem key={value} value={value}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button className="h-10 gap-2 sm:ml-auto" onClick={openAdd}>
            <Plus className="h-4 w-4" aria-hidden /> Add room
          </Button>
        </div>

        {roomsQuery.isLoading ? (
          <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading rooms" /></div>
        ) : roomsQuery.isError ? (
          <section className="rounded-lg border bg-card">
            <LoadError title="Could not load rooms" error={roomsQuery.error} onRetry={() => roomsQuery.refetch()} />
          </section>
        ) : visibleRooms.length === 0 ? (
          <section className="rounded-lg border bg-card">
            {rooms.length === 0 ? (
              // The server only adds the standard set to a branch that has no rooms.
              <EmptyState
                icon={DoorOpen}
                title="No rooms yet"
                description="Add rooms one by one, or start with a standard set of 10 clinic rooms you can edit."
                action={
                  <Button variant="outline" className="h-10" onClick={() => seedMutation.mutate()} disabled={seedMutation.isPending}>
                    {seedMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    Add standard rooms
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={DoorOpen}
                title="No rooms match these filters"
                action={<Button variant="outline" className="h-10" onClick={() => { setFilterType('all'); setFilterStatus('all'); }}>Clear filters</Button>}
              />
            )}
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {visibleRooms.map((room) => {
              const occupied = room.status === 'occupied';
              const status = STATUS[room.status];
              return (
                <div key={room._id} className="rounded-lg border bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold">{room.name}</h3>
                      <p className="text-xs text-muted-foreground">
                        {ROOM_TYPES.find((t) => t.value === room.roomType)?.label || room.roomType}
                        {room.floor ? ` · Floor ${room.floor}` : ''} · Capacity {room.capacity || 1}
                      </p>
                    </div>
                    <Badge variant={status?.variant || 'neutral'}>{status?.label || room.status}</Badge>
                  </div>
                  {room.notes && <p className="mt-2 text-xs text-muted-foreground">{room.notes}</p>}
                  <p className="mt-2 text-xs text-muted-foreground">
                    Updated {room.updatedAt ? format(new Date(room.updatedAt), 'MMM dd, yyyy') : '-'}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1 border-t pt-2">
                    {occupied ? (
                      <Button variant="ghost" size="sm" onClick={() => releaseMutation.mutate(room._id)} disabled={releaseMutation.isPending}>
                        <XCircle className="mr-1 h-4 w-4" aria-hidden /> Release room
                      </Button>
                    ) : (
                      <>
                        {room.status !== 'available' && (
                          <Button variant="ghost" size="sm" onClick={() => statusMutation.mutate({ id: room._id, status: 'available' })} disabled={statusMutation.isPending}>
                            <CheckCircle className="mr-1 h-4 w-4" aria-hidden /> Set available
                          </Button>
                        )}
                        {room.status !== 'maintenance' && (
                          <Button variant="ghost" size="sm" onClick={() => statusMutation.mutate({ id: room._id, status: 'maintenance' })} disabled={statusMutation.isPending}>
                            <Wrench className="mr-1 h-4 w-4" aria-hidden /> Set maintenance
                          </Button>
                        )}
                      </>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => openEdit(room)}>
                      <Pencil className="mr-1 h-4 w-4" aria-hidden /> Edit
                    </Button>
                    {!occupied && (
                      <Button variant="ghost" size="sm" className="text-critical hover:text-critical" onClick={() => setDeleteTarget(room)}>
                        <Trash2 className="mr-1 h-4 w-4" aria-hidden /> Delete
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={formOpen} onOpenChange={(open) => !saveMutation.isPending && setFormOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit room' : 'Add room'}</DialogTitle>
            <DialogDescription>
              {editing?.status === 'occupied'
                ? 'This room is in use, so its name cannot change until it is released.'
                : 'Staff see this name when they assign a room to a visit.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="room-name">Room name</Label>
              <Input id="room-name" className="h-10" value={form.name} disabled={editing?.status === 'occupied'} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Consultation Room 4" />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="room-type">Type</Label>
                <Select value={form.roomType} onValueChange={(v) => setForm({ ...form, roomType: v })}>
                  <SelectTrigger id="room-type" className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROOM_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="room-floor">Floor</Label>
                <Input id="room-floor" className="h-10" value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} placeholder="e.g. 1, Ground" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="room-capacity">Capacity</Label>
                <Input id="room-capacity" type="number" min="1" className="h-10" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="room-notes">Notes (optional)</Label>
              <Input id="room-notes" className="h-10" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setFormOpen(false)} disabled={saveMutation.isPending}>Cancel</Button>
            <Button className="h-10" onClick={handleSave} disabled={saveMutation.isPending}>
              {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {editing ? 'Save changes' : 'Add room'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {deleteTarget?.name}?</DialogTitle>
            <DialogDescription>
              The room is removed for good and can no longer be assigned. Past visits keep the room name. To stop using it for a while, set it to maintenance instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" className="h-10" onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget._id)} disabled={deleteMutation.isPending}>
              {deleteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Delete room
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}
