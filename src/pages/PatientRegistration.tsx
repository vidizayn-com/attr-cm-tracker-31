import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import Layout from '@/components/Layout';
import PatientForm, { DoctorOption } from '@/components/PatientForm';
import { getDefaultPatientFormData, validatePatientFormData, PatientFormData } from '@/lib/patientSchema';
import { evaluateReportEligibility, type EligibilityIssue } from '@/lib/reportEligibility';
import { createPatient } from '@/lib/patientApi';
import { strapiGet } from '@/lib/strapiClient';
import { useUser } from '@/contexts/UserContext';

const PatientRegistration = () => {
  const navigate = useNavigate();
  const { currentUser } = useUser();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cardiologists, setCardiologists] = useState<DoctorOption[]>([]);
  const [formData, setFormData] = useState<PatientFormData>(getDefaultPatientFormData());
  // First-report criteria still missing or not met. Shown before saving so the doctor can complete them now
  // instead of finding out only when the first report is generated (the report itself still checks them).
  const [readinessIssues, setReadinessIssues] = useState<EligibilityIssue[] | null>(null);

  useEffect(() => {
    (async () => {
      try {
        let docs = await strapiGet<any>("/api/auth/doctor/all-doctors?specialty=Cardiology").catch(() => null);
        let list = Array.isArray(docs) ? docs : (docs?.doctors || docs?.data || []);
        
        // Fallback: If no Cardiology filtered doctors returned, load all doctors
        if (list.length === 0) {
          docs = await strapiGet<any>("/api/auth/doctor/all-doctors").catch(() => []);
          list = Array.isArray(docs) ? docs : (docs?.doctors || docs?.data || []);
        }

        setCardiologists(list);

        if (currentUser && (currentUser.role === 'Cardiology' || currentUser.role === 'Cardiologist')) {
          setFormData(prev => ({
            ...prev,
            primaryCardiologistDocId: prev.primaryCardiologistDocId || currentUser.documentId || String(currentUser.id)
          }));
        } else if (list.length > 0) {
          const firstVal = list[0].documentId || (list[0].id ? String(list[0].id) : '');
          setFormData(prev => ({
            ...prev,
            primaryCardiologistDocId: prev.primaryCardiologistDocId || firstVal
          }));
        }
      } catch (e) {
        console.warn("Failed to load cardiologists", e);
      }
    })();
  }, [currentUser]);

  const handleSubmit = async (skipReadinessCheck = false) => {
    if (isSubmitting) return;

    // Strict validation using shared schema validator
    const validation = validatePatientFormData(formData);
    if (!validation.isValid) {
      toast.error(validation.errorMessage);
      return;
    }

    const hasToken = localStorage.getItem("doctor_token") || localStorage.getItem("admin_token");
    if (!hasToken) {
      toast.error("Please sign in first.");
      return;
    }

    if (!skipReadinessCheck && formData.patientType !== 'continuing' && formData.statu !== 'Amyloidosis was ruled out') {
      const firstReport = evaluateReportEligibility((formData.clinicalFindings || {}) as any, 1);
      if (firstReport.issues.length > 0) {
        setReadinessIssues(firstReport.issues);
        return;
      }
    }
    setReadinessIssues(null);

    setIsSubmitting(true);

    try {
      await createPatient({
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),

        gender: formData.gender
          ? formData.gender.charAt(0).toUpperCase() + formData.gender.slice(1)
          : undefined,

        dateOfBirth: formData.dateOfBirth || undefined,
        contactNumber: formData.contactNumber.trim(),
        phone: formData.contactNumber.trim(),
        email: formData.email?.trim() || undefined,
        address: formData.address?.trim() || undefined,
        clinicalStatus: formData.clinicalStatus?.trim() || undefined,
        kvkkConsentStatus: formData.kvkkConsentStatus || undefined,
        kvkkConsentAt: formData.kvkkConsentAt || undefined,
        allowCaregiver: formData.allowCaregiver,
        statu: formData.statu || "New",

        clinicalFindings: formData.clinicalFindings,
        redFlagSymptoms: formData.redFlagSymptoms,

        assignedCardiologistDocId: formData.primaryCardiologistDocId || undefined,

        caregiver: formData.allowCaregiver ? {
          fullName: formData.caregiverName?.trim() || undefined,
          phone: formData.caregiverPhone.trim(),
          email: formData.caregiverEmail?.trim() || undefined,
          relationToPatient: "Caregiver",
        } : undefined,
      });

      toast.success("Patient registered.");
      navigate("/patients");
    } catch (e: any) {
      console.error(e);
      let errorMsg = e?.message || "";
      if (!errorMsg || errorMsg.includes("Failed to fetch") || errorMsg.includes("TypeError")) {
        errorMsg = "Could not reach the server. Check your connection and try again.";
      }
      toast.error(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    navigate('/patients');
  };

  return (
    <Layout>
      <div className="container mx-auto p-4 sm:p-6">
        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-center sm:text-left" style={{ color: 'hsl(var(--foreground))' }}>
            ATTR-CM Patient Registration
          </h1>
          <p className="mt-2 text-sm text-slate-600 text-center sm:text-left">
            Files (echo, scintigraphy, lab results) can be added in Patient Details after registration, with "Add Note / Files".
          </p>
        </div>

        {/* Render Unified Shared PatientForm Component */}
        <div className="mb-6 sm:mb-8">
          <PatientForm
            formData={formData}
            setFormData={setFormData}
            cardiologists={cardiologists}
            disabled={isSubmitting}
          />
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row justify-center space-y-3 sm:space-y-0 sm:space-x-4 px-4 sm:px-0">
          <Button
            variant="outline"
            onClick={handleCancel}
            className="rounded-xl px-6 sm:px-8 h-12 w-full sm:w-auto order-2 sm:order-1"
            disabled={isSubmitting}
          >
            Cancel
          </Button>

          <Button
            onClick={() => handleSubmit()}
            className="bg-green-700 hover:bg-green-800 text-white rounded-xl px-6 sm:px-8 h-12 w-full sm:w-auto order-1 sm:order-2"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Submitting...' : 'Submit'}
          </Button>
        </div>

        <Dialog open={readinessIssues !== null} onOpenChange={(open) => { if (!open) setReadinessIssues(null); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Not ready for the first report yet</DialogTitle>
              <DialogDescription>
                You can register the patient now, but a first medication report cannot be generated until these are completed:
              </DialogDescription>
            </DialogHeader>
            <ul className="list-disc pl-5 space-y-1 text-sm text-slate-800 max-h-72 overflow-y-auto">
              {(readinessIssues || []).map((issue) => (
                <li key={issue.code}>{issue.message}</li>
              ))}
            </ul>
            <p className="text-sm text-slate-600">
              Values not on this form (for example the 6-minute walk test or NYHA class) are entered later in Patient Details.
            </p>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" onClick={() => setReadinessIssues(null)}>
                Go back and complete
              </Button>
              <Button onClick={() => handleSubmit(true)} disabled={isSubmitting}>
                Register anyway
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
};

export default PatientRegistration;
