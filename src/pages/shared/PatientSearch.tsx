import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Eye, ChevronRight, Users } from 'lucide-react';
import { format } from 'date-fns';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { useAuth } from '@/context/AuthContext';
import { useSearchPatients } from '@/hooks/usePatients';
import { getPatientAgeDisplay, getPatientFullName } from '@/utils/orderHelpers';
import { UserRole } from '@/types/lis';

const roleTitle: Partial<Record<UserRole, string>> = {
  doctor: 'Patient history',
  nurse: 'Patients',
  pharmacist: 'Patients',
  lab_tech: 'Patients',
  admin: 'Patients',
  receptionist: 'Patients',
};

const genderLabel = (gender?: string) => (gender === 'M' ? 'Male' : gender === 'F' ? 'Female' : 'Other');

export default function PatientSearch() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { profile, primaryRole } = useAuth();
  const role = (primaryRole || 'doctor') as UserRole;
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('q') || '');

  useEffect(() => {
    const paramQ = searchParams.get('q');
    if (paramQ !== null && paramQ !== searchTerm) {
      setSearchTerm(paramQ);
    }
  }, [searchParams]);

  const { data: patients = [], isLoading } = useSearchPatients(searchTerm);

  return (
    <RoleLayout
      title={roleTitle[role] || 'Patients'}
      subtitle="Find a patient and open their record"
      role={role}
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        <div className="relative w-full sm:max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Name, hospital number or phone"
            aria-label="Find a patient"
            className="h-10 pl-10"
          />
        </div>

        <div className="overflow-hidden rounded-lg border bg-card">
          {isLoading ? (
            <div className="space-y-4 p-4" aria-busy="true" aria-label="Loading patients">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="hidden h-4 w-24 md:block" />
                </div>
              ))}
            </div>
          ) : !patients.length ? (
            <EmptyState
              icon={Users}
              title="No patients found"
              description={searchTerm.trim() ? 'Check the spelling, or try the hospital number or phone.' : 'Type a name, hospital number or phone to find a patient.'}
              action={
                searchTerm.trim() ? (
                  <Button variant="outline" className="h-10" onClick={() => setSearchTerm('')}>
                    Clear search
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {/* Phones: stacked rows */}
              <ul className="divide-y md:hidden">
                {patients.map((patient: any) => {
                  const patientObjectId = patient.id || patient._id;
                  return (
                    <li key={patientObjectId || patient.patientId}>
                      <button
                        type="button"
                        disabled={!patientObjectId}
                        onClick={() => navigate(`/patient/${patientObjectId}`)}
                        className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none disabled:opacity-60"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{getPatientFullName(patient)}</p>
                          <p className="truncate text-xs tabular-nums text-muted-foreground">
                            {[patient.patientId, getPatientAgeDisplay(patient), genderLabel(patient.gender), patient.phone].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* Tablet and up: table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr className="border-b text-left">
                      <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Hospital no.</th>
                      <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Name</th>
                      <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Age</th>
                      <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Sex</th>
                      <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Phone</th>
                      <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Registered</th>
                      <th className="px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">
                        <span className="sr-only">Action</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {patients.map((patient: any) => {
                      const patientObjectId = patient.id || patient._id;
                      return (
                        <tr key={patientObjectId || patient.patientId} className="border-b last:border-b-0 hover:bg-muted/40">
                          <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{patient.patientId}</td>
                          <td className="px-4 py-2.5 font-medium">{getPatientFullName(patient)}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">{getPatientAgeDisplay(patient)}</td>
                          <td className="px-4 py-2.5">{genderLabel(patient.gender)}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground">{patient.phone || '-'}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground">
                            {patient.createdAt ? format(new Date(patient.createdAt), 'MMM dd, yyyy') : '-'}
                          </td>
                          <td className="px-4 py-1.5 text-right">
                            <Button
                              variant="ghost"
                              className="h-10"
                              disabled={!patientObjectId}
                              onClick={() => navigate(`/patient/${patientObjectId}`)}
                            >
                              <Eye className="mr-1.5 h-4 w-4" aria-hidden="true" />
                              View
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </RoleLayout>
  );
}

