import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./components/AppLayout";
import LoginPage from "./modules/auth/LoginPage";
import RegisterPage from "./modules/auth/RegisterPage";
import AuthPage from "./modules/auth/AuthPage";
import PostDetailsPage from "./modules/posts/PostDetailsPage";
import ProfilePage from "./modules/users/ProfilePage";
import NotificationPage from "./modules/notifications/NotificationPage";
import MessagePage from "./modules/messages/MessagePage";
import HomePage from "./modules/Home/HomePage";
import ExplorePage from "./modules/explore/ExplorePage";
import SettingsPage from "./modules/settings/SettingsPage";
import BookmarksPage from "./modules/bookmarks/BookmarksPage";
import AdminLayout from "./modules/admin/AdminLayout";
import AdminLoginPage from "./modules/admin/AdminLoginPage";
import AdminOverviewPage from "./modules/admin/AdminOverviewPage";
import AdminUsersPage from "./modules/admin/AdminUsersPage";
import AdminReportsPage from "./modules/admin/AdminReportsPage";
import AdminPostsPage from "./modules/admin/AdminPostsPage";
import AdminAnalyticsPage from "./modules/admin/AdminAnalyticsPage";
import AdminSettingsPage from "./modules/admin/AdminSettingsPage";
import AdminAuditLogsPage from "./modules/admin/AdminAuditLogsPage";
import AdminCommentsPage from "./modules/admin/AdminCommentsPage";
import { useAuth } from "./context/AuthContext";

export default function App() {
  const { user } = useAuth();

  return (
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
        <Route path="/bookmarks" element={<BookmarksPage />} />
        <Route path="/post/:postId" element={<PostDetailsPage />} />
        <Route path="/u/:username" element={<ProfilePage />} /> 
        <Route path="/notifications" element={<NotificationPage />} />
        <Route path="/messages" element={<MessagePage />} />
        <Route path="/settings" element={<SettingsPage />} />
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
        <Route path="audit-logs" element={<AdminAuditLogsPage />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
