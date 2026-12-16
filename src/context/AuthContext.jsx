import React, { createContext, useContext, useState, useEffect } from 'react';
import { 
  signInWithGoogle, 
  signOutUser, 
  subscribeToAuthChanges 
} from '../services/authService';
import { getUserProfile, saveUserProfile } from '../services/firestoreService';
import { DEMO_USER, DEMO_PROFILE } from '../mock';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [authNotification, setAuthNotification] = useState(null);

  useEffect(() => {
    let isMounted = true;

    try {
      const unsubscribe = subscribeToAuthChanges(async (firebaseUser) => {
        if (!isMounted) return;

        try {
          if (firebaseUser) {
            const userPayload = {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName || 'Patient',
              email: firebaseUser.email,
              photoURL: firebaseUser.photoURL || '',
              isDemo: false
            };

            setCurrentUser(userPayload);
            setIsLoggedIn(true);
            setIsDemoMode(false);

            const profile = await getUserProfile(firebaseUser.uid);
            if (isMounted) {
              if (profile) {
                setUserProfile(profile);
              } else {
                const initialProfile = {
                  uid: firebaseUser.uid,
                  displayName: firebaseUser.displayName || 'Patient',
                  email: firebaseUser.email,
                  bloodType: '',
                  age: null,
                  gender: '',
                  height: '',
                  weight: '',
                  allergies: [],
                  conditions: [],
                  medications: [],
                  emergencyContact: { name: '', relation: '', phone: '' },
                  createdAt: new Date().toISOString()
                };
                await saveUserProfile(firebaseUser.uid, initialProfile);
                setUserProfile(initialProfile);
              }
            }
          } else {
            if (!isDemoMode && isMounted) {
              setCurrentUser(null);
              setUserProfile(null);
              setIsLoggedIn(false);
            }
          }
        } catch (err) {
          console.warn('[AuthContext] Auth state sync notice:', err);
        } finally {
          if (isMounted) setLoading(false);
        }
      });

      return () => {
        isMounted = false;
        if (typeof unsubscribe === 'function') unsubscribe();
      };
    } catch (authInitErr) {
      console.warn('[AuthContext] Firebase auth listener unavailable, enabling Demo Mode failover:', authInitErr);
      if (isMounted) {
        enableDemoMode('Firebase service not configured. Demo Mode enabled automatically.');
        setLoading(false);
      }
    }
  }, []);

  /**
   * Enable Demo Mode with  pre-loaded clinical profile
   */
  const enableDemoMode = (notificationMsg = 'Demo Mode active with pre-loaded patient records (Jahnavi).') => {
    setCurrentUser(DEMO_USER);
    setUserProfile(DEMO_PROFILE);
    setIsLoggedIn(true);
    setIsDemoMode(true);
    setAuthNotification(notificationMsg);
    setTimeout(() => setAuthNotification(null), 6000);
  };

  /**
   * Google Sign-In with guaranteed finally block clearing loading state
   */
  const loginWithGoogle = async () => {
    setLoading(true);
    setAuthNotification(null);

    try {
      const result = await signInWithGoogle();
      if (result.success && result.user) {
        const userPayload = {
          uid: result.user.uid,
          displayName: result.user.displayName || 'Patient',
          email: result.user.email,
          photoURL: result.user.photoURL || '',
          isDemo: false
        };

        setCurrentUser(userPayload);
        setIsLoggedIn(true);
        setIsDemoMode(false);

        const profile = await getUserProfile(result.user.uid);
        if (profile) {
          setUserProfile(profile);
        }

        return { success: true, user: userPayload };
      } else {
        console.warn('[AuthContext] Google sign-in failed, failing over to Demo Mode:', result.error);
        enableDemoMode('Google authentication failed. Entered Demo Mode automatically.');
        return { success: false, error: result.error, demoFallback: true };
      }
    } catch (error) {
      console.error('[AuthContext] Google Sign-In Exception:', error);
      enableDemoMode('Authentication service error. Demo Mode enabled automatically.');
      return { success: false, error: error.message || 'Authentication failed', demoFallback: true };
    } finally {
      // REQUIREMENT 1: Always reset loading state in a finally block
      setLoading(false);
    }
  };

  /**
   * Logout user and reset state
   */
  const logout = async () => {
    setLoading(true);
    try {
      await signOutUser();
    } catch (err) {
      console.warn('[AuthContext] Logout notice:', err);
    } finally {
      setCurrentUser(null);
      setUserProfile(null);
      setIsLoggedIn(false);
      setIsDemoMode(false);
      setLoading(false);
    }
  };

  const updateUserProfileState = async (newProfile) => {
    if (isDemoMode) {
      setUserProfile(prev => ({ ...prev, ...newProfile }));
      return;
    }
    if (currentUser?.uid) {
      await saveUserProfile(currentUser.uid, newProfile);
      setUserProfile(newProfile);
    }
  };

  const value = {
    currentUser,
    userProfile,
    isLoggedIn,
    isDemoMode,
    loading,
    authNotification,
    loginWithGoogle,
    enableDemoMode,
    logout,
    setUserProfile: updateUserProfileState
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
