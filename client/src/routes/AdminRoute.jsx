import { Navigate, useLocation } from 'react-router-dom';
import Loader from '../components/common/Loader';
import ErrorState from '../components/common/ErrorState';
import { useAuthStore } from '../store/authStore';

export default function AdminRoute({ children }) {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isInitialized = useAuthStore((s) => s.isInitialized);

  if (!isInitialized) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader label="Verifying permissions..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user?.role !== 'admin') {
    return (
      <div className="mx-auto max-w-xl py-16 px-4">
        <ErrorState
          title="Access Restricted"
          message="Administrator privileges are required to view this dashboard."
        />
      </div>
    );
  }

  return children;
}
