import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { dataService } from '../services/dataService';
import { 
  User, 
  Mail, 
  ShieldCheck, 
  Droplet, 
  Heart, 
  AlertTriangle, 
  Phone, 
  Building, 
  Save, 
  CheckCircle,
  Loader2,
  Sparkles
} from 'lucide-react';

export default function Profile() {
  const { currentUser, userProfile, setUserProfile, logout, isDemoMode } = useAuth();
  const [profileData, setProfileData] = useState({
    displayName: '',
    email: '',
    bloodType: '',
    age: '',
    gender: '',
    height: '',
    weight: '',
    allergies: [],
    conditions: [],
    medications: [],
    emergencyContact: { name: '', relation: '', phone: '' },
    insurance: { provider: '', policyNumber: '' }
  });

  const [allergiesInput, setAllergiesInput] = useState('');
  const [conditionsInput, setConditionsInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    async function fetchProfile() {
      if (currentUser?.uid) {
        const isDemo = isDemoMode || currentUser?.isDemo || currentUser?.uid?.startsWith('demo');
        const data = await dataService.getUserProfile(currentUser.uid, isDemo) || userProfile || {};
        
        setProfileData({
          displayName: currentUser.displayName || data.displayName || (isDemo ? 'Jahnavi' : 'Patient'),
          email: currentUser.email || data.email || (isDemo ? 'jahnavi@demo.virexa.health' : ''),
          bloodType: data.bloodType ?? (isDemo ? 'O+' : ''),
          age: data.age ?? (isDemo ? 32 : ''),
          gender: data.gender ?? (isDemo ? 'Female' : ''),
          height: data.height ?? (isDemo ? '164 cm' : ''),
          weight: data.weight ?? (isDemo ? '72 kg' : ''),
          allergies: Array.isArray(data.allergies) ? data.allergies : (isDemo ? ['Penicillin'] : []),
          conditions: Array.isArray(data.conditions) ? data.conditions : (isDemo ? ['Mild Asthma', 'Seasonal Allergic Rhinitis'] : []),
          medications: Array.isArray(data.medications) ? data.medications : [],
          emergencyContact: data.emergencyContact || (isDemo ? { name: 'Renuka', relation: 'Sister', phone: '+1 (555) 019-2834' } : { name: '', relation: '', phone: '' }),
          insurance: data.insurance || (isDemo ? { provider: 'Aetna Health Gold', policyNumber: 'AET-992810-X' } : { provider: '', policyNumber: '' })
        });

        const initAllergies = Array.isArray(data.allergies) ? data.allergies : (isDemo ? ['Penicillin'] : []);
        const initConditions = Array.isArray(data.conditions) ? data.conditions : (isDemo ? ['Mild Asthma', 'Seasonal Allergic Rhinitis'] : []);
        setAllergiesInput(initAllergies.join(', '));
        setConditionsInput(initConditions.join(', '));
      }
    }
    fetchProfile();
  }, [currentUser, userProfile, isDemoMode]);

  const handleSave = async () => {
    if (!currentUser?.uid) return;
    setIsSaving(true);

    const updated = {
      ...profileData,
      allergies: allergiesInput.split(',').map(s => s.trim()).filter(Boolean),
      conditions: conditionsInput.split(',').map(s => s.trim()).filter(Boolean),
      updatedAt: new Date().toISOString()
    };

    await dataService.saveUserProfile(currentUser.uid, updated, isDemoMode);
    setUserProfile(updated);
    setIsSaving(false);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 4000);
  };

  return (
    <div className="profile-page page-body">
      <div className="page-header-box flex-between">
        <div>
          <h2>Patient Profile & Clinical Settings</h2>
          <p>Manage your health parameters, biometrics, emergency contacts, and settings.</p>
        </div>

        <button 
          onClick={handleSave} 
          disabled={isSaving}
          className="btn btn-primary"
        >
          {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          <span>{isSaving ? 'Saving...' : 'Save Profile'}</span>
        </button>
      </div>

      {saveSuccess && (
        <div className="success-banner">
          <CheckCircle size={18} className="text-emerald" />
          <span>Profile saved successfully!</span>
        </div>
      )}

      <div className="profile-grid">
        {/* Left Column: Patient Account & Identity */}
        <div className="virexa-card profile-identity-card">
          <div className="avatar-header-box">
            <img 
              src={currentUser?.photoURL || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200'} 
              alt={currentUser?.displayName || 'User Avatar'} 
              className="large-profile-avatar"
            />
            <div className="identity-text">
              <h3>{currentUser?.displayName || profileData.displayName || 'Jahnavi'}</h3>
              <span className="email-label">{currentUser?.email || profileData.email}</span>
              <span className={`badge mt-1 ${isDemoMode ? 'badge-amber' : 'badge-teal'}`}>
                {isDemoMode ? 'Interactive Demo Mode' : 'Firebase Auth User'}
              </span>
            </div>
          </div>

          <div className="identity-meta-list">
            <div className="meta-line">
              <ShieldCheck size={16} className="text-teal" />
              <span>User ID: <code className="uid-code">{currentUser?.uid || 'demo_user_jahnavi'}</code></span>
            </div>
            <div className="meta-line">
              <Mail size={16} className="text-cyan" />
              <span>{currentUser?.email || 'jahnavi@demo.virexa.health'}</span>
            </div>
          </div>

          <button onClick={logout} className="btn btn-secondary logout-btn-full mt-3">
            Sign Out of Virexa Account
          </button>
        </div>

        {/* Right Column: Biometrics & Clinical Parameters Form */}
        <div className="right-settings-column">
          {/* Biometrics Card */}
          <div className="virexa-card settings-card">
            <div className="card-title-row">
              <Heart size={18} className="text-cyan" />
              <h3>Vitals & Biometrics</h3>
            </div>

            <div className="form-grid-3">
              <div className="input-group">
                <label>Blood Group</label>
                <input 
                  type="text" 
                  value={profileData.bloodType} 
                  onChange={(e) => setProfileData({ ...profileData, bloodType: e.target.value })}
                  placeholder="e.g. O+" 
                  className="input-field"
                />
              </div>

              <div className="input-group">
                <label>Age</label>
                <input 
                  type="text" 
                  value={profileData.age} 
                  onChange={(e) => setProfileData({ ...profileData, age: e.target.value })}
                  placeholder="e.g. 32" 
                  className="input-field"
                />
              </div>

              <div className="input-group">
                <label>Gender</label>
                <input 
                  type="text" 
                  value={profileData.gender} 
                  onChange={(e) => setProfileData({ ...profileData, gender: e.target.value })}
                  placeholder="Gender" 
                  className="input-field"
                />
              </div>

              <div className="input-group">
                <label>Height</label>
                <input 
                  type="text" 
                  value={profileData.height} 
                  onChange={(e) => setProfileData({ ...profileData, height: e.target.value })}
                  placeholder="e.g. 175 cm" 
                  className="input-field"
                />
              </div>

              <div className="input-group">
                <label>Weight</label>
                <input 
                  type="text" 
                  value={profileData.weight} 
                  onChange={(e) => setProfileData({ ...profileData, weight: e.target.value })}
                  placeholder="e.g. 72 kg" 
                  className="input-field"
                />
              </div>
            </div>
          </div>

          {/* Allergies & Chronic Conditions */}
          <div className="virexa-card settings-card mt-4">
            <div className="card-title-row">
              <AlertTriangle size={18} className="text-amber" />
              <h3>Allergies & Chronic Conditions</h3>
            </div>

            <div className="form-grid-2">
              <div className="input-group">
                <label>Known Allergies (comma separated)</label>
                <input 
                  type="text" 
                  value={allergiesInput}
                  onChange={(e) => setAllergiesInput(e.target.value)}
                  placeholder="e.g. Penicillin" 
                  className="input-field"
                />
              </div>

              <div className="input-group">
                <label>Chronic Conditions (comma separated)</label>
                <input 
                  type="text" 
                  value={conditionsInput}
                  onChange={(e) => setConditionsInput(e.target.value)}
                  placeholder="e.g. Mild Asthma, Rhinitis" 
                  className="input-field"
                />
              </div>
            </div>
          </div>

          {/* Emergency Contact */}
          <div className="virexa-card settings-card mt-4">
            <div className="card-title-row">
              <Phone size={18} className="text-teal" />
              <h3>Emergency Contact Protocol</h3>
            </div>

            <div className="form-grid-3">
              <div className="input-group">
                <label>Contact Name</label>
                <input 
                  type="text" 
                  value={profileData.emergencyContact?.name || ''} 
                  onChange={(e) => setProfileData({
                    ...profileData, 
                    emergencyContact: { ...profileData.emergencyContact, name: e.target.value }
                  })}
                  placeholder="Emergency contact name" 
                  className="input-field"
                />
              </div>

              <div className="input-group">
                <label>Relation</label>
                <input 
                  type="text" 
                  value={profileData.emergencyContact?.relation || ''} 
                  onChange={(e) => setProfileData({
                    ...profileData, 
                    emergencyContact: { ...profileData.emergencyContact, relation: e.target.value }
                  })}
                  placeholder="Relation (e.g. Spouse)" 
                  className="input-field"
                />
              </div>

              <div className="input-group">
                <label>Phone Number</label>
                <input 
                  type="text" 
                  value={profileData.emergencyContact?.phone || ''} 
                  onChange={(e) => setProfileData({
                    ...profileData, 
                    emergencyContact: { ...profileData.emergencyContact, phone: e.target.value }
                  })}
                  placeholder="+1 (555) 019-2834" 
                  className="input-field"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .profile-page {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .profile-grid {
          display: grid;
          grid-template-columns: 320px 1fr;
          gap: 24px;
        }

        .profile-identity-card {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .avatar-header-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 12px;
        }

        .large-profile-avatar {
          width: 80px;
          height: 80px;
          border-radius: 20px;
          object-fit: cover;
          border: 2px solid var(--sage);
        }

        .identity-text h3 {
          font-size: 1.15rem;
          font-weight: 700;
        }

        .email-label {
          font-size: 0.85rem;
          color: var(--text-secondary);
        }

        .identity-meta-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
          padding-top: 14px;
          border-top: 1px solid var(--border-light);
          font-size: 0.86rem;
        }

        .meta-line {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .uid-code {
          font-size: 0.8rem;
          color: var(--primary-hover);
          word-break: break-all;
        }

        .logout-btn-full {
          width: 100%;
        }

        .settings-card {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .card-title-row {
          display: flex;
          align-items: center;
          gap: 8px;
          border-bottom: 1px solid var(--border-light);
          padding-bottom: 10px;
        }

        .card-title-row h3 {
          font-size: 1rem;
          font-weight: 700;
        }

        .form-grid-3 {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 14px;
        }

        .form-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 14px;
        }

        .input-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .input-group label {
          font-size: 0.84rem;
          font-weight: 600;
          color: var(--text-secondary);
        }

        .input-field {
          background: var(--cream);
          border: 1px solid var(--border-light);
          border-radius: 8px;
          padding: 10px 12px;
          min-height: 42px;
          color: var(--text-primary);
          font-size: 0.94rem;
        }
        .input-field:focus {
          border-color: var(--primary);
        }

        @media (max-width: 900px) {
          .profile-grid {
            grid-template-columns: 1fr;
          }
          .form-grid-3, .form-grid-2 {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
