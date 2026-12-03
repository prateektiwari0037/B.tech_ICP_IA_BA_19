import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import ToastContainer from './components/common/Toast';
import AppLayout from './components/layout/AppLayout';
import { AuthProvider } from './context/AuthContext';
import Admin from './pages/Admin';
import Challenge from './pages/Challenge';
import ChallengeFriend from './pages/ChallengeFriend';
import Game from './pages/Game';
import Home from './pages/Home';
import Leaderboard from './pages/Leaderboard';
import Learn from './pages/Learn';
import LocalGame from './pages/LocalGame';
import Login from './pages/Login';
import PlayAI from './pages/PlayAI';
import Profile from './pages/Profile';
import Review from './pages/Review';
import Signup from './pages/Signup';
import Watch from './pages/Watch';
import AdminRoute from './routes/AdminRoute';
import ProtectedRoute from './routes/ProtectedRoute';

function NotFoundPage() {
  return (
    <AppLayout>
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="font-mono-tabular text-5xl font-bold text-[#F5A524]">404</p>
        <h1 className="mt-3 text-xl font-semibold text-[var(--text-primary)]">Page not found</h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          The arena page you requested does not exist.
        </p>
        <Link
          to="/"
          className="mt-6 inline-block rounded-lg bg-[#F5A524] px-5 py-2.5 text-sm font-semibold text-[#161512] hover:bg-[#ffb43b]"
        >
          Back to Lobby
        </Link>
      </div>
    </AppLayout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route
            path="/game/:id"
            element={
              <ProtectedRoute>
                <Game />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai"
            element={
              <ProtectedRoute>
                <PlayAI />
              </ProtectedRoute>
            }
          />
          <Route path="/local" element={<LocalGame />} />
          <Route path="/learn" element={<Learn />} />
          <Route path="/challenge" element={<ChallengeFriend />} />
          <Route path="/challenge/:code" element={<Challenge />} />
          <Route path="/review/:gameId" element={<Review />} />
          <Route path="/watch/:id" element={<Watch />} />
          <Route path="/u/:username" element={<Profile />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <Admin />
              </AdminRoute>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        <ToastContainer />
      </AuthProvider>
    </BrowserRouter>
  );
}
