export const DEMO_CONDITIONS = [
  'Mild Asthma',
  'Seasonal Allergic Rhinitis'
];

export const DEMO_ACTIVE_TREATMENTS = [
  {
    id: 'dt_1',
    userId: 'demo_user_alex_johnson',
    title: 'Albuterol Inhaler',
    type: 'Inhaler',
    dosage: '90mcg 2 puffs',
    frequency: 'Daily / As needed',
    instructions: 'Inhale 2 puffs every 4-6 hours as needed for shortness of breath or before exercise.',
    refillDate: '2026-08-15',
    prescribedBy: 'Dr. Emily Carter',
    status: 'active'
  },
  {
    id: 'dt_2',
    userId: 'demo_user_alex_johnson',
    title: 'Cetirizine 10mg',
    type: 'Tablet',
    dosage: '10mg',
    frequency: 'Daily (Evening)',
    instructions: 'Take 1 tablet orally every evening with water for seasonal allergic rhinitis symptoms.',
    refillDate: '2026-09-01',
    prescribedBy: 'Dr. Robert Vance',
    status: 'active'
  }
];

export const DEMO_CONSULTATIONS = [
  {
    id: 'dc_1',
    userId: 'demo_user_alex_johnson',
    doctorName: 'Dr. Emily Carter',
    specialty: 'Internal Medicine',
    facility: 'Cedar Sinai Medical Center',
    date: '2026-07-20',
    reasonForVisit: 'Routine Annual Checkup & Spirometry Baseline',
    diagnosis: 'Mild Asthma (Well-Controlled), Normal Sinus Rhythm',
    clinicalNotes: 'Patient reports well-controlled asthma with occasional exercise-induced symptoms. Spirometry FEV1 at 92% predicted. Vital signs stable (BP 118/76, HR 72, SpO2 99%). Maintain current Albuterol regimen.',
    status: 'completed'
  },
  {
    id: 'dc_2',
    userId: 'demo_user_alex_johnson',
    doctorName: 'Dr. Robert Vance',
    specialty: 'Allergy & Immunology Specialist',
    facility: 'Metro Allergy Clinic',
    date: '2026-06-15',
    reasonForVisit: 'Seasonal Rhinitis & Penicillin Allergy Verification',
    diagnosis: 'Seasonal Allergic Rhinitis, Confirmed Penicillin Hypersensitivity',
    clinicalNotes: 'IgE antibody screen positive for pollen allergens. Penicillin allergy confirmed; avoid all Beta-lactam antibiotics. Prescribed Cetirizine 10mg daily.',
    status: 'completed'
  },
  {
    id: 'dc_3',
    userId: 'demo_user_alex_johnson',
    doctorName: 'Dr. Sarah Jenkins',
    specialty: 'Pulmonology Specialist',
    facility: 'Cedar Sinai Respiratory Clinic',
    date: '2026-05-10',
    reasonForVisit: 'Respiratory Follow-up & Asthma Control Test',
    diagnosis: 'Mild Intermittent Asthma Baseline',
    clinicalNotes: 'Asthma Control Test score 24/25 (Well Controlled). Peak expiratory flow rate 520 L/min. Continue rescue inhaler as needed.',
    status: 'completed'
  }
];

export const DEMO_LAB_REPORTS = [
  {
    id: 'dl_1',
    userId: 'demo_user_alex_johnson',
    title: 'Complete Blood Count (CBC) with Differential',
    category: 'Lab Report',
    date: '2026-07-15',
    doctor: 'Dr. Emily Carter',
    facility: 'Quest Diagnostics Regional Lab',
    summary: 'WBC 6.5 x10^3/uL (Normal), RBC 4.8 x10^6/uL (Normal), Hemoglobin 15.2 g/dL (Optimal), Platelets 240 x10^3/uL (Normal). Eosinophils mildly elevated at 4.2% consistent with allergic rhinitis.',
    downloadUrl: '#',
    extractedVitals: [
      { name: 'WBC Count', value: '6.5', unit: 'x10^3/uL', status: 'Normal' },
      { name: 'Hemoglobin', value: '15.2', unit: 'g/dL', status: 'Optimal' },
      { name: 'Platelets', value: '240', unit: 'x10^3/uL', status: 'Normal' }
    ]
  },
  {
    id: 'dl_2',
    userId: 'demo_user_alex_johnson',
    title: 'Comprehensive Metabolic Panel (CMP)',
    category: 'Lab Report',
    date: '2026-07-15',
    doctor: 'Dr. Emily Carter',
    facility: 'Quest Diagnostics Regional Lab',
    summary: 'Fasting Glucose 94 mg/dL (Normal: 70-99 mg/dL), BUN 14 mg/dL, Creatinine 0.9 mg/dL (Optimal Renal Function), eGFR >90, Sodium 140 mEq/L, Potassium 4.2 mEq/L.',
    downloadUrl: '#',
    extractedVitals: [
      { name: 'Fasting Glucose', value: '94', unit: 'mg/dL', status: 'Optimal' },
      { name: 'Serum Creatinine', value: '0.9', unit: 'mg/dL', status: 'Optimal' },
      { name: 'eGFR', value: '>90', unit: 'mL/min', status: 'Optimal' }
    ]
  },
  {
    id: 'dl_3',
    userId: 'demo_user_alex_johnson',
    title: 'Standard Lipid Profile',
    category: 'Lab Report',
    date: '2026-06-01',
    doctor: 'Dr. Emily Carter',
    facility: 'Cedar Sinai Clinical Lab',
    summary: 'Total Cholesterol 185 mg/dL (Desirable <200), HDL Cholesterol 58 mg/dL (Optimal >40), LDL Cholesterol 104 mg/dL (Near Optimal <100), Triglycerides 110 mg/dL (Normal <150).',
    downloadUrl: '#',
    extractedVitals: [
      { name: 'Total Cholesterol', value: '185', unit: 'mg/dL', status: 'Normal' },
      { name: 'HDL Cholesterol', value: '58', unit: 'mg/dL', status: 'Optimal' },
      { name: 'LDL Cholesterol', value: '104', unit: 'mg/dL', status: 'Optimal' }
    ]
  }
];

export const DEMO_VITALS_HISTORY = [
  { date: '2026-07-20', heartRate: 72, bloodPressure: '118/76', oxygenSat: 99, glucose: 94, weight: 72 },
  { date: '2026-06-15', heartRate: 74, bloodPressure: '120/78', oxygenSat: 98, glucose: 92, weight: 72.5 },
  { date: '2026-05-10', heartRate: 70, bloodPressure: '116/74', oxygenSat: 99, glucose: 96, weight: 71.8 }
];

export const DEMO_VACCINATIONS = [
  { title: 'COVID-19 Bivalent Booster', date: '2025-11-10', facility: 'CVS Health Pharmacy', status: 'Up to Date' },
  { title: 'Quadrivalent Influenza Vaccine', date: '2025-10-01', facility: 'Cedar Sinai Clinic', status: 'Up to Date' },
  { title: 'Tdap (Tetanus, Diphtheria, Pertussis) Booster', date: '2024-05-12', facility: 'Metro Primary Care', status: 'Valid (Expires 2034)' }
];
