import { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, FileText, MessageSquare, Flag,
  BarChart2, Settings, ScrollText, LogOut, Menu, X, Shield, BadgeCheck
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const navItems = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/posts', label: 'Posts', icon: FileText },
  { to: '/admin/comments', label: 'Comments', icon: MessageSquare },
  { to: '/admin/reports', label: 'Reports', icon: Flag },
  { to: '/admin/moderation', label: 'Moderation', icon: Shield },
  { to: '/admin/verification', label: 'Verification', icon: BadgeCheck },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart2 },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
  { to: '/admin/audit-logs', label: 'Audit Logs', icon: ScrollText },
];

const roleBadgeColor = (role) => {
  const map = {
    SuperAdmin: 'bg-purple-100 text-purple-700',
    Admin: 'bg-blue-100 text-blue-700',
    Moderator: 'bg-orange-100 text-orange-700',
    Support: 'bg-green-100 text-green-700',
    AnalyticsViewer: 'bg-gray-100 text-gray-600',
  };
  return map[role] || 'bg-gray-100 text-gray-500';
};

function SidebarContent({ user, logout, onClose }) {
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/signin');
  };

  const adminRole = user?.adminRoles?.[0] || user?.role || 'Admin';

  return (
    <div className="flex flex-col h-full">
      {/* Logo / Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-[#ece8de]">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#da5c40]" />
          <span className="font-bold text-[#1c1c1e] text-base tracking-tight">Admin Panel</span>
        </div>
        {onClose && (
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[#edeae3] text-[#71717a]">
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onClose}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
                isActive
                  ? 'bg-[#edeae3] text-black font-semibold'
                  : 'text-[#3f3f46] hover:bg-[#f2efe8] font-medium'
              }`
            }
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-4 py-4 border-t border-[#ece8de] space-y-3">
        {user && (
          <div className="flex items-center gap-3">
            {user.avatar ? (
              <img src={user.avatar} alt={user.username} className="w-8 h-8 rounded-full object-cover" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#edeae3] flex items-center justify-center text-xs font-bold text-[#3f3f46]">
                {(user.displayName || user.username || 'A')[0].toUpperCase()}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[#1c1c1e] truncate">
                {user.displayName || user.username}
              </p>
              <span className={`inline-block text-xs px-1.5 py-0.5 rounded-md font-medium ${roleBadgeColor(adminRole)}`}>
                {adminRole}
              </span>
            </div>
          </div>
        )}
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 w-full px-3 py-2 rounded-xl text-sm text-[#3f3f46] hover:bg-[#f2efe8] transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </div>
    </div>
  );
}

export default function AdminLayout() {
  const { user, logout, loading } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!loading && (!user || (!user.adminRoles?.length && user.role !== 'admin' && user.role !== 'superadmin'))) {
      // Allow if user has any adminRoles array OR if role string is an admin role
      const hasAdminAccess =
        (Array.isArray(user?.adminRoles) && user.adminRoles.length > 0) ||
        ['admin', 'superadmin', 'Admin', 'SuperAdmin', 'Moderator', 'Support', 'AnalyticsViewer'].includes(user?.role);
      if (!hasAdminAccess) {
        navigate('/', { replace: true });
      }
    }
  }, [user, loading, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#faf9f5] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#da5c40] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#faf9f5] overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-60 flex-shrink-0 bg-white border-r border-[#ece8de]">
        <SidebarContent user={user} logout={logout} />
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-60 bg-white h-full shadow-xl flex flex-col">
            <SidebarContent user={user} logout={logout} onClose={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Header */}
        <header className="bg-white border-b border-[#ece8de] px-5 py-3.5 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <button
              className="md:hidden p-2 rounded-xl hover:bg-[#edeae3] text-[#3f3f46]"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-semibold text-[#1c1c1e] text-base">Admin Dashboard</h1>
          </div>
          <div className="flex items-center gap-3">
            {user?.avatar ? (
              <img src={user.avatar} alt={user.username} className="w-8 h-8 rounded-full object-cover" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#edeae3] flex items-center justify-center text-xs font-bold text-[#3f3f46]">
                {(user?.displayName || user?.username || 'A')[0]?.toUpperCase()}
              </div>
            )}
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto bg-[#faf9f5] p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
