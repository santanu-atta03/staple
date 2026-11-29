import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, Eye, EyeOff } from 'lucide-react';
import { adminLogin } from './admin.api';
import { useAuth } from '../../context/AuthContext';

export default function AdminLoginPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Already admin — redirect
  if (user && (Array.isArray(user.adminRoles) ? user.adminRoles.length > 0 : ['admin', 'superadmin', 'Admin', 'SuperAdmin', 'Moderator', 'Support', 'AnalyticsViewer'].includes(user.role))) {
    navigate('/admin', { replace: true });
    return null;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!identity.trim() || !password) {
      setError('Please enter your email/username and password.');
      return;
    }
    setLoading(true);
    try {
      const result = await adminLogin(identity.trim(), password);
      const token = result.accessToken || result.data?.accessToken;
      if (token) {
        localStorage.setItem('staple_access_token', token);
        if (result.user || result.data?.user) {
          localStorage.setItem('staple_user', JSON.stringify(result.user || result.data.user));
        }
      }
      window.location.href = '/admin';
    } catch (e) {
      setError(e?.response?.data?.message || 'Login failed. Check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#faf9f5] flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Card */}
        <div className="bg-white rounded-2xl border border-[#ece8de] p-8 shadow-sm space-y-6">
          {/* Logo */}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#f5f3ee] mb-1">
              <Shield className="w-6 h-6 text-[#da5c40]" />
            </div>
            <h1 className="text-xl font-bold text-[#1c1c1e]">Admin Portal</h1>
            <p className="text-sm text-[#71717a]">Sign in to access the admin dashboard</p>
          </div>

          {/* Error */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-600">
              {error}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label className="block text-sm font-medium text-[#3f3f46]">Email or Username</label>
              <input
                type="text"
                value={identity}
                onChange={e => setIdentity(e.target.value)}
                placeholder="admin@example.com"
                autoComplete="username"
                className="w-full border border-[#ece8de] rounded-xl px-4 py-2.5 text-sm text-[#1c1c1e] focus:outline-none focus:border-[#da5c40] bg-white"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-sm font-medium text-[#3f3f46]">Password</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full border border-[#ece8de] rounded-xl px-4 py-2.5 pr-10 text-sm text-[#1c1c1e] focus:outline-none focus:border-[#da5c40] bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717a] hover:text-[#3f3f46]"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-[#1c1c1e] text-white text-sm font-semibold hover:bg-black disabled:opacity-60 transition-colors"
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-[#71717a] mt-4">
          <a href="/" className="hover:underline">← Back to app</a>
        </p>
      </div>
    </div>
  );
}
