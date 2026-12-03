import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCreateVisit, useInsuranceEligibility, useMarkConsultationPaid } from '@/hooks/useVisits';
import { useSearchPatients } from '@/hooks/usePatients';
import { useDoctors } from '@/hooks/useDoctors';
import { useMyServicePrices } from '@/hooks/useServicePrices';
import { useAuth } from '@/context/AuthContext';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';
import { toast } from 'sonner';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { Loader2, Search, UserPlus, Stethoscope, ArrowLeft, Thermometer, Scissors, UserCog, ShieldOff, AlertTriangle } from 'lucide-react';

type ServiceId = 'normal_consultation' | 'specialist_consultation' | 'observation_4h' | 'procedure';

interface BillableService {
  id: ServiceId;
  label: string;
  fee: number;
  visitType: 'new';
  icon: any;
  description: string;
  flag: 'none' | 'specialist' | 'procedure';
}

const BILLABLE_SERVICES: BillableService[] = [
  {
    id: 'normal_consultation', label: 'Normal Consultation', fee: 150, visitType: 'new',
    icon: Stethoscope, flag: 'none', description: 'Standard general-practice visit',
  },
  {
    id: 'specialist_consultation', label: 'Specialist Consultation', fee: 250, visitType: 'new',
    icon: UserCog, flag: 'specialist', description: 'Direct booking to a named specialist',
  },
  {
    id: 'observation_4h', label: 'Observation (4 hours)', fee: 100, visitType: 'new',
    icon: Stethoscope, flag: 'none', description: 'Short-stay monitoring in the observation room',
  },
  {
    id: 'procedure', label: 'Procedure', fee: 50, visitType: 'new',
    icon: Scissors, flag: 'procedure', description: 'Nurse-prepped procedure room booking',
  },
];

export default function VisitRegistration() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedPatientId = searchParams.get('patient');
  const { user } = useAuth();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<ServiceId>('normal_consultation');
  const [visitType, setVisitType] = useState<string>('new');
  const [consultationFee, setConsultationFee] = useState<string>('150');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [notes, setNotes] = useState('');
  const [temperature, setTemperature] = useState('');
  const [specialistId, setSpecialistId] = useState('');
  const [procedureType, setProcedureType] = useState('');

  const [paymentMethod, setPaymentMethod] = useState('cash');

  const { data: doctors = [] } = useDoctors();
  const specialistOptions = useMemo(
    () => doctors.filter((d: any) => d.isActive !== false && (d.doctorType === 'specialist' || !!d.specialty)),
    [doctors],
  );

  const { data: searchResults = [], isLoading: searchLoading } = useSearchPatients(searchTerm);
  const { data: allPatients = [] } = useSearchPatients('');
  const { data: servicePrices = [] } = useMyServicePrices();
  const createVisit = useCreateVisit();
  const markConsultationPaid = useMarkConsultationPaid();
  const servicePriceMap = useMemo(() => {
    const map: Record<string, number> = {};
    if (Array.isArray(servicePrices)) {
      servicePrices.forEach((price: any) => {
        map[price.code] = Number(price.amount || 0);
      });
    }
    return map;
  }, [servicePrices]);
  const pricedServices = useMemo(
    () => BILLABLE_SERVICES.map((service) => ({
      ...service,
      fee: servicePriceMap[service.id] ?? service.fee,
    })),
    [servicePriceMap],
  );
  const selectedService = pricedServices.find((service) => service.id === selectedServiceId) || pricedServices[0];
  const hasInsurance = !!selectedPatient?.insurance?.programCode;
  const [acknowledgedBlock, setAcknowledgedBlock] = useState(false);
  const [selfPayOverride, setSelfPayOverride] = useState(false);
  const selectedPatientId = selectedPatient?._id || selectedPatient?.id;
  const {
    data: insuranceEligibility,
    isLoading: checkingBlock,
    isError: eligibilityCheckFailed,
    refetch: retryEligibilityCheck,
  } = useInsuranceEligibility(selectedPatientId);
  const insuranceBlock = insuranceEligibility?.block ? insuranceEligibility : null;
  const isBlocked = insuranceEligibility?.status === 'blocked';
  const isWaitingPeriod = insuranceEligibility?.status === 'waiting_period';
  const insuranceEligible = insuranceEligibility?.status === 'eligible';

  useEffect(() => {
    setAcknowledgedBlock(false);
    setSelfPayOverride(false);
  }, [selectedPatientId]);

  const recentPatients = useMemo(() => {
    if (!Array.isArray(allPatients)) return [];

    const getTimestamp = (patient: any) => {
      const raw = patient?.createdAt || patient?.registeredAt || patient?.updatedAt;
      if (!raw) return 0;
      const parsed = new Date(raw).getTime();
      return Number.isNaN(parsed) ? 0 : parsed;
    };

    return [...allPatients]
      .sort((a: any, b: any) => getTimestamp(b) - getTimestamp(a))
      .slice(0, 8);
  }, [allPatients]);

  useEffect(() => {
    if (!preselectedPatientId || selectedPatient || !Array.isArray(allPatients)) return;

    const patient = allPatients.find((item: any) => {
      const id = item._id || item.id;
      return id === preselectedPatientId;
    });

    if (patient) {
      setSelectedPatient(patient);
    }
  }, [allPatients, preselectedPatientId, selectedPatient]);

  useEffect(() => {
    const serviceFee = selectedService.fee;
    setConsultationFee(String(serviceFee));
  }, [selectedService.fee, servicePriceMap]);

  const handleSubmit = async () => {
    if (!selectedPatient) {
      toast.error('Please select a patient');
      return;
    }

    // Block check: require acknowledgment
    if (isBlocked && !acknowledgedBlock) {
      toast.error('Please acknowledge the insurance block before proceeding');
      return;
    }
    if (isWaitingPeriod && !selfPayOverride) {
      toast.error('This insurance consultation is not eligible yet. Select self-pay to continue.');
      return;
    }

    try {
      if (selectedService.flag === 'specialist' && !specialistId) {
        toast.error('Please select a specialist for this consultation');
        return;
      }
      if (selectedService.flag === 'procedure' && !procedureType.trim()) {
        toast.error('Please enter a procedure name');
        return;
      }

      const visit = await createVisit.mutateAsync({
        patientId: selectedPatient._id || selectedPatient.id,
        visitType: visitType as any,
        consultationFee: parseFloat(consultationFee) || 0,
        chiefComplaint,
        selfPayOverride: (isBlocked || selfPayOverride) || undefined,
        notes: [
          `Service: ${selectedService.label}`,
          procedureType ? `Procedure: ${procedureType}` : undefined,
          notes.trim() || undefined,
        ].filter(Boolean).join('\n'),
        temperature: temperature ? parseFloat(temperature) : undefined,
        serviceType: selectedService.id,
        specialistId: selectedService.flag === 'specialist' ? specialistId : undefined,
        procedureType: selectedService.flag === 'procedure' ? procedureType : undefined,
      });

      if ((visit as any).consultationFeeWaived) {
        toast.success('Included follow-up visit. Patient sent to nurse vitals.');
      } else if ((visit as any).consultationCoveredByInsurance) {
        toast.success('Consultation covered by insurance. Patient sent to nurse vitals.');
      } else {
        await markConsultationPaid.mutateAsync({ visitId: visit._id || visit.id, paymentMethod });
        toast.success('Consultation payment confirmed. Patient sent to nurse vitals.');
      }
      navigate(`/reception/visit-receipt?visitId=${visit._id || visit.id}`);
    } catch (error: any) {
      toast.error(error.message || 'Failed to create visit');
    }
  };

  return (
    <RoleLayout
      title="Start visit"
      subtitle="Choose the patient, doctor or service, and how this visit will be paid"
      role="receptionist"
      userName={user?.fullName}
    >
      <div className="mx-auto max-w-2xl space-y-4">
        {/* Back */}
        <Button
          variant="ghost"
          onClick={() => navigate('/reception')}
          className="-ml-2 h-10"
        >
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
          Back to reception
        </Button>

        {/* Patient selection */}
        <Panel title="Choose patient" icon={Search}>
            <div className="space-y-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  placeholder="Search patients by name, ID or phone"
                  aria-label="Search patients"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-10 pl-9"
                />
              </div>

              {searchLoading && (
                <div className="space-y-2">
                  {[0, 1].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
                </div>
              )}

              {searchTerm.length > 0 && searchResults.length > 0 && !selectedPatient && (
                <div className="max-h-60 overflow-y-auto rounded-lg border">
                  {searchResults.slice(0, 5).map((p: any) => (
                    <button
                      type="button"
                      key={p._id || p.id}
                      className="block w-full border-b p-3 text-left last:border-b-0 hover:bg-muted/50"
                      onClick={() => {
                        setSelectedPatient(p);
                        setSearchTerm('');
                      }}
                    >
                      <p className="text-sm font-medium">{p.firstName} {p.lastName}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.patientId} · {p.age}y · {p.gender === 'M' ? 'Male' : 'Female'}
                      </p>
                    </button>
                  ))}
                </div>
              )}

              {searchTerm.trim().length >= 2 && !searchLoading && searchResults.length === 0 && !selectedPatient && (
                <EmptyState
                  className="py-6"
                  title="No patients match this search"
                  description="Check the spelling, or register the patient first."
                  action={<Button variant="outline" className="h-10" onClick={() => navigate('/reception/register')}>Register patient</Button>}
                />
              )}

              {!searchTerm && !selectedPatient && recentPatients.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-medium">Recent patients</p>
                    <Button variant="ghost" className="h-10" onClick={() => navigate('/reception/register')}>
                      Register patient
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {recentPatients.map((p: any) => (
                      <button
                        key={p._id || p.id}
                        type="button"
                        className="rounded-lg border p-3 text-left transition-colors hover:bg-muted/50"
                        onClick={() => setSelectedPatient(p)}
                      >
                        <p className="text-sm font-medium">{p.firstName} {p.lastName}</p>
                        <p className="text-xs text-muted-foreground">
                          {p.patientId} - {p.age}y - {p.gender === 'M' ? 'Male' : p.gender === 'F' ? 'Female' : 'Other'}
                        </p>
                        {p.phone && <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{p.phone}</p>}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedPatient && (
                <div className="rounded-lg border border-primary/40 bg-accent p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-foreground">
                          {selectedPatient.firstName} {selectedPatient.lastName}
                        </p>
                        <InsuranceStatusBadge
                          insurance={selectedPatient.insurance}
                          eligibility={insuranceEligibility}
                          compact
                          className="text-xs"
                        />
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {selectedPatient.patientId} · {selectedPatient.age}y · {selectedPatient.gender === 'M' ? 'Male' : 'Female'}
                      </p>
                      {selectedPatient.phone && (
                        <p className="text-sm text-muted-foreground tabular-nums">{selectedPatient.phone}</p>
                      )}
                      {selectedPatient.insurance?.memberNumber && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Member #{selectedPatient.insurance.memberNumber}
                          {selectedPatient.insurance.responsiblePerson
                            ? ` - Responsible: ${selectedPatient.insurance.responsiblePerson}`
                            : ''}
                        </p>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      className="h-10 shrink-0"
                      onClick={() => setSelectedPatient(null)}
                    >
                      Change
                    </Button>
                  </div>
                </div>
              )}
            </div>
        </Panel>

        {hasInsurance && !isBlocked && (
          <div className="rounded-lg border border-info/30 bg-info/10 p-4">
              <div className="flex items-start gap-3">
                <Checkbox id="selfPayOverride" checked={selfPayOverride} onCheckedChange={(checked) => setSelfPayOverride(checked === true)} />
                <div>
                  <Label htmlFor="selfPayOverride" className="cursor-pointer font-medium text-foreground">
                    {isWaitingPeriod ? 'Insurance will not cover this consultation today - patient pays' : 'Patient will pay for this consultation'}
                  </Label>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {isWaitingPeriod && insuranceEligibility?.nextEligibleAt
                      ? `The next covered consultation is ${new Date(insuranceEligibility.nextEligibleAt).toLocaleDateString()}. Select self-pay to continue today.`
                      : 'Insurance covers one consultation every 14 days. Use this when the patient still wants to see a doctor today.'}
                  </p>
                </div>
              </div>
          </div>
        )}

        {hasInsurance && eligibilityCheckFailed ? (
          <div className="flex flex-col gap-3 rounded-lg border border-warning/30 bg-warning/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium text-foreground">Insurance eligibility could not be checked</p>
                <p className="text-sm text-muted-foreground">Try again, or select self-pay above to continue without delaying care.</p>
              </div>
              <Button variant="outline" className="h-10 shrink-0" onClick={() => retryEligibilityCheck()}>Try again</Button>
          </div>
        ) : null}

        {/* Insurance Block Warning */}
        {isBlocked && (
          <div className="rounded-lg border border-critical/30 bg-critical/10 p-4">
              <div className="flex items-start gap-3">
                <ShieldOff className="mt-0.5 h-5 w-5 shrink-0 text-critical" aria-hidden />
                <div className="min-w-0 flex-1">
                  <h3 className="flex items-center gap-2 font-semibold text-critical">
                    <AlertTriangle className="h-4 w-4" aria-hidden />
                    Insurance cover is blocked
                  </h3>
                  <p className="mt-1 text-sm text-foreground">
                    <strong>{insuranceBlock.reason}</strong>
                    {insuranceBlock.block?.programCode && ` - ${insuranceBlock.block.programCode}`}
                    {insuranceBlock.block?.effectiveDate && ` (effective ${new Date(insuranceBlock.block.effectiveDate).toLocaleDateString()})`}
                  </p>
                  {insuranceBlock.block?.reasonDetail && (
                    <p className="mt-1 text-xs text-muted-foreground">{insuranceBlock.block.reasonDetail}</p>
                  )}
                  <div className="mt-3 flex items-start gap-2">
                    <Checkbox
                      id="ackBlock"
                      checked={acknowledgedBlock}
                      onCheckedChange={(c) => setAcknowledgedBlock(!!c)}
                    />
                    <label htmlFor="ackBlock" className="text-sm font-medium text-foreground">
                      I have told the patient insurance will not cover this consultation today
                    </label>
                  </div>
                </div>
              </div>
          </div>
        )}

        {/* Visit Details */}
        <Panel title="Visit and payment details" icon={Stethoscope}>
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="service">Service</Label>
                  <Select
                    value={selectedServiceId}
                    onValueChange={(value) => {
                      const service = pricedServices.find((item) => item.id === value);
                      setSelectedServiceId(value as ServiceId);
                      if (service) {
                        setVisitType(service.visitType);
                      }
                    }}
                  >
                    <SelectTrigger className="h-10">
                      <SelectValue placeholder="Select service" />
                    </SelectTrigger>
                    <SelectContent>
                    {pricedServices.map((service) => {
                        const Icon = service.icon;
                        return (
                          <SelectItem key={service.id} value={service.id}>
                            <div className="flex items-center gap-2">
                              <Icon className="h-3.5 w-3.5" aria-hidden />
                              <span>{service.label}</span>
                              <span className="text-muted-foreground tabular-nums">- Le {service.fee}</span>
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {selectedService.description && (
                    <p className="text-xs text-muted-foreground">{selectedService.description}</p>
                  )}
                </div>

                {selectedService.flag === 'specialist' && (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="specialist">Receiving specialist *</Label>
                    <Select value={specialistId} onValueChange={setSpecialistId}>
                      <SelectTrigger className="h-10">
                        <SelectValue placeholder="Pick a specialist" />
                      </SelectTrigger>
                      <SelectContent>
                        {specialistOptions.length === 0 ? (
                          <SelectItem value="__none__" disabled>No specialists registered</SelectItem>
                        ) : (
                          specialistOptions.map((d: any) => (
                            <SelectItem key={d._id} value={d._id}>
                              {d.fullName}{d.specialty ? ` - ${String(d.specialty).replace(/_/g, ' ')}` : ''}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                    {specialistOptions.length === 0 && (
                      <p className="text-xs text-warning">
                        Add the specialist on the Doctors page first.
                      </p>
                    )}
                  </div>
                )}

                {selectedService.flag === 'procedure' && (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="procedureType">Procedure *</Label>
                    <Input
                      id="procedureType"
                      value={procedureType}
                      onChange={(e) => setProcedureType(e.target.value)}
                      placeholder="e.g. wound dressing, suturing, incision and drainage"
                      className="h-10"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="visitType">Reason for visit type</Label>
                  <Select value={visitType} onValueChange={setVisitType}>
                    <SelectTrigger className="h-10">
                      <SelectValue placeholder="Select visit type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="new">New visit</SelectItem>
                      <SelectItem value="follow_up">Follow-up</SelectItem>
                      <SelectItem value="emergency">Emergency</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="consultationFee">Service fee (Le)</Label>
                  {hasInsurance && insuranceEligible && !selfPayOverride ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-info/30 bg-info/10 p-2">
                      <InsuranceStatusBadge insurance={selectedPatient.insurance} eligibility={insuranceEligibility} compact />
                      <span className="text-sm text-foreground">Consultation covered - no payment required</span>
                    </div>
                  ) : (isBlocked || isWaitingPeriod || selfPayOverride) ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/30 bg-warning/10 p-2">
                      <InsuranceStatusBadge insurance={selectedPatient.insurance} coverageType="paid" compact />
                      <span className="text-sm text-foreground">
                        {isBlocked
                          ? 'Insurance blocked - patient pays for this consultation'
                          : isWaitingPeriod
                            ? 'Waiting period - patient pays for this consultation. Labs and pharmacy can still use insurance when covered.'
                            : 'Patient pays for this consultation. Labs and pharmacy can still use insurance when covered.'}
                      </span>
                    </div>
                  ) : (
                    <>
                      <Input
                        id="consultationFee"
                        type="number"
                        value={consultationFee}
                        readOnly
                        className="h-10 bg-muted tabular-nums"
                        placeholder="Configured service fee"
                        min="0"
                      />
                      <p className="text-xs text-muted-foreground">
                        A paid consultation includes this visit and one follow-up visit.
                      </p>
                    </>
                  )}
                </div>

                {(!hasInsurance || isBlocked || isWaitingPeriod || selfPayOverride) && (
                  <div className="space-y-2">
                    <Label htmlFor="paymentMethod">Payment method</Label>
                    <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                      <SelectTrigger className="h-10">
                        <SelectValue placeholder="Select payment method" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="orange_money">Orange money</SelectItem>
                        <SelectItem value="afrimoney">Afrimoney</SelectItem>
                        <SelectItem value="wallet">Wallet</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="chiefComplaint">Reason for today's visit</Label>
                <Textarea
                  id="chiefComplaint"
                  value={chiefComplaint}
                  onChange={(e) => setChiefComplaint(e.target.value)}
                  placeholder="What is the patient here for today?"
                  rows={3}
                />
              </div>

              {/* Quick Temperature Check */}
              <div className="space-y-2">
                <Label htmlFor="temperature" className="flex items-center gap-2">
                  <Thermometer className="h-4 w-4 text-muted-foreground" aria-hidden />
                  Temperature (°C) - quick check
                </Label>
                <Input
                  id="temperature"
                  type="number"
                  step="0.1"
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                  placeholder="36.5"
                  className="h-10 max-w-xs tabular-nums"
                />
                {temperature && (
                  <p className={cn(
                    'text-xs font-medium',
                    parseFloat(temperature) >= 38 ? 'text-critical' : parseFloat(temperature) >= 37.5 ? 'text-warning' : 'text-success',
                  )}>
                    {parseFloat(temperature) >= 38 ? 'Fever detected' : parseFloat(temperature) >= 37.5 ? 'Elevated temperature' : 'Normal temperature'}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="notes">Notes for nurse or doctor</Label>
                <Textarea
                  id="notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Anything the nurse or doctor should know"
                  rows={2}
                />
              </div>
            </div>
        </Panel>

        {/* Submit */}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="outline" className="h-10" onClick={() => navigate('/reception')}>
            Cancel
          </Button>
          <Button
            className="h-10"
            onClick={handleSubmit}
            disabled={!selectedPatient || checkingBlock || (hasInsurance && eligibilityCheckFailed && !selfPayOverride) || createVisit.isPending || markConsultationPaid.isPending || (isBlocked && !acknowledgedBlock) || (isWaitingPeriod && !selfPayOverride)}
          >
            {createVisit.isPending || markConsultationPaid.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                Processing…
              </>
            ) : isBlocked ? (
              <>
                <UserPlus className="mr-2 h-4 w-4" aria-hidden />
                Start self-pay visit
              </>
            ) : hasInsurance && insuranceEligible && !selfPayOverride ? (
              <>
                <UserPlus className="mr-2 h-4 w-4" aria-hidden />
                Start covered visit
              </>
            ) : (
              <>
                <UserPlus className="mr-2 h-4 w-4" aria-hidden />
                Start visit and collect payment
              </>
            )}
          </Button>
        </div>
      </div>
    </RoleLayout>
  );
}
