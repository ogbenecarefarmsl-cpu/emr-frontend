import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useMachines } from '@/hooks/useMachines';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Plus, Save, TrendingUp, AlertTriangle, Loader2, CheckCircle, XCircle } from 'lucide-react';
import { qcAPI } from '@/services/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

export default function QCDataEntry() {
  const { profile } = useAuth();
  const { data: machines } = useMachines();
  const queryClient = useQueryClient();

  const [selectedMachine, setSelectedMachine] = useState('');
  const [testCode, setTestCode] = useState('');
  const [level, setLevel] = useState<'level_1' | 'level_2' | 'level_3'>('level_1');
  const [value, setValue] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [targetValue, setTargetValue] = useState('');
  const [targetSd, setTargetSd] = useState('');

  const machineKey = (m: any) => String(m?._id || m?.id || '');

  // Fetch QC control materials for the machine ({ samples, total })
  const { data: qcSamples = [], isError: samplesError } = useQuery({
    queryKey: ['qc-samples', selectedMachine],
    queryFn: async () => {
      const params: any = { limit: 200 };
      if (selectedMachine) params.machineId = selectedMachine;
      const payload = await qcAPI.getSamples(params);
      return (Array.isArray(payload) ? payload : payload?.samples || []) as any[];
    },
  });

  // Fetch recent QC results ({ results, total })
  const { data: recentResults = [], isError: resultsError } = useQuery({
    queryKey: ['qc-results', selectedMachine],
    queryFn: async () => {
      const payload = await qcAPI.getResults({ limit: 20 });
      return (Array.isArray(payload) ? payload : payload?.results || []) as any[];
    },
  });

  const existingControl = qcSamples.find(
    (s: any) =>
      String(s.machineId?._id || s.machineId || '') === selectedMachine &&
      String(s.testCode || '').toUpperCase() === testCode &&
      s.level === level &&
      (!lotNumber || (s.lotNumber || '') === lotNumber),
  );

  // Add QC result
  const addResult = useMutation({
    mutationFn: async () => {
      if (!selectedMachine || !testCode || !value) {
        throw new Error('Please fill all required fields');
      }
      if (Number.isNaN(parseFloat(value))) {
        throw new Error('QC value must be a number');
      }

      let qcSample: any = existingControl;
      if (!qcSample) {
        const target = targetValue.trim() ? parseFloat(targetValue) : undefined;
        const sd = targetSd.trim() ? parseFloat(targetSd) : undefined;
        if ((target !== undefined && Number.isNaN(target)) || (sd !== undefined && Number.isNaN(sd))) {
          throw new Error('Target and SD must be numbers');
        }
        qcSample = await qcAPI.createSample({
          machineId: selectedMachine,
          testCode,
          testName: testCode,
          level,
          ...(lotNumber.trim() ? { lotNumber: lotNumber.trim() } : {}),
          ...(target !== undefined ? { targetValue: target } : {}),
          ...(sd !== undefined ? { targetSd: sd } : {}),
        });
      }

      const qcSampleId = qcSample?._id || qcSample?.id;
      if (!qcSampleId) throw new Error('Could not create the QC control');

      await qcAPI.createResult({
        qcSampleId,
        testCode,
        value: String(value).trim(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['qc-results'] });
      queryClient.invalidateQueries({ queryKey: ['qc-samples'] });
      queryClient.invalidateQueries({ queryKey: ['qc', 'recent-failures'] });
      setValue('');
      toast.success('QC result recorded');
    },
    onError: (error: any) => {
      const msg = error?.response?.data?.message;
      toast.error((Array.isArray(msg) ? msg.join(', ') : msg) || error.message || 'Failed to record QC result');
    }
  });

  return (
    <RoleLayout 
      title="Quality Control Data Entry" 
      subtitle="Record and monitor QC results"
      role="lab_tech"
      userName={profile?.fullName}
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Entry Form */}
        <div className="lg:col-span-1">
          <div className="bg-card border rounded-lg p-6 space-y-4">
            <h3 className="font-semibold">Enter QC Result</h3>

            <div className="space-y-2">
              <Label>Machine *</Label>
              <Select value={selectedMachine} onValueChange={setSelectedMachine}>
                <SelectTrigger>
                  <SelectValue placeholder="Select machine" />
                </SelectTrigger>
                <SelectContent>
                  {machines?.map((machine: any) => (
                    <SelectItem key={machineKey(machine)} value={machineKey(machine)}>
                      {machine.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Test Code *</Label>
              <Input
                placeholder="CBC"
                value={testCode}
                onChange={(e) => setTestCode(e.target.value.toUpperCase())}
              />
            </div>

            <div className="space-y-2">
              <Label>QC Level *</Label>
              <Select value={level} onValueChange={(v: any) => setLevel(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="level_1">Level 1 (Low)</SelectItem>
                  <SelectItem value="level_2">Level 2 (Normal)</SelectItem>
                  <SelectItem value="level_3">Level 3 (High)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Value *</Label>
              <Input
                type="number"
                step="0.01"
                placeholder="12.5"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>Lot Number</Label>
              <Input
                placeholder="LOT123"
                value={lotNumber}
                onChange={(e) => setLotNumber(e.target.value)}
              />
            </div>

            {existingControl ? (
              <p className="text-xs text-muted-foreground">
                Control {existingControl.lotNumber ? `lot ${existingControl.lotNumber}` : ''}
                {existingControl.targetValue != null
                  ? ` · target ${existingControl.targetValue}${existingControl.targetSd != null ? ` ± ${existingControl.targetSd} SD` : ''}`
                  : ' · no target set'}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-2">
                  <Label>Target mean</Label>
                  <Input type="number" step="0.01" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>1 SD</Label>
                  <Input type="number" step="0.01" value={targetSd} onChange={(e) => setTargetSd(e.target.value)} />
                </div>
                <p className="col-span-2 text-xs text-muted-foreground">
                  New control: set the target and SD so runs can be checked against Westgard 1-2s / 1-3s.
                </p>
              </div>
            )}

            <Button
              className="w-full"
              onClick={() => addResult.mutate()}
              disabled={addResult.isPending || !selectedMachine || !testCode || !value}
            >
              {addResult.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              <Save className="w-4 h-4 mr-2" />
              Record Result
            </Button>
          </div>
        </div>

        {/* Recent Results */}
        <div className="lg:col-span-2">
          <div className="bg-card border rounded-lg">
            <div className="px-4 py-3 border-b">
              <h3 className="font-semibold">Recent QC Results</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Machine</th>
                    <th>Test</th>
                    <th>Level</th>
                    <th>Value</th>
                    <th>Status</th>
                    <th>Tested By</th>
                  </tr>
                </thead>
                <tbody>
                  {recentResults.map((result: any) => {
                    const control = typeof result.qcSampleId === 'object' ? result.qcSampleId : null;
                    const machine = machines?.find(
                      (m: any) => machineKey(m) === String(control?.machineId?._id || control?.machineId || ''),
                    );
                    const tester = typeof result.testedBy === 'object' ? result.testedBy?.fullName : null;
                    return (
                      <tr key={result._id || result.id}>
                        <td className="text-sm">
                          {new Date(result.testedAt || result.createdAt).toLocaleString()}
                        </td>
                        <td>{machine?.name || 'Unknown'}</td>
                        <td className="font-mono">{control?.testCode || result.testCode}</td>
                        <td>
                          <Badge variant="outline">
                            {control?.level?.replace('_', ' ')}
                          </Badge>
                        </td>
                        <td className="font-mono font-semibold">{result.value}</td>
                        <td>
                          {result.isInRange === null || result.isInRange === undefined ? (
                            <Badge variant="outline">No Target</Badge>
                          ) : result.isInRange ? (
                            <div className="flex items-center gap-1 text-status-normal">
                              <CheckCircle className="w-4 h-4" />
                              <span className="text-sm">In Range</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 text-status-critical">
                              <XCircle className="w-4 h-4" />
                              <span className="text-sm">Out of Range{result.flags?.length ? ` (${result.flags.join(', ')})` : ''}</span>
                            </div>
                          )}
                        </td>
                        <td className="text-sm text-muted-foreground">
                          {tester || 'Unknown'}
                        </td>
                      </tr>
                    );
                  })}
                  {(samplesError || resultsError) && (
                    <tr>
                      <td colSpan={7} className="text-center py-4 text-status-critical text-sm">
                        Could not load QC data. Refresh before relying on this list.
                      </td>
                    </tr>
                  )}
                  {!resultsError && recentResults.length === 0 && (
                    <tr>
                      <td colSpan={7} className="text-center py-8 text-muted-foreground">
                        No QC results recorded
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </RoleLayout>
  );
}
