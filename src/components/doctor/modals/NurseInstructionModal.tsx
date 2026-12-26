import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useRefreshCareTasks } from '@/hooks/useCareTasks';
import { careTaskService } from '@/services/careTaskService';
import { apiErrorMessage } from '@/lib/apiError';

/** A free instruction for the nurses. It stays on their list until someone marks it done. */
export function NurseInstructionModal({ open, onClose, visitId, patientName }: { open: boolean; onClose: () => void; visitId?: string; patientName?: string }) {
  const refresh = useRefreshCareTasks();
  const [text, setText] = useState('');
  const [urgent, setUrgent] = useState(false);

  useEffect(() => {
    if (!open) return;
    setText('');
    setUrgent(false);
  }, [open, visitId]);

  const send = useMutation({
    mutationFn: () => careTaskService.createInstruction({ visitId: visitId!, text: text.trim(), urgent }),
    onSuccess: () => {
      toast.success('Instruction sent to the nurses.');
      refresh();
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not send the instruction')),
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Instruction for the nurse</DialogTitle>
          <DialogDescription>{patientName ? `${patientName}. ` : ''}Free of charge. Use Prescription or Procedure for anything the patient pays for.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="nurse-instruction" className="text-sm font-medium">
              What should the nurse do?
            </label>
            <Textarea id="nurse-instruction" autoFocus rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Check BP again in 1 hour" />
          </div>
          <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm">
            <Checkbox checked={urgent} onCheckedChange={(v) => setUrgent(v === true)} />
            Urgent: show it at the top of their list
          </label>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="h-10" onClick={onClose}>
            Cancel
          </Button>
          <Button className="h-10" disabled={!visitId || !text.trim() || send.isPending} onClick={() => send.mutate()}>
            {send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            Send to nurses
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
