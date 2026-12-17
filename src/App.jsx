import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import Navbar from './components/common/Navbar';
import Sidebar from './components/common/Sidebar';

// Pages
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import UploadRecords from './pages/UploadRecords';
import Timeline from './pages/Timeline';
import AskHealthPilot from './pages/AskHealthPilot';
import Profile from './pages/Profile';
import Consultations from './pages/Consultations';

/**
 * Main Layout Shell featuring persistent Sidebar and Navbar with Outlet for page rendering.
 */
function MainLayout() {
  return (
    <div className="app-container">
      <Sidebar />
      <div className="main-content">
        <Navbar />
        <Outlet />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Full Screen Login Page */}
          <Route path="/login" element={<Login />} />

          {/* Main App Layout with Sidebar, Navbar & Outlet */}
          <Route element={<MainLayout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/upload" element={<UploadRecords />} />
            <Route path="/timeline" element={<Timeline />} />
            <Route path="/consultations" element={<Consultations />} />
            <Route path="/ask-healthpilot" element={<AskHealthPilot />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
