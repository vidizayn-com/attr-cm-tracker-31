
import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useNavigate } from 'react-router-dom';
import Layout from '@/components/Layout';
import { useUser } from '@/contexts/UserContext';
import { toast } from 'sonner';
import { Shield, ShieldCheck, ShieldX, Loader2, User, Phone, Building2, Save, ArrowLeft, Mail, Bell, BellOff, Send } from 'lucide-react';
import { strapiGet, strapiPost } from '@/lib/strapiClient';


interface Hospital {
  id: number;
  documentId: string;
  name: string;
}

const ProfileEdit = () => {
  const navigate = useNavigate();
  const { currentUser, updateConsent, updateEmailNotifications, updateProfile, refreshUser } = useUser();
  const [consentToggle, setConsentToggle] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);
  const [emailNotifToggle, setEmailNotifToggle] = useState(true);
  const [savingEmailNotif, setSavingEmailNotif] = useState(false);
  const [saving, setSaving] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('');
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [loadingHospitals, setLoadingHospitals] = useState(true);

  useEffect(() => {
    if (currentUser) {
      setConsentToggle(currentUser.dataSharingConsent);
      setEmailNotifToggle(currentUser.emailNotificationsEnabled);
      setPhoneNumber(currentUser.phone || '');
      setSelectedHospitalId(currentUser.hospitalData?.id?.toString() || '');
    }
  }, [currentUser]);

  // Load hospitals list from authenticated endpoint
  useEffect(() => {
    const loadHospitals = async () => {
      try {
        const data = await strapiGet<any[]>('/api/auth/doctor/institutions');
        if (Array.isArray(data)) {
          setHospitals(data.map((h: any) => ({ id: h.id, documentId: h.documentId, name: h.name })));
        }
      } catch (e) {
        console.error('Failed to load hospitals:', e);
        toast.error('Failed to load hospitals');
      } finally {
        setLoadingHospitals(false);
      }
    };
    loadHospitals();
  }, []);

  // Format phone: 0XXX XXX XX XX
  const formatPhone = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 15);
    if (digits.startsWith('+')) return digits;
    if (digits.length <= 4) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
    if (digits.length <= 9) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 9)} ${digits.slice(9)}`;
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhoneNumber(e.target.value);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updateData: { phone?: string; hospitalId?: number } = {};

      // Check if phone changed
      const cleanPhone = phoneNumber.replace(/\D/g, '');
      if (cleanPhone && cleanPhone !== currentUser?.phone?.replace(/\D/g, '')) {
        updateData.phone = cleanPhone;
      }

      // Check if hospital changed
      if (selectedHospitalId && selectedHospitalId !== currentUser?.hospitalData?.id?.toString()) {
        updateData.hospitalId = Number(selectedHospitalId);
      }

      if (Object.keys(updateData).length > 0) {
        const success = await updateProfile(updateData);
        if (success) {
          toast.success("Profile updated successfully!");
        } else {
          toast.error("Failed to update profile.");
        }
      } else {
        toast.info("No changes to save.");
      }
    } catch (e) {
      toast.error("Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    navigate(-1);
  };

  const handleConsentChange = async (checked: boolean) => {
    setSavingConsent(true);
    const success = await updateConsent(checked);
    if (success) {
      setConsentToggle(checked);
      toast.success(checked ? "Data sharing consent granted." : "Data sharing consent revoked.");
    }
    setSavingConsent(false);
  };

  const handleEmailNotifChange = async (checked: boolean) => {
    setSavingEmailNotif(true);
    const success = await updateEmailNotifications(checked);
    if (success) {
      setEmailNotifToggle(checked);
      toast.success(checked ? "Email notifications enabled." : "Email notifications disabled.");
    }
    setSavingEmailNotif(false);
  };

  const [sendingDigest, setSendingDigest] = useState(false);

  const handleSendDigestNow = async () => {
    setSendingDigest(true);
    try {
      const result = await strapiPost<{ sent: boolean; message: string }>('/api/auth/doctor/trigger-weekly-digest', {});
      if (result.sent) {
        toast.success(result.message);
      } else {
        toast.info(result.message);
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to send weekly reminder digest");
    } finally {
      setSendingDigest(false);
    }
  };

  if (!currentUser) {
    return (
      <Layout>
        <div className="container mx-auto p-6 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto p-6 max-w-4xl">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold mb-2" style={{ color: 'hsl(var(--foreground))' }}>Edit Profile</h1>
          <p className="text-gray-600">Update your professional information</p>
        </div>

        {/* Profile Form */}
        <Card className="bg-white/90 backdrop-blur-sm rounded-3xl border-none shadow-lg mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-[hsl(var(--primary-soft))] flex items-center justify-center">
                <User className="w-5 h-5 text-[hsl(var(--primary))]" />
              </div>
              <span>Professional Information</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Full Name */}
            <div>
              <label className="block text-gray-700 font-semibold mb-2">Full Name</label>
              <Input
                value={currentUser.name}
                disabled
                className="h-12 text-base bg-gray-50"
              />
              <p className="text-xs text-gray-500 mt-1">Contact admin to change your name</p>
            </div>

            {/* Email Address (Disabled / Read-only) */}
            <div>
              <label className="block text-gray-700 font-semibold mb-2">Email Address</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Mail className="w-4 h-4 text-gray-500" />
                </div>
                <Input
                  value={currentUser.email || ''}
                  disabled
                  className="pl-10 h-12 text-base bg-gray-50 text-gray-700 cursor-not-allowed"
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">Contact admin to change your email address</p>
            </div>

            {/* Specialty */}
            <div>
              <label className="block text-gray-700 font-semibold mb-2">Specialty</label>
              <Input
                value={currentUser.role}
                disabled
                className="h-12 text-base bg-gray-50"
              />
              <p className="text-xs text-gray-500 mt-1">Contact admin to change your specialty</p>
            </div>

            {/* Phone (editable) */}
            <div>
              <label className="block text-gray-700 font-semibold mb-2">Phone Number</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Phone className="w-4 h-4 text-gray-500" />
                </div>
                <Input
                  type="tel"
                  value={phoneNumber.startsWith('+') ? phoneNumber : formatPhone(phoneNumber)}
                  onChange={handlePhoneChange}
                  className="pl-10 h-12 text-base"
                  placeholder="0555 111 22 33"
                />
              </div>
            </div>

            {/* Hospital (editable dropdown) */}
            <div>
              <label className="flex items-center gap-2 text-gray-700 font-semibold mb-2">
                <Building2 className="w-4 h-4 text-[hsl(var(--primary))]" />
                Hospital
              </label>
              {currentUser.hospital && (
                <div className="flex items-center gap-2 mb-2 px-3 py-2 bg-[hsl(var(--primary-soft))] rounded-lg border border-[hsl(var(--primary)/0.2)]">
                  <Building2 className="w-4 h-4 text-[hsl(var(--primary))]" />
                  <span className="text-sm font-medium text-[hsl(var(--primary-hover))]">
                    Current: {currentUser.hospital}
                  </span>
                </div>
              )}
              {loadingHospitals ? (
                <div className="flex items-center gap-2 text-gray-500 h-12">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="text-sm">Loading hospitals...</span>
                </div>
              ) : (
                <Select value={selectedHospitalId} onValueChange={setSelectedHospitalId}>
                  <SelectTrigger className="h-12 text-base">
                    <SelectValue placeholder="Select a hospital" />
                  </SelectTrigger>
                  <SelectContent>
                    {hospitals.map(h => (
                      <SelectItem key={h.id} value={h.id.toString()}>
                        {h.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex justify-end gap-3 pt-6">
              <Button
                onClick={handleCancel}
                variant="outline"
                className="h-11 px-6 rounded-xl border-slate-300 hover:bg-slate-800 hover:text-white hover:border-slate-800"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                disabled={saving}
                className="bg-[hsl(var(--primary))] hover:bg-[hsl(var(--primary-hover))] text-white h-11 px-6 rounded-xl shadow-sm transition-all"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 mr-2" />
                    Save Changes
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Data Sharing Consent Section */}
        <Card className="bg-white/90 backdrop-blur-sm rounded-3xl border-none shadow-lg">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Shield className="w-6 h-6 text-[hsl(var(--primary))]" />
              <span>Data Sharing Consent</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
              <p className="text-sm text-gray-700 mb-3">
                By granting consent, your patient statistics will be transparently shared with the
                Digital Cardiology Association and will be visible in the admin panel.
              </p>
              <p className="text-xs text-gray-500 italic">
                You can change this setting at any time.
              </p>
            </div>

            <div className="flex items-center justify-between p-4 bg-white rounded-xl border border-gray-200">
              <div className="flex items-start space-x-3">
                <Checkbox
                  id="dataSharingConsent"
                  checked={consentToggle}
                  onCheckedChange={(checked) => handleConsentChange(checked as boolean)}
                  disabled={savingConsent}
                  className="mt-1"
                />
                <label htmlFor="dataSharingConsent" className="cursor-pointer">
                  <div className="font-semibold text-gray-800">
                    I consent to share my data with the association
                  </div>
                  <div className="text-xs text-gray-500 mt-1">
                    Patient statistics will be visible in the admin panel
                  </div>
                </label>
              </div>
              <div className="flex-shrink-0 ml-4">
                {consentToggle ? (
                  <div className="flex items-center gap-1 text-green-600">
                    <ShieldCheck className="w-5 h-5" />
                    <span className="text-xs font-medium">Active</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 text-gray-500">
                    <ShieldX className="w-5 h-5" />
                    <span className="text-xs font-medium">Inactive</span>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Email Notifications Section */}
        <Card className="bg-white/90 backdrop-blur-sm rounded-3xl border-none shadow-lg mt-6">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Bell className="w-6 h-6 text-[hsl(var(--primary))]" />
              <span>Email Notifications</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="bg-gray-50 rounded-xl p-4 border border-gray-200">
              <p className="text-sm text-gray-700 mb-3">
                Receive email notifications for patient assignments, treatment follow-ups, report reminders,
                and other workflow updates.
              </p>
              <p className="text-xs text-gray-500 italic">
                This does not affect your login verification code emails — those are always sent.
                You can change this setting at any time.
              </p>
            </div>

            <div className="flex items-center justify-between p-4 bg-white rounded-xl border border-gray-200">
              <div className="flex items-start space-x-3">
                <Checkbox
                  id="emailNotifications"
                  checked={emailNotifToggle}
                  onCheckedChange={(checked) => handleEmailNotifChange(checked as boolean)}
                  disabled={savingEmailNotif}
                  className="mt-1"
                />
                <label htmlFor="emailNotifications" className="cursor-pointer">
                  <div className="font-semibold text-gray-800">
                    I want to receive optional email notifications
                  </div>
                  <div className="text-xs text-gray-500 mt-1">
                    Workflow updates only — login verification codes always send regardless
                  </div>
                </label>
              </div>
              <div className="flex-shrink-0 ml-4">
                {emailNotifToggle ? (
                  <div className="flex items-center gap-1 text-green-600">
                    <Bell className="w-5 h-5" />
                    <span className="text-xs font-medium">Active</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 text-gray-500">
                    <BellOff className="w-5 h-5" />
                    <span className="text-xs font-medium">Inactive</span>
                  </div>
                )}
              </div>
            </div>

            {currentUser.role === 'Cardiology' && (
              <div className="flex items-center justify-between p-4 bg-[hsl(var(--primary-soft))] rounded-xl border border-[hsl(var(--primary)/0.15)]">
                <div>
                  <div className="font-semibold text-gray-800 text-sm">Weekly Reminder Digest</div>
                  <div className="text-xs text-gray-500 mt-1">
                    Preview the weekly summary of your Follow Up patients needing a treatment or report
                    reminder — sent by email every Monday. Sending a preview here does not affect your
                    regular Monday email.
                  </div>
                </div>
                <Button
                  onClick={handleSendDigestNow}
                  disabled={sendingDigest}
                  variant="outline"
                  size="sm"
                  className="ml-4 flex-shrink-0 rounded-lg border-[hsl(var(--primary)/0.25)]"
                >
                  {sendingDigest ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Send Now
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
};

export default ProfileEdit;
