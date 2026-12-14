import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./components/AppLayout";
import LoginPage from "./modules/auth/LoginPage";
import RegisterPage from "./modules/auth/RegisterPage";
import AuthPage from "./modules/auth/AuthPage";
import HomePage from "./modules/Home/HomePage";
import { useAuth } from "./context/AuthContext";

const PostDetailsPage = lazy(() => import("./modules/posts/PostDetailsPage"));
const ProfilePage = lazy(() => import("./modules/users/ProfilePage"));
const NotificationPage = lazy(() => import("./modules/notifications/NotificationPage"));
const MessagePage = lazy(() => import("./modules/messages/MessagePage"));
const ExplorePage = lazy(() => import("./modules/explore/ExplorePage"));
const SettingsPage = lazy(() => import("./modules/settings/SettingsPage"));
const BookmarksPage = lazy(() => import("./modules/bookmarks/BookmarksPage"));
const HashtagPage = lazy(() => import("./modules/tagging/HashtagPage"));
const ProfessionalSettingsPage = lazy(() => import("./modules/professional/ProfessionalSettingsPage"));
const CreatorDashboardPage = lazy(() => import("./modules/professional/CreatorDashboardPage"));
const VerificationRequestPage = lazy(() => import("./modules/professional/VerificationRequestPage"));
const AdminVerificationPage = lazy(() => import("./modules/professional/AdminVerificationPage"));
const NotificationPreferencesPage = lazy(() => import("./modules/notifications/NotificationPreferencesPage"));
const SecurityCenterPage = lazy(() => import("./modules/security/SecurityCenterPage"));
const AdminModerationPage = lazy(() => import("./modules/security/AdminModerationPage"));
const AdminLayout = lazy(() => import("./modules/admin/AdminLayout"));
const AdminLoginPage = lazy(() => import("./modules/admin/AdminLoginPage"));
const AdminOverviewPage = lazy(() => import("./modules/admin/AdminOverviewPage"));
const AdminUsersPage = lazy(() => import("./modules/admin/AdminUsersPage"));
const AdminReportsPage = lazy(() => import("./modules/admin/AdminReportsPage"));
const AdminPostsPage = lazy(() => import("./modules/admin/AdminPostsPage"));
const AdminAnalyticsPage = lazy(() => import("./modules/admin/AdminAnalyticsPage"));
const AdminSettingsPage = lazy(() => import("./modules/admin/AdminSettingsPage"));
const AdminAuditLogsPage = lazy(() => import("./modules/admin/AdminAuditLogsPage"));
const AdminCommentsPage = lazy(() => import("./modules/admin/AdminCommentsPage"));

const PageLoader = () => (
  <div className="flex min-h-[40vh] items-center justify-center p-8">
    <div className="h-7 w-7 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-900 dark:border-neutral-700 dark:border-t-white" />
  </div>
);

export default function App() {
  const { user } = useAuth();

  return (
    <Suspense fallback={<PageLoader />}>
    <Routes>
      {/* Public Auth Routes: if already authenticated, take directly to home */}
      <Route
        path="/signin"
        element={user ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        path="/login"
        element={<Navigate to="/signin" replace />}
      />
      <Route
        path="/signup"
        element={user ? <Navigate to="/" replace /> : <RegisterPage />}
      />
      <Route
        path="/register"
        element={<Navigate to="/signup" replace />}
      />
      <Route
        path="/forgot-password"
        element={user ? <Navigate to="/" replace /> : <AuthPage initialMode="forgot" />}
      />
      <Route
        path="/reset-password"
        element={user ? <Navigate to="/" replace /> : <AuthPage initialMode="reset" />}
      />
      <Route path="/admin/login" element={<AdminLoginPage />} />

      {/* Authenticated Shell */}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<HomePage />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/hashtag/:tag" element={<HashtagPage />} />
        <Route path="/bookmarks" element={<BookmarksPage />} />
        <Route path="/post/:postId" element={<PostDetailsPage />} />
        <Route path="/u/:username" element={<ProfilePage />} /> 
        <Route path="/notifications" element={<NotificationPage />} />
        <Route path="/messages" element={<MessagePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/settings/notifications" element={<NotificationPreferencesPage />} />
        <Route path="/settings/security" element={<SecurityCenterPage />} />
        <Route path="/settings/professional" element={<ProfessionalSettingsPage />} />
        <Route path="/settings/verification" element={<VerificationRequestPage />} />
        <Route path="/dashboard/professional" element={<CreatorDashboardPage />} />
      </Route>

      {/* Admin Dashboard Shell */}
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<AdminOverviewPage />} />
        <Route path="users" element={<AdminUsersPage />} />
        <Route path="posts" element={<AdminPostsPage />} />
        <Route path="comments" element={<AdminCommentsPage />} />
        <Route path="reports" element={<AdminReportsPage />} />
        <Route path="analytics" element={<AdminAnalyticsPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
        <Route path="verification" element={<AdminVerificationPage />} />
        <Route path="moderation" element={<AdminModerationPage />} />
        <Route path="audit-logs" element={<AdminAuditLogsPage />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
