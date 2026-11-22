import React, { useEffect } from 'react';
import RegisterPage from './pages/RegisterPage';
import LoginPage from './pages/LoginPage';
import AdminLoginPage from './pages/AdminLoginPage';
import AdminDashboard from './pages/AdminDashboard';
import UserDashboard from './pages/UserDashboard';

const ROLE_HOME = {
  super_admin: '/super-admin',
  admin: '/admin',
  user: '/user',
};

function getAuthenticatedUser() {
  try {
    const raw = localStorage.getItem('vaultx_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.username && parsed.role ? parsed : null;
  } catch {
    return null;
  }
}

function ProtectedRoute({ allowedRoles, loginPath = '/login', children }) {
  const user = getAuthenticatedUser();

  useEffect(() => {
    if (!user) {
      window.location.replace(loginPath);
      return;
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      window.location.replace(ROLE_HOME[user.role] || loginPath);
    }
  }, [user, allowedRoles, loginPath]);

  if (!user || (allowedRoles && !allowedRoles.includes(user.role))) {
    return null;
  }

  return children;
}

export default function App() {
  const path = window.location.pathname.toLowerCase();
  const isAdminHost = window.location.hostname.toLowerCase().startsWith('admin.');

  if (path === '/admin/login' || path === '/admin-login') {
    return <AdminLoginPage />;
  }
  if (path === '/login') {
    return isAdminHost ? <AdminLoginPage /> : <LoginPage />;
  }
  if (path === '/user') {
    return (
      <ProtectedRoute allowedRoles={['user', 'admin', 'super_admin']} loginPath="/login">
        <UserDashboard />
      </ProtectedRoute>
    );
  }
  if (path === '/admin' || (isAdminHost && (path === '/' || path === ''))) {
    return (
      <ProtectedRoute allowedRoles={['admin', 'super_admin']} loginPath="/admin/login">
        <AdminDashboard role="admin" />
      </ProtectedRoute>
    );
  }
  if (path === '/super-admin') {
    return (
      <ProtectedRoute allowedRoles={['super_admin']} loginPath="/admin/login">
        <AdminDashboard role="super_admin" />
      </ProtectedRoute>
    );
  }

  return <RegisterPage />;
}
