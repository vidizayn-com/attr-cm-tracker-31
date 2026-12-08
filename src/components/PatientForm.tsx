import React from 'react';
import { User, ClipboardList, HeartPulse, Microscope, FileCheck2, TriangleAlert, CalendarClock, Pill } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import DateOfBirthSelect from '@/components/DateOfBirthSelect';
import DateInputDdMmYyyy from '@/components/DateInputDdMmYyyy';
import FieldTooltip from '@/components/FieldTooltip';
import { getDefaultPatientFormData, defaultClinicalFindings, defaultRedFlags, PatientFormData, ClinicalFindings, calculateAgeFromDob, calculateCurrentTreatmentMonth, PATIENT_TYPE_OPTIONS } from '@/lib/patientSchema';
import { ATTRV_BASIS_OPTIONS, flcStatusFromRatio, parseNum } from '@/lib/reportEligibility';

const SELECT_CLASS = 'h-10 px-3 rounded-xl bg-white border border-gray-200 focus:bg-white w-full outline-none text-sm';

// Yes / No answer of the SUT 4.2.70 report criteria (stored as "Yes" | "No"; empty = not answered yet).
const YesNoField: React.FC<{ value?: string; disabled?: boolean; onChange: (value: string) => void; 'aria-label'?: string }> = ({ value, disabled, onChange, 'aria-label': ariaLabel }) => (
  <select disabled={disabled} value={value || ''} onChange={(e) => onChange(e.target.value)} className={SELECT_CLASS} aria-label={ariaLabel}>
    <option value="">Select</option>
    <option value="Yes">Yes</option>
    <option value="No">No</option>
  </select>
);

// What the typed kappa/lambda ratio means under the SUT (abnormal if < 0.25 or > 1.62; with GFR < 45 abnormal from 2.0).
const FlcRatioHint: React.FC<{ ratioText?: string; gfrText?: string }> = ({ ratioText, gfrText }) => {
  const ratio = parseNum(ratioText);
  if (ratio === null) return null;
  const gfr = parseNum(gfrText);
  const status = flcStatusFromRatio(ratio, gfr);
  return (
    <div className={`text-xs mt-1 ${status === 'Normal' ? 'text-emerald-600' : 'text-red-600'}`}>
      SUT result: {status} (abnormal if &lt; 0.25 or {gfr !== null && gfr < 45 ? '≥ 2.0 (GFR < 45)' : '> 1.62'})
    </div>
  );
};

export type DoctorOption = {
  documentId: string;
  fullName: string;
  specialty?: string;
};

type PatientFormProps = {
  formData: PatientFormData;
  setFormData: React.Dispatch<React.SetStateAction<PatientFormData>>;
  cardiologists: DoctorOption[];
  showReportDates?: boolean;
  onLastReportDateChange?: (isoVal: string) => void;
  disabled?: boolean;
};

const PatientForm: React.FC<PatientFormProps> = ({
  formData,
  setFormData,
  cardiologists = [],
  showReportDates = false,
  onLastReportDateChange,
  disabled = false,
}) => {
  const safeData = formData || getDefaultPatientFormData();
  const clinical = safeData.clinicalFindings || defaultClinicalFindings;
  const redFlags = safeData.redFlagSymptoms || defaultRedFlags;
  const safeCardiologists = Array.isArray(cardiologists) ? cardiologists : [];

  const calculatedAge = calculateAgeFromDob(safeData.dateOfBirth);
  const currentTreatmentMonth = calculateCurrentTreatmentMonth(safeData.treatmentStartDate);



  const updateField = <K extends keyof PatientFormData>(field: K, value: PatientFormData[K]) => {
    setFormData((prev) => ({ ...(prev || getDefaultPatientFormData()), [field]: value }));
  };

  const handleDateOfBirthChange = (newDob: string) => {
    const calcAge = calculateAgeFromDob(newDob);
    setFormData((prev) => {
      const current = prev || getDefaultPatientFormData();
      const currentClinical = current.clinicalFindings || defaultClinicalFindings;
      if (calcAge !== null) {
        const isAge65OrMore = calcAge >= 65;
        return {
          ...current,
          dateOfBirth: newDob,
          clinicalFindings: {
            ...currentClinical,
            age65: isAge65OrMore,
            age65Value: String(calcAge),
          },
        };
      }
      return {
        ...current,
        dateOfBirth: newDob,
      };
    });
  };

  const updateClinicalFinding = (key: string, value: any) => {
    setFormData((prev) => {
      const current = prev || getDefaultPatientFormData();
      return {
        ...current,
        clinicalFindings: {
          ...(current.clinicalFindings || defaultClinicalFindings),
          [key]: value,
        },
      };
    });
  };

  // Typed multi-field update: used where one input changes more than one finding (genetics -> ATTRv basis, FLC ratio -> FLC status).
  const updateClinicalFindings = (patch: Partial<ClinicalFindings>) => {
    setFormData((prev) => {
      const current = prev || getDefaultPatientFormData();
      return {
        ...current,
        clinicalFindings: {
          ...(current.clinicalFindings || defaultClinicalFindings),
          ...patch,
        },
      };
    });
  };

  const updateRedFlag = (key: string, value: any) => {
    setFormData((prev) => {
      const current = prev || getDefaultPatientFormData();
      return {
        ...current,
        redFlagSymptoms: {
          ...(current.redFlagSymptoms || defaultRedFlags),
          [key]: value,
        },
      };
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Patient Information */}
      <Card className="bg-card rounded-lg border border-border shadow-none">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <User className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <span>Patient Information</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
                First Name <span className="text-red-600">*</span>
              </label>
              <Input aria-label="First Name"
                disabled={disabled}
                value={safeData.firstName}
                onChange={(e) => updateField('firstName', e.target.value)}
                placeholder="First Name"
                className="h-10 sm:h-auto rounded-xl"
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
                Last Name <span className="text-red-600">*</span>
              </label>
              <Input aria-label="Last Name"
                disabled={disabled}
                value={safeData.lastName}
                onChange={(e) => updateField('lastName', e.target.value)}
                placeholder="Last Name"
                className="h-10 sm:h-auto rounded-xl"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
                Gender <span className="text-red-600">*</span>
              </label>
              <select aria-label="Gender"
                disabled={disabled}
                value={safeData.gender}
                onChange={(e) => updateField('gender', e.target.value)}
                className="w-full h-10 px-3 border border-gray-300 rounded-xl text-sm sm:text-base bg-white"
              >
                <option value="">Select gender</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base flex items-center justify-between">
                <span>Date of Birth <span className="text-red-600">*</span></span>
                {calculatedAge !== null && (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-cyan-100 text-primary border border-cyan-200">
                    Age: {calculatedAge}
                  </span>
                )}
              </label>
              <DateOfBirthSelect aria-label="Date of Birth"
                disabled={disabled}
                value={safeData.dateOfBirth}
                onChange={handleDateOfBirthChange}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
                Contact Number <span className="text-red-600">*</span>
              </label>
              <Input aria-label="Contact Number"
                disabled={disabled}
                value={safeData.contactNumber}
                onChange={(e) => updateField('contactNumber', e.target.value)}
                placeholder="(+90) --- -- -- --"
                className="h-10 sm:h-auto rounded-xl"
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
                Email
              </label>
              <Input aria-label="Email"
                disabled={disabled}
                type="email"
                value={safeData.email}
                onChange={(e) => updateField('email', e.target.value)}
                placeholder="Enter email address"
                className="h-10 sm:h-auto rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
              Address
            </label>
            <Input aria-label="Address"
              disabled={disabled}
              value={safeData.address}
              onChange={(e) => updateField('address', e.target.value)}
              placeholder="Enter address"
              className="h-10 sm:h-auto rounded-xl"
            />
          </div>

          <div>
            <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
              Clinical Status
            </label>
            <Textarea aria-label="Clinical Status"
              disabled={disabled}
              value={safeData.clinicalStatus}
              onChange={(e) => updateField('clinicalStatus', e.target.value)}
              placeholder="Enter clinical status notes"
              className="rounded-xl resize-none"
              rows={3}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
                KVKK Consent Status
              </label>
              <select aria-label="KVKK Consent Status"
                disabled={disabled}
                value={safeData.kvkkConsentStatus}
                onChange={(e) => updateField('kvkkConsentStatus', e.target.value)}
                className="w-full h-10 px-3 border border-gray-300 rounded-xl text-sm sm:text-base bg-white"
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
                KVKK Consent At <span className="text-xs font-normal text-slate-500">(dd/mm/yyyy)</span>
              </label>
              <DateInputDdMmYyyy aria-label="KVKK Consent At (dd/mm/yyyy)"
                disabled={disabled}
                value={safeData.kvkkConsentAt}
                onChange={(isoVal) => updateField('kvkkConsentAt', isoVal)}
                className="rounded-xl"
              />
            </div>
          </div>

          <div>
            <label className="block text-gray-700 font-semibold mb-2 text-sm sm:text-base">
              Primary Cardiologist <span className="text-red-600">*</span>
            </label>
            <select aria-label="Primary Cardiologist"
              disabled={disabled}
              value={safeData.primaryCardiologistDocId}
              onChange={(e) => updateField('primaryCardiologistDocId', e.target.value)}
              className="w-full h-10 px-3 border border-gray-300 rounded-xl text-sm sm:text-base bg-white"
            >
              <option value="">Select a cardiologist</option>
              {safeCardiologists.map((doc, idx) => {
                const docVal = doc.documentId || (doc.id ? String(doc.id) : '');
                const docKey = docVal || `cardio-${idx}`;
                return (
                  <option key={docKey} value={docVal}>
                    {doc.fullName || `Doctor #${doc.id || idx + 1}`}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Caregiver Permission Section */}
          <div className="space-y-4 pt-2">
            <div className="flex items-start space-x-3 p-3 bg-gray-50 rounded-xl">
              <Checkbox
                aria-label="Permission to share caregiver information received"
                disabled={disabled}
                id="caregiverPermission"
                checked={safeData.allowCaregiver}
                onCheckedChange={(checked) => updateField('allowCaregiver', Boolean(checked))}
                className="mt-1"
              />
              <label htmlFor="caregiverPermission" className="text-gray-700 font-semibold text-sm sm:text-base leading-relaxed cursor-pointer">
                Permission to share caregiver information received
              </label>
            </div>

            {safeData.allowCaregiver && (
              <div className="space-y-4 p-4 bg-gray-50 rounded-xl border border-gray-100">
                <div>
                  <label className="block text-gray-700 font-semibold mb-2 text-sm">
                    Caregiver Name <span className="text-red-600">*</span>
                  </label>
                  <Input aria-label="Caregiver Name"
                    disabled={disabled}
                    value={safeData.caregiverName}
                    onChange={(e) => updateField('caregiverName', e.target.value)}
                    placeholder="Enter caregiver name"
                    className="rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-semibold mb-2 text-sm">
                    Caregiver Email
                  </label>
                  <Input aria-label="Caregiver Email"
                    disabled={disabled}
                    type="email"
                    value={safeData.caregiverEmail}
                    onChange={(e) => updateField('caregiverEmail', e.target.value)}
                    placeholder="Enter caregiver email"
                    className="rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-gray-700 font-semibold mb-2 text-sm">
                    Caregiver Phone <span className="text-red-600">*</span>
                  </label>
                  <Input aria-label="Caregiver Phone"
                    disabled={disabled}
                    type="tel"
                    value={safeData.caregiverPhone}
                    onChange={(e) => updateField('caregiverPhone', e.target.value)}
                    placeholder="Enter caregiver phone"
                    className="rounded-xl"
                  />
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 2. Clinical Findings */}
      <Card className="bg-card rounded-lg border border-border shadow-none">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <ClipboardList className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <span>Clinical Findings</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* LVH > 12 */}
          <div className="p-3 bg-gray-50 rounded-xl">
            <div className="flex items-center space-x-3 mb-2">
              <input aria-label="LVH > 12"
                disabled={disabled}
                type="checkbox"
                checked={clinical.lvh12}
                onChange={(e) => updateClinicalFinding('lvh12', e.target.checked)}
                className="w-5 h-5 flex-shrink-0"
              />
              <span className="font-semibold text-sm sm:text-base">LVH &gt; 12</span>
            </div>
            <div className="flex items-center space-x-2 ml-8">
              <Input aria-label="LVH value (mm)"
                disabled={disabled}
                value={clinical.lvh12Value}
                onChange={(e) => updateClinicalFinding('lvh12Value', e.target.value)}
                className="w-24 text-center h-9 rounded-xl"
                placeholder="Value"
              />
              <span className="text-sm">mm</span>
            </div>
          </div>

          {/* NT-proBNP / BNP */}
          <div className="p-3 bg-gray-50 rounded-xl">
            <div className="flex items-start space-x-3 mb-3">
              <input aria-label="NT-proBNP > 600 (or) BNP > 150"
                disabled={disabled}
                type="checkbox"
                checked={clinical.ntProBnp}
                onChange={(e) => updateClinicalFinding('ntProBnp', e.target.checked)}
                className="w-5 h-5 flex-shrink-0 mt-1"
              />
              <span className="font-semibold text-sm sm:text-base leading-tight">
                NT-proBNP &gt; 600 (or) BNP &gt; 150
              </span>
            </div>
            <div className="ml-8 space-y-3">
              <div className="flex items-center space-x-2">
                <Input aria-label="NT-proBNP (pg/mL)"
                  disabled={disabled}
                  value={clinical.ntProBnpValue}
                  onChange={(e) => updateClinicalFinding('ntProBnpValue', e.target.value)}
                  className="w-24 text-center h-9 rounded-xl"
                  placeholder="Value"
                />
                <span className="text-sm">pg/mL (NT-proBNP)</span>
              </div>
              <div className="flex items-center space-x-2">
                <Input aria-label="BNP (pg/mL)"
                  disabled={disabled}
                  value={clinical.bnpValue}
                  onChange={(e) => updateClinicalFinding('bnpValue', e.target.value)}
                  className="w-24 text-center h-9 rounded-xl"
                  placeholder="Value"
                />
                <span className="text-sm">pg/mL (BNP)</span>
              </div>
            </div>
          </div>

          {/* EF >= 40 */}
          <div className="p-3 bg-gray-50 rounded-xl">
            <div className="flex items-center space-x-3 mb-2">
              <input aria-label="EF >= 40"
                disabled={disabled}
                type="checkbox"
                checked={clinical.ef40}
                onChange={(e) => updateClinicalFinding('ef40', e.target.checked)}
                className="w-5 h-5 flex-shrink-0"
              />
              <span className="font-semibold text-sm sm:text-base">EF &gt;= 40</span>
            </div>
            <div className="flex items-center space-x-2 ml-8">
              <Input aria-label="EF value (%)"
                disabled={disabled}
                value={clinical.ef40Value}
                onChange={(e) => updateClinicalFinding('ef40Value', e.target.value)}
                className="w-24 text-center h-9 rounded-xl"
                placeholder="Value"
              />
              <span className="text-sm">%</span>
            </div>
          </div>

          {/* GFR > 30 */}
          <div className="p-3 bg-gray-50 rounded-xl">
            <div className="flex items-start space-x-3 mb-3">
              <input aria-label="GFR > 30 mL/min/1.73m²"
                disabled={disabled}
                type="checkbox"
                checked={clinical.gfr30}
                onChange={(e) => updateClinicalFinding('gfr30', e.target.checked)}
                className="w-5 h-5 flex-shrink-0 mt-1"
              />
              <span className="font-semibold text-sm sm:text-base leading-tight">
                GFR &gt; 30 mL/min/1.73m²
              </span>
            </div>
            <div className="ml-8 flex items-center space-x-2">
              <Input aria-label="GFR value (mL/min/1.73m²)"
                disabled={disabled}
                value={clinical.gfr30Value}
                onChange={(e) => updateClinicalFinding('gfr30Value', e.target.value)}
                className="w-24 text-center h-9 rounded-xl"
                placeholder="Value"
              />
              <span className="text-xs sm:text-sm">mL/min/1.73m²</span>
            </div>
          </div>

          {/* Age >= 65 */}
          <div className="p-3 bg-gray-50 rounded-xl">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center space-x-3">
                <input aria-label="Age >= 65"
                  disabled={disabled}
                  type="checkbox"
                  checked={clinical.age65}
                  onChange={(e) => updateClinicalFinding('age65', e.target.checked)}
                  className="w-5 h-5 flex-shrink-0 cursor-pointer"
                />
                <span className="font-semibold text-sm sm:text-base">Age &gt;= 65</span>
              </div>
              {calculatedAge !== null && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-teal-50 text-primary-hover border border-teal-200">
                  Calculated Age: {calculatedAge}
                </span>
              )}
            </div>
            <div className="flex items-center space-x-2 ml-8">
              <Input aria-label="Age (years)"
                disabled={disabled}
                value={clinical.age65Value}
                onChange={(e) => updateClinicalFinding('age65Value', e.target.value)}
                className="w-24 text-center h-9 rounded-xl"
                placeholder="Value"
              />
              <span className="text-sm">years</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Red Flag Symptoms — right after Clinical Findings */}
      <Card className="bg-card rounded-lg border border-border shadow-none">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <TriangleAlert className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <span>Red Flag Symptoms</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-start space-x-3 p-2">
            <input aria-label="ECG Hypovoltage"
              disabled={disabled}
              type="checkbox"
              checked={redFlags.ecgHypovoltage}
              onChange={(e) => updateRedFlag('ecgHypovoltage', e.target.checked)}
              className="w-5 h-5 flex-shrink-0 mt-1"
            />
            <span className="text-sm sm:text-base leading-relaxed">ECG Hypovoltage</span>
          </div>

          <div className="flex items-start space-x-3 p-2">
            <input aria-label="Pericardial Effusion"
              disabled={disabled}
              type="checkbox"
              checked={redFlags.pericardialEffusion}
              onChange={(e) => updateRedFlag('pericardialEffusion', e.target.checked)}
              className="w-5 h-5 flex-shrink-0 mt-1"
            />
            <span className="text-sm sm:text-base leading-relaxed">Pericardial Effusion</span>
          </div>

          <div className="flex items-start space-x-3 p-2">
            <input aria-label="Biatrial Dilation"
              disabled={disabled}
              type="checkbox"
              checked={redFlags.biatrialDilation}
              onChange={(e) => updateRedFlag('biatrialDilation', e.target.checked)}
              className="w-5 h-5 flex-shrink-0 mt-1"
            />
            <span className="text-sm sm:text-base leading-relaxed">Biatrial Dilation</span>
          </div>

          <div className="flex items-start space-x-3 p-2">
            <input aria-label="Thickening of the Interatrial Septum and Valves"
              disabled={disabled}
              type="checkbox"
              checked={redFlags.thickeningInteratrialSeptum}
              onChange={(e) => updateRedFlag('thickeningInteratrialSeptum', e.target.checked)}
              className="w-5 h-5 flex-shrink-0 mt-1"
            />
            <span className="text-sm sm:text-base leading-relaxed">
              Thickening of the Interatrial Septum and Valves
            </span>
          </div>

          <div className="flex items-start space-x-3 p-2">
            <input aria-label="5-5-5 Finding"
              disabled={disabled}
              type="checkbox"
              checked={redFlags.fiveFiveFiveFinding}
              onChange={(e) => updateRedFlag('fiveFiveFiveFinding', e.target.checked)}
              className="w-5 h-5 flex-shrink-0 mt-1"
            />
            <span className="text-sm sm:text-base leading-relaxed">5-5-5 Finding</span>
          </div>

          <div className="flex items-start space-x-3 p-2">
            <input aria-label="Diastolic Dysfunction with Increased Left Ventricular Filling Pressure"
              disabled={disabled}
              type="checkbox"
              checked={redFlags.diastolicDysfunction}
              onChange={(e) => updateRedFlag('diastolicDysfunction', e.target.checked)}
              className="w-5 h-5 flex-shrink-0 mt-1"
            />
            <span className="text-sm sm:text-base leading-relaxed">
              Diastolic Dysfunction with Increased Left Ventricular Filling Pressure
            </span>
          </div>

          <div className="flex items-start space-x-3 p-2">
            <input aria-label="Intolerance to Standard Heart Failure Treatment"
              disabled={disabled}
              type="checkbox"
              checked={redFlags.intoleranceHeartFailure}
              onChange={(e) => updateRedFlag('intoleranceHeartFailure', e.target.checked)}
              className="w-5 h-5 flex-shrink-0 mt-1"
            />
            <span className="text-sm sm:text-base leading-relaxed">
              Intolerance to Standard Heart Failure Treatment
            </span>
          </div>

          <div className="flex items-start space-x-3 p-2">
            <input aria-label="Spontaneous Resolution of Hypertension"
              disabled={disabled}
              type="checkbox"
              checked={redFlags.spontaneousResolutionHypertension}
              onChange={(e) => updateRedFlag('spontaneousResolutionHypertension', e.target.checked)}
              className="w-5 h-5 flex-shrink-0 mt-1"
            />
            <span className="text-sm sm:text-base leading-relaxed">
              Spontaneous Resolution of Hypertension
            </span>
          </div>

          <div className="flex items-start space-x-3 p-2">
            <input aria-label="TAVI / Aortic Stenosis"
              disabled={disabled}
              type="checkbox"
              checked={redFlags.taviAorticStenosis}
              onChange={(e) => updateRedFlag('taviAorticStenosis', e.target.checked)}
              className="w-5 h-5 flex-shrink-0 mt-1"
            />
            <span className="text-sm sm:text-base leading-relaxed">TAVI / Aortic Stenosis</span>
          </div>

          <div className="p-2">
            <div className="flex items-start space-x-3 mb-3">
              <input
                disabled={disabled}
                type="checkbox"
                checked={redFlags.other}
                aria-label="Other / Doctor's Comment"
                onChange={(e) => updateRedFlag('other', e.target.checked)}
                className="w-5 h-5 flex-shrink-0 mt-0.5"
              />
              <div className="flex-1">
                <span className="text-sm sm:text-base font-medium">Other / Doctor's Comment</span>
                <Textarea
                  disabled={disabled}
                  value={redFlags.otherValue}
                  onChange={(e) => updateRedFlag('otherValue', e.target.value)}
                  placeholder="Enter additional symptoms or doctor's comments"
                  aria-label="Other / Doctor's Comment notes"
                  className="mt-2 min-h-32 resize-none w-full rounded-xl"
                  rows={6}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 4. Echocardiography Findings (Cardiology) */}
      <Card className="bg-card rounded-lg border border-border shadow-none">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <HeartPulse className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <span>Echocardiography Findings (Cardiology)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Echo EF (%)</label>
              <Input aria-label="Echo EF (%)"
                disabled={disabled}
                type="number"
                value={clinical.echoEfValue || ''}
                onChange={(e) => updateClinicalFinding('echoEfValue', e.target.value)}
                placeholder="e.g. 50"
                className="rounded-xl"
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Echo IVS (mm)</label>
              <Input aria-label="Echo IVS (mm)"
                disabled={disabled}
                type="number"
                value={clinical.echoIvsValue || ''}
                onChange={(e) => updateClinicalFinding('echoIvsValue', e.target.value)}
                placeholder="e.g. 13"
                className="rounded-xl"
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Echo PW (mm)</label>
              <Input aria-label="Echo PW (mm)"
                disabled={disabled}
                type="number"
                value={clinical.echoPwValue || ''}
                onChange={(e) => updateClinicalFinding('echoPwValue', e.target.value)}
                placeholder="e.g. 12"
                className="rounded-xl"
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Echo LA (mm)</label>
              <Input aria-label="Echo LA (mm)"
                disabled={disabled}
                type="number"
                value={clinical.echoLaValue || ''}
                onChange={(e) => updateClinicalFinding('echoLaValue', e.target.value)}
                placeholder="e.g. 42"
                className="rounded-xl"
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Echo SDD</label>
              <select aria-label="Echo SDD"
                disabled={disabled}
                value={clinical.echoSddValue || ''}
                onChange={(e) => updateClinicalFinding('echoSddValue', e.target.value)}
                className="h-10 px-3 rounded-xl bg-white border border-gray-200 focus:bg-white w-full outline-none text-sm"
              >
                <option value="">Select SDD</option>
                <option value="Normal">Normal</option>
                <option value="Grade I">Grade I</option>
                <option value="Grade II">Grade II</option>
                <option value="Grade III">Grade III</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 5. Additional Specialty Findings */}
      <Card className="bg-card rounded-lg border border-border shadow-none">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Microscope className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <span>Other Specialty Findings</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Bone Scintigraphy (Grade)</label>
              <select aria-label="Bone Scintigraphy (Grade)"
                disabled={disabled}
                value={clinical.nmBoneScintigraphyGrade || ''}
                onChange={(e) => updateClinicalFinding('nmBoneScintigraphyGrade', e.target.value)}
                className="h-10 px-3 rounded-xl bg-white border border-gray-200 focus:bg-white w-full outline-none text-sm"
              >
                <option value="">Select Grade</option>
                <option value="Grade 0">Grade 0</option>
                <option value="Grade 1">Grade 1</option>
                <option value="Grade 2">Grade 2</option>
                <option value="Grade 3">Grade 3</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Genetics Anomaly</label>
              <select aria-label="Genetics Anomaly"
                disabled={disabled}
                value={clinical.geneticsAnomaly || ''}
                onChange={(e) =>
                  updateClinicalFindings({
                    geneticsAnomaly: e.target.value,
                    // The basis only applies to ATTRv; drop it when the result changes to anything else.
                    ...(e.target.value !== 'ATTRv' ? { attrvBasis: '' } : {}),
                  })
                }
                className="h-10 px-3 rounded-xl bg-white border border-gray-200 focus:bg-white w-full outline-none text-sm"
              >
                <option value="">Select Anomaly</option>
                <option value="ATTRv">ATTRv</option>
                <option value="ATTRwt">ATTRwt</option>
                <option value="None">None</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
            {clinical.geneticsAnomaly === 'ATTRv' && (
              <div className="md:col-span-2 xl:col-span-3">
                <label className="block text-gray-700 font-semibold mb-1 text-sm">
                  ATTRv basis (SUT 4.2.70) <span className="text-xs font-normal text-slate-500">— required for the first report</span>
                </label>
                <select aria-label="ATTRv basis (SUT 4.2.70) — required for the first report"
                  disabled={disabled}
                  value={clinical.attrvBasis || ''}
                  onChange={(e) => updateClinicalFindings({ attrvBasis: e.target.value })}
                  className={SELECT_CLASS}
                >
                  <option value="">Select basis</option>
                  {ATTRV_BASIS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Serum Immunofixation</label>
              <select aria-label="Serum Immunofixation"
                disabled={disabled}
                value={clinical.hemSerumImmunofixation || ''}
                onChange={(e) => updateClinicalFinding('hemSerumImmunofixation', e.target.value)}
                className="h-10 px-3 rounded-xl bg-white border border-gray-200 focus:bg-white w-full outline-none text-sm"
              >
                <option value="">Select Status</option>
                <option value="Normal">Normal</option>
                <option value="Abnormal">Abnormal</option>
                <option value="Not Done">Not Done</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Urine Immunofixation</label>
              <select aria-label="Urine Immunofixation"
                disabled={disabled}
                value={clinical.hemUrineImmunofixation || ''}
                onChange={(e) => updateClinicalFinding('hemUrineImmunofixation', e.target.value)}
                className="h-10 px-3 rounded-xl bg-white border border-gray-200 focus:bg-white w-full outline-none text-sm"
              >
                <option value="">Select Status</option>
                <option value="Normal">Normal</option>
                <option value="Abnormal">Abnormal</option>
                <option value="Not Done">Not Done</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Free Light Chain Analysis</label>
              <select aria-label="Free Light Chain Analysis"
                disabled={disabled}
                value={clinical.hemFreeLightChain || ''}
                onChange={(e) => updateClinicalFinding('hemFreeLightChain', e.target.value)}
                className="h-10 px-3 rounded-xl bg-white border border-gray-200 focus:bg-white w-full outline-none text-sm"
              >
                <option value="">Select Status</option>
                <option value="Normal">Normal</option>
                <option value="Abnormal">Abnormal</option>
                <option value="Not Done">Not Done</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Plasma Capillary Protein Electrophoresis</label>
              <select aria-label="Plasma Capillary Protein Electrophoresis"
                disabled={disabled}
                value={clinical.hemPlasmaElectrophoresis || ''}
                onChange={(e) => updateClinicalFindings({ hemPlasmaElectrophoresis: e.target.value })}
                className={SELECT_CLASS}
              >
                <option value="">Select Status</option>
                <option value="Normal">Normal</option>
                <option value="Abnormal">Abnormal</option>
                <option value="Not Done">Not Done</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">
                FLC kappa/lambda ratio <span className="text-xs font-normal text-slate-500">(optional)</span>
              </label>
              <Input aria-label="FLC kappa/lambda ratio (optional)"
                disabled={disabled}
                value={clinical.flcRatio || ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  const ratio = parseNum(raw);
                  // The ratio decides the status (SUT 4.2.70 (1)(b)(1)); keep the Free Light Chain dropdown in sync.
                  updateClinicalFindings(
                    ratio !== null
                      ? { flcRatio: raw, hemFreeLightChain: flcStatusFromRatio(ratio, parseNum(clinical.gfr30Value)) }
                      : { flcRatio: raw }
                  );
                }}
                placeholder="e.g. 0.89"
                className="rounded-xl"
              />
              <FlcRatioHint ratioText={clinical.flcRatio} gfrText={clinical.gfr30Value} />
            </div>
          </div>

          <div className="flex items-start space-x-3 mt-4 p-3 bg-gray-50 rounded-xl">
            <input
              disabled={disabled}
              type="checkbox"
              checked={clinical.hematologistExcluded === 'Yes'}
              aria-label="Hematology specialist excluded monoclonal gammopathy"
              onChange={(e) => updateClinicalFindings({ hematologistExcluded: e.target.checked ? 'Yes' : '' })}
              className="w-5 h-5 flex-shrink-0 mt-0.5"
            />
            <div>
              <span className="font-semibold text-sm sm:text-base">Hematology specialist excluded monoclonal gammopathy</span>
              <div className="text-xs text-slate-500 mt-0.5">
                SUT 4.2.70 (1)(c): tick only if a result above is Abnormal and a hematology specialist excluded monoclonal gammopathy.
                A test marked "Not Done" still blocks the report.
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 5b. Report Criteria (SUT 4.2.70) — the values the PDF report is checked against */}
      <Card className="bg-card rounded-lg border border-border shadow-none">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <FileCheck2 className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
            <span>Report Criteria (SUT 4.2.70)</span>
          </CardTitle>
          <p className="text-xs text-slate-500 mt-1">
            The PDF report is issued only when every criterion for that report is met. First report: all criteria. Reports 2 and later:
            GFR, severe liver failure, 6-minute walk, NYHA. 5th report (15th month): the same criteria plus no HF hospitalization and no
            IV-diuretic ER visit in the last 6 months (month 9 to month 15). Enter what is known now; missing values can be added later from Patient Details.
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">6-Minute Walk Distance (m) — must be &gt; 100</label>
              <Input aria-label="6-Minute Walk Distance (m) — must be > 100"
                disabled={disabled}
                value={clinical.walk6mDistance || ''}
                onChange={(e) => updateClinicalFindings({ walk6mDistance: e.target.value })}
                placeholder="e.g. 180"
                className="rounded-xl"
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">NYHA Functional Class — must be I–III</label>
              <select aria-label="NYHA Functional Class — must be I–III"
                disabled={disabled}
                value={clinical.nyhaClass || ''}
                onChange={(e) => updateClinicalFindings({ nyhaClass: e.target.value })}
                className={SELECT_CLASS}
              >
                <option value="">Select Class</option>
                <option value="I">I</option>
                <option value="II">II</option>
                <option value="III">III</option>
                <option value="IV">IV</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Severe Liver Failure — must be No (reports 2+)</label>
              <YesNoField aria-label="Severe Liver Failure — must be No (reports 2+)"
                disabled={disabled}
                value={clinical.severeLiverFailure}
                onChange={(v) => updateClinicalFindings({ severeLiverFailure: v })}
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Heart Failure Treatment in the Last Year (ICD-10) — Yes (first report)</label>
              <YesNoField aria-label="Heart Failure Treatment in the Last Year (ICD-10) — Yes (first report)"
                disabled={disabled}
                value={clinical.hfTreatmentLastYear}
                onChange={(v) => updateClinicalFindings({ hfTreatmentLastYear: v })}
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">Liver and/or Heart Transplant — must be No (first report)</label>
              <YesNoField aria-label="Liver and/or Heart Transplant — must be No (first report)"
                disabled={disabled}
                value={clinical.liverOrHeartTransplant}
                onChange={(v) => updateClinicalFindings({ liverOrHeartTransplant: v })}
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">
                Modified BMI (mg/dl) = BMI × serum albumin, calculated by the physician — must be &gt; 600 (first report)
              </label>
              <Input aria-label="Modified BMI (mg/dl) = BMI × serum albumin, calculated by the physician — must be > 600 (first report)"
                disabled={disabled}
                value={clinical.modifiedBmi || ''}
                onChange={(e) => updateClinicalFindings({ modifiedBmi: e.target.value })}
                placeholder="e.g. 1250"
                className="rounded-xl"
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">HF Hospitalization, last 6 months (month 9–15) — must be No (5th report)</label>
              <YesNoField aria-label="HF Hospitalization, last 6 months (month 9–15) — must be No (5th report)"
                disabled={disabled}
                value={clinical.hospitalizationLast6M}
                onChange={(v) => updateClinicalFindings({ hospitalizationLast6M: v })}
              />
            </div>
            <div>
              <label className="block text-gray-700 font-semibold mb-1 text-sm">IV Diuretic ER Visit, last 6 months (month 9–15) — must be No (5th report)</label>
              <YesNoField aria-label="IV Diuretic ER Visit, last 6 months (month 9–15) — must be No (5th report)"
                disabled={disabled}
                value={clinical.ivDiureticErLast6M}
                onChange={(v) => updateClinicalFindings({ ivDiureticErLast6M: v })}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 6. Report Deadlines (when showReportDates is enabled) — placed after
          all clinical data entry, not before it, so the patient's own data is
          captured first. */}
      {showReportDates && (
        <Card className="bg-card rounded-lg border border-border shadow-none">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
              <CalendarClock className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              <span>Report Deadlines</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-1.5 text-gray-700 font-semibold mb-2 text-sm">
                  Last Report Date <span className="text-xs font-normal text-slate-500">(dd/mm/yyyy)</span>
                  <FieldTooltip text="The date the most recently filed report covers. Updating this also marks the most recently passed treatment reminder as addressed — there is no separate action to acknowledge a treatment reminder." />
                </label>
                <DateInputDdMmYyyy aria-label="Last Report Date (dd/mm/yyyy)"
                  value={safeData.lastReportDate}
                  onChange={(isoVal) => {
                    updateField('lastReportDate', isoVal);
                    if (onLastReportDateChange) onLastReportDateChange(isoVal);
                  }}
                  className="rounded-xl"
                />
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-gray-700 font-semibold mb-2 text-sm">
                  Next Renewal Date <span className="text-xs font-normal text-slate-500">(dd/mm/yyyy)</span> <span className="text-red-600">*</span>
                  <FieldTooltip text="Automatically set to Last Report Date + 3 calendar months. Drives the report renewal warnings shown on the dashboard and Report Tracker — adjust it manually only if the renewal date is genuinely different." />
                </label>
                <DateInputDdMmYyyy aria-label="Next Renewal Date (dd/mm/yyyy)"
                  value={safeData.reportDeadline}
                  onChange={(isoVal) => updateField('reportDeadline', isoVal)}
                  className="rounded-xl"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 6b. Treatment Follow-Up (when showReportDates is enabled) */}
      {showReportDates && (
        <Card className="bg-card rounded-lg border border-border shadow-none">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Pill className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              <span>Treatment Follow-Up</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="flex items-center gap-1.5 text-gray-700 font-semibold mb-2 text-sm">
                  Patient Type <span className="text-red-600">*</span>
                  <FieldTooltip text="New Patient or Continuing Patient — determines the treatment milestone schedule used to calculate treatment reminders." />
                </label>
                <select aria-label="Patient Type"
                  disabled={disabled}
                  value={safeData.patientType}
                  onChange={(e) => updateField('patientType', e.target.value)}
                  className="w-full h-10 px-3 border border-gray-300 rounded-xl text-sm sm:text-base bg-white"
                >
                  <option value="">Select patient type</option>
                  {PATIENT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-gray-700 font-semibold mb-2 text-sm">
                  Treatment Start Date <span className="text-xs font-normal text-slate-500">(dd/mm/yyyy)</span> <span className="text-red-600">*</span>
                  <FieldTooltip text="The baseline date Current Treatment Month and all treatment reminders are calculated from." />
                </label>
                <DateInputDdMmYyyy aria-label="Treatment Start Date (dd/mm/yyyy)"
                  disabled={disabled}
                  value={safeData.treatmentStartDate}
                  onChange={(isoVal) => updateField('treatmentStartDate', isoVal)}
                  className="rounded-xl"
                />
              </div>
            </div>

            {currentTreatmentMonth !== null && (
              <div className="flex items-center gap-2 px-3 py-2 bg-cyan-50 border border-cyan-200 rounded-xl w-fit">
                <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  Current Treatment Month:
                  <FieldTooltip text="Calculated automatically from Treatment Start Date. Not editable." />
                </span>
                <span className="text-sm font-bold text-primary">Month {currentTreatmentMonth}</span>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* 7. Treatment Details (when showReportDates is enabled) — placed last:
          a free-text wrap-up filled in after the structured clinical data
          above, not in the middle of it. */}
      {showReportDates && (
        <Card className="bg-card rounded-lg border border-border shadow-none">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Pill className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              <span>Treatment Details</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div>
              <label className="flex items-center gap-1.5 text-gray-700 font-semibold mb-2 text-sm">
                Treatment Details
                <span className="text-xs font-normal text-slate-500">(required before the report can be generated)</span>
                <FieldTooltip text="Free-text notes about the patient's treatment, included in the generated PDF report." />
              </label>
              <Textarea aria-label="Treatment Details (required before the report can be generated)"
                disabled={disabled}
                value={safeData.treatmentDetails}
                onChange={(e) => updateField('treatmentDetails', e.target.value)}
                placeholder="Enter treatment-related information to include in the patient report"
                className="min-h-24 resize-none rounded-xl"
                rows={4}
              />
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default PatientForm;
