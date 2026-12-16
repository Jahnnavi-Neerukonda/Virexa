export const DEMO_USER = {
  uid: 'demo_user_Jahnavi',
  displayName: 'Jahnavi',
  email: 'jahnavi@demo.virexa.health',
  photoURL: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200',
  isDemo: true
};

export const DEMO_PROFILE = {
  uid: 'demo_user_Jahnavi',
  displayName: 'Jahnavi',
  email: 'jahnavi@demo.virexa.health',
  age: 32,
  gender: 'Female',
  bloodType: 'O+',
  height: '164 cm',
  weight: '72 kg',
  allergies: ['Penicillin'],
  conditions: ['Mild Asthma', 'Seasonal Allergic Rhinitis'],
  medications: [
    { title: 'Albuterol Inhaler', dosage: '90mcg 2 puffs', frequency: 'Daily / As needed', refillDate: '2026-08-15' },
    { title: 'Cetirizine', dosage: '10mg', frequency: 'Daily (Evening)', refillDate: '2026-09-01' }
  ],
  primaryPhysician: {
    name: 'Dr. Emily Carter',
    specialty: 'Internal Medicine & Pulmonology',
    facility: 'Cedar Sinai Medical Center',
    phone: '+1 (555) 234-5678'
  },
  emergencyContact: {
    name: 'Renuka',
    relation: 'Sister',
    phone: '+1 (555) 019-2834'
  },
  insurance: {
    provider: 'Aetna Health Gold',
    policyNumber: 'AET-992810-X'
  },
  isDemo: true,
  createdAt: '2026-01-15T08:00:00.000Z'
};
