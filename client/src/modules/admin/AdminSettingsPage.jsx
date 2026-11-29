import { useState, useEffect } from 'react';
import { Save, X } from 'lucide-react';
import { fetchSettings, updateSettings } from './admin.api';

function Toggle({ checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
        checked ? 'bg-[#da5c40]' : 'bg-[#d4d0c8]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

function Toast({ message, type, onDismiss }) {
  useEffect(() => { const t = setTimeout(onDismiss, 3500); return () => clearTimeout(t); }, [onDismiss]);
  return (
    <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 ${type === 'error' ? 'bg-red-600 text-white' : 'bg-[#1c1c1e] text-white'}`}>
      {message}
      <button onClick={onDismiss}><X className="w-4 h-4" /></button>
    </div>
  );
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState({
    registrationEnabled: true,
    maintenanceMode: false,
    verificationEnabled: true,
    uploadMaxSizeMB: 10,
    platformAnnouncement: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (message, type = 'success') => setToast({ message, type });

  useEffect(() => {
    (async () => {
      try {
        const data = await fetchSettings();
        setSettings(prev => ({ ...prev, ...data }));
      } catch (e) {
        showToast(e?.response?.data?.message || 'Failed to load settings', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSettings(settings);
      showToast('Settings saved successfully');
    } catch (e) {
      showToast(e?.response?.data?.message || 'Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="bg-white rounded-2xl border border-[#ece8de] p-5">
            <div className="h-4 bg-[#edeae3] rounded w-32 mb-2" />
            <div className="h-8 bg-[#edeae3] rounded w-full" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />}

      <div>
        <h2 className="text-xl font-bold text-[#1c1c1e]">Platform Settings</h2>
        <p className="text-sm text-[#71717a]">Configure platform-wide settings</p>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        {/* Toggle settings */}
        <div className="bg-white rounded-2xl border border-[#ece8de] divide-y divide-[#f2efe8]">
          {[
            { key: 'registrationEnabled', label: 'Registration Enabled', desc: 'Allow new users to sign up' },
            { key: 'maintenanceMode', label: 'Maintenance Mode', desc: 'Show maintenance page to regular users' },
            { key: 'verificationEnabled', label: 'Email Verification', desc: 'Require email verification for new accounts' },
          ].map(({ key, label, desc }) => (
            <div key={key} className="flex items-center justify-between px-5 py-4">
              <div>
                <p className="font-medium text-[#1c1c1e] text-sm">{label}</p>
                <p className="text-xs text-[#71717a] mt-0.5">{desc}</p>
              </div>
              <Toggle
                checked={!!settings[key]}
                onChange={val => setSettings(prev => ({ ...prev, [key]: val }))}
              />
            </div>
          ))}
        </div>

        {/* Number input */}
        <div className="bg-white rounded-2xl border border-[#ece8de] p-5 space-y-2">
          <label className="block text-sm font-medium text-[#1c1c1e]">Upload Max Size (MB)</label>
          <p className="text-xs text-[#71717a]">Maximum file upload size in megabytes</p>
          <input
            type="number"
            min="1"
            max="500"
            value={settings.uploadMaxSizeMB}
            onChange={e => setSettings(prev => ({ ...prev, uploadMaxSizeMB: parseInt(e.target.value) || 10 }))}
            className="w-full border border-[#ece8de] rounded-xl px-4 py-2.5 text-sm text-[#1c1c1e] focus:outline-none focus:border-[#da5c40]"
          />
        </div>

        {/* Text input */}
        <div className="bg-white rounded-2xl border border-[#ece8de] p-5 space-y-2">
          <label className="block text-sm font-medium text-[#1c1c1e]">Platform Announcement</label>
          <p className="text-xs text-[#71717a]">Shown as a banner to all users (leave blank to hide)</p>
          <textarea
            rows={3}
            value={settings.platformAnnouncement}
            onChange={e => setSettings(prev => ({ ...prev, platformAnnouncement: e.target.value }))}
            placeholder="Enter announcement text…"
            className="w-full border border-[#ece8de] rounded-xl px-4 py-2.5 text-sm text-[#1c1c1e] focus:outline-none focus:border-[#da5c40] resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#1c1c1e] text-white text-sm font-medium hover:bg-black disabled:opacity-60 transition-colors"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving…' : 'Save Settings'}
        </button>
      </form>
    </div>
  );
}
