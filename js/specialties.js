/* ==========================================================================
   Begol — exam chart profiles per specialty.
   Each profile decides the sections the doctor sees in "ملف الكشف" and the
   quick picks in each section. Section types:
     cc      complaints (+ side when the profile has sides)
     hx      history blocks
     va      eye refraction panel (eye only)
     vitals  vital signs (BMI is calculated)
     fields  specialty measurements (numbers / dates / text)
     sided   right / left columns (eyes, ears…)
     single  one column (chest, abdomen, skin…)
     notes   free text
     dx      diagnoses
     rx      prescription panel
     plan    follow-up & instructions
   ========================================================================== */
(function () {
  'use strict';

  const HX_GENERAL = [
    { key: 'medical', title: 'أمراض مزمنة', list: ['Diabetes', 'Hypertension', 'Ischemic heart disease', 'Asthma', 'COPD', 'Thyroid disease', 'Chronic kidney disease', 'Liver disease', 'Epilepsy', 'Rheumatic disease'] },
    { key: 'surgical', title: 'عمليات سابقة', list: ['Appendectomy', 'Cholecystectomy', 'Hernia repair', 'Cesarean section', 'Tonsillectomy', 'Cardiac surgery', 'Orthopedic surgery'] },
    { key: 'drugs', title: 'أدوية حالية', list: ['Metformin', 'Insulin', 'Antihypertensives', 'Aspirin', 'Anticoagulants', 'Statins', 'Thyroxine', 'Steroids', 'Contraceptives'] },
    { key: 'family', title: 'تاريخ عائلي', list: ['Diabetes', 'Hypertension', 'Heart disease', 'Cancer', 'Asthma', 'Thyroid disease'] },
    { key: 'social', title: 'عادات', list: ['Smoker', 'Ex-smoker', 'Shisha', 'Alcohol', 'Sedentary', 'Regular exercise'] }
  ];
  const VITALS_ALL = ['bp', 'pulse', 'temp', 'rr', 'spo2', 'weight', 'height', 'bmi', 'rbs'];
  const PLAN = { id: 'plan', type: 'plan', label: 'الخطة والمتابعة', icon: 'calendar' };
  const head = (extra) => [
    { id: 'cc', type: 'cc', label: 'الشكوى', icon: 'user' },
    { id: 'hx', type: 'hx', label: 'التاريخ المرضي', icon: 'clock', blocks: extra && extra.hx },
    { id: 'vitals', type: 'vitals', label: 'العلامات الحيوية', icon: 'activity', keys: (extra && extra.vitals) || VITALS_ALL }
  ];
  const tail = (dx) => [
    { id: 'dx', type: 'dx', label: 'التشخيص', icon: 'stethoscope', list: dx },
    { id: 'rx', type: 'rx', label: 'الروشتة', icon: 'pill' },
    PLAN
  ];
  const single = (id, label, title, list, normal, icon) => ({ id, type: 'single', label, title, list, normal: normal || title + ' normal', icon: icon || 'activity' });

  const P = {};

  /* ---------------- Ophthalmology (the original chart) ---------------- */
  P.eye = {
    label: 'رمد / عيون', sides: { od: 'العين اليمنى', os: 'العين اليسرى', codes: ['OD', 'OS', 'OU'], word: 'العين' },
    complaints: ['Blurred vision (distance)', 'Blurred vision (near)', 'Redness', 'Itching', 'Tearing', 'Eye pain', 'Foreign body sensation',
      'Photophobia', 'Discharge', 'Floaters', 'Flashes', 'Double vision', 'Headache', 'Dry eye sensation', 'Eyelid swelling', 'Squint',
      'Sudden loss of vision', 'Glasses check', 'Routine follow-up', 'Post-operative follow-up'],
    groups: [
      { group: 'التاريخ المرضي', items: [
        { id: 'cc', type: 'cc', label: 'الشكوى', icon: 'user' },
        { id: 'hx', type: 'hx', label: 'التاريخ المرضي', icon: 'clock', blocks: [
          { key: 'medical', title: 'أمراض عامة', list: ['Diabetes', 'Hypertension', 'Cardiac disease', 'Asthma', 'Thyroid disease', 'Renal disease', 'Pregnancy', 'On anticoagulants', 'On steroids', 'Drug allergy'] },
          { key: 'ocular', title: 'تاريخ العين', list: ['Wears glasses', 'Contact lenses', 'Previous cataract surgery', 'LASIK / PRK', 'Glaucoma on treatment', 'Previous retinal laser', 'Intravitreal injections', 'Amblyopia', 'Eye trauma', 'Previous squint surgery'] },
          { key: 'family', title: 'تاريخ عائلي', list: ['Glaucoma', 'Keratoconus', 'Retinal dystrophy', 'Squint', 'Diabetes', 'High myopia'] }
        ] }
      ] },
      { group: 'الفحص', items: [
        { id: 'va', type: 'va', label: 'الإبصار والنظارة', icon: 'glasses' },
        { id: 'ant', type: 'sided', label: 'القطاع الأمامي', icon: 'eye', title: 'Anterior segment', normal: 'Anterior segment normal',
          list: ['Clear cornea', 'Deep & quiet AC', 'Cataract NS +1', 'Cataract NS +2', 'Cataract NS +3', 'Cortical cataract', 'PSC', 'Pseudophakia (PCIOL)', 'Aphakia', 'PCO', 'Corneal opacity', 'Keratoconus', 'Pterygium', 'Pinguecula', 'Conjunctival injection', 'Papillae', 'Follicles', 'SPK', 'Corneal ulcer', 'Shallow AC', 'AC cells / flare', 'KPs', 'Low TBUT', 'Arcus senilis'] },
        { id: 'post', type: 'sided', label: 'قاع العين', icon: 'scan', title: 'Fundus', normal: 'Fundus normal',
          list: ['Normal fundus', 'C/D 0.3', 'C/D 0.5', 'C/D 0.7', 'C/D 0.9', 'Glaucomatous cupping', 'Mild NPDR', 'Moderate NPDR', 'Severe NPDR', 'PDR', 'DME', 'Dry AMD', 'Wet AMD', 'Drusen', 'Retinal detachment', 'Retinal tear', 'BRVO', 'CRVO', 'Vitreous hemorrhage', 'PVD', 'Myopic fundus', 'Disc edema', 'Laser scars', 'Hypertensive retinopathy'] },
        { id: 'lids', type: 'sided', label: 'الجفون والقنوات', icon: 'eye', title: 'Lids / adnexa', normal: 'Lids normal',
          list: ['Normal lids', 'Blepharitis', 'MGD', 'Chalazion', 'Stye', 'Ptosis', 'Entropion', 'Ectropion', 'Trichiasis', 'Dermatochalasis', 'NLD obstruction', 'Lid mass'] },
        { id: 'pupil', type: 'sided', label: 'الحدقة والعضلات', icon: 'activity', title: 'Pupil / motility', normal: 'Pupil & motility normal',
          list: ['RRR (normal pupil)', 'RAPD', 'Anisocoria', 'Sluggish reaction', 'Full EOM', 'Orthophoria', 'Esotropia', 'Exotropia', 'Hypertropia', 'Nystagmus', 'Limited abduction', 'Limited adduction'] },
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Myopia', 'Hyperopia', 'Astigmatism', 'Presbyopia', 'Cataract', 'POAG', 'Angle-closure glaucoma', 'Glaucoma suspect',
        'Diabetic retinopathy', 'DME', 'AMD', 'Dry eye disease', 'Allergic conjunctivitis', 'Bacterial conjunctivitis', 'Viral conjunctivitis',
        'Keratoconus', 'Pterygium', 'Blepharitis', 'Chalazion', 'Uveitis', 'Retinal detachment', 'Retinal vein occlusion', 'Strabismus',
        'Amblyopia', 'PCO', 'Normal eye examination']) }
    ]
  };

  /* ---------------- General practice / family medicine ---------------- */
  P.general = {
    label: 'ممارس عام / طب الأسرة',
    complaints: ['Fever', 'Cough', 'Sore throat', 'Headache', 'Abdominal pain', 'Vomiting', 'Diarrhea', 'Fatigue', 'Dizziness', 'Chest pain',
      'Shortness of breath', 'Back pain', 'Joint pain', 'Skin rash', 'Burning micturition', 'Routine check-up', 'Follow-up'],
    groups: [
      { group: 'التاريخ', items: head({ hx: HX_GENERAL }) },
      { group: 'الفحص', items: [
        single('gen', 'الفحص العام', 'General', ['Conscious & oriented', 'Pallor', 'Jaundice', 'Cyanosis', 'Lymphadenopathy', 'Lower limb edema', 'Dehydration'], 'General examination normal', 'user'),
        single('chest', 'الصدر والقلب', 'Chest / CVS', ['Clear chest', 'Wheezes', 'Crepitations', 'Decreased air entry', 'S1 + S2 normal', 'Murmur', 'Tachycardia'], 'Chest & heart normal', 'activity'),
        single('abd', 'البطن', 'Abdomen', ['Soft lax', 'Tenderness', 'Guarding', 'Hepatomegaly', 'Splenomegaly', 'Ascites', 'Normal bowel sounds'], 'Abdomen normal', 'activity'),
        single('neuro', 'الأعصاب', 'Neuro', ['Intact', 'Focal deficit', 'Neck stiffness'], 'Neuro intact', 'activity'),
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Upper respiratory tract infection', 'Acute gastroenteritis', 'Urinary tract infection', 'Hypertension', 'Type 2 diabetes',
        'Iron deficiency anemia', 'Tension headache', 'Viral fever', 'Allergic rhinitis', 'GERD', 'Low back pain', 'Healthy check-up']) }
    ]
  };

  /* ---------------- Internal medicine ---------------- */
  P.internal = {
    label: 'باطنة',
    complaints: ['Fever', 'Fatigue', 'Abdominal pain', 'Epigastric pain', 'Heartburn', 'Vomiting', 'Diarrhea', 'Constipation', 'Chest pain', 'Palpitations',
      'Shortness of breath', 'Cough', 'Edema of legs', 'Jaundice', 'Weight loss', 'Dizziness', 'Headache', 'Joint pain', 'Follow-up'],
    groups: [
      { group: 'التاريخ', items: head({ hx: HX_GENERAL }) },
      { group: 'الفحص', items: [
        single('gen', 'الفحص العام', 'General', ['Conscious & oriented', 'Pallor', 'Jaundice', 'Cyanosis', 'Clubbing', 'Lymphadenopathy', 'Lower limb edema', 'Dehydration', 'Raised JVP'], 'General examination normal', 'user'),
        single('cvs', 'القلب', 'CVS', ['S1 + S2 normal', 'Systolic murmur', 'Diastolic murmur', 'Irregular rhythm', 'Tachycardia', 'Bradycardia', 'Gallop'], 'Heart normal', 'activity'),
        single('chest', 'الصدر', 'Chest', ['Clear chest', 'Wheezes', 'Basal crepitations', 'Decreased air entry', 'Dullness on percussion', 'Bronchial breathing'], 'Chest clear', 'activity'),
        single('abd', 'البطن', 'Abdomen', ['Soft lax', 'Epigastric tenderness', 'RUQ tenderness', 'Hepatomegaly', 'Splenomegaly', 'Ascites', 'Palpable mass', 'Normal bowel sounds'], 'Abdomen normal', 'activity'),
        single('neuro', 'الأعصاب', 'Neuro', ['Intact', 'Hemiparesis', 'Peripheral neuropathy', 'Tremor'], 'Neuro intact', 'activity'),
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Hypertension', 'Type 2 diabetes', 'Dyslipidemia', 'GERD', 'Peptic ulcer disease', 'Irritable bowel syndrome', 'Chronic liver disease',
        'Iron deficiency anemia', 'Heart failure', 'Atrial fibrillation', 'Bronchial asthma', 'COPD', 'Pneumonia', 'Urinary tract infection', 'Chronic kidney disease',
        'Gastroenteritis', 'Hypothyroidism']) }
    ]
  };

  /* ---------------- Endocrinology & diabetes ---------------- */
  P.endocrine = {
    label: 'غدد صماء وسكر',
    complaints: ['High blood sugar', 'Low blood sugar episodes', 'Polyuria', 'Polydipsia', 'Weight gain', 'Weight loss', 'Fatigue', 'Neck swelling',
      'Palpitations', 'Heat intolerance', 'Cold intolerance', 'Numbness of feet', 'Foot ulcer', 'Menstrual irregularity', 'Hirsutism', 'Routine follow-up'],
    groups: [
      { group: 'التاريخ', items: head({ hx: [
        { key: 'medical', title: 'أمراض', list: ['Type 1 diabetes', 'Type 2 diabetes', 'Gestational diabetes', 'Hypertension', 'Dyslipidemia', 'Hypothyroidism', 'Hyperthyroidism', 'PCOS', 'Obesity', 'CKD'] },
        { key: 'drugs', title: 'العلاج الحالي', list: ['Metformin', 'Sulfonylurea', 'DPP-4 inhibitor', 'SGLT2 inhibitor', 'GLP-1 agonist', 'Basal insulin', 'Premixed insulin', 'Basal-bolus insulin', 'Thyroxine', 'Carbimazole', 'Statin'] },
        { key: 'comp', title: 'مضاعفات السكر', list: ['Retinopathy', 'Nephropathy', 'Neuropathy', 'Diabetic foot', 'Ischemic heart disease', 'Stroke', 'Erectile dysfunction'] },
        { key: 'family', title: 'تاريخ عائلي', list: ['Diabetes', 'Thyroid disease', 'Obesity', 'Heart disease'] }
      ] }) },
      { group: 'الفحص', items: [
        { id: 'labs', type: 'fields', label: 'السكر والتحاليل', icon: 'droplet', fields: [
          { key: 'fbs', label: 'سكر صائم', unit: 'mg/dL' }, { key: 'ppbs', label: 'سكر فاطر (بعد ساعتين)', unit: 'mg/dL' },
          { key: 'rbs', label: 'سكر عشوائي', unit: 'mg/dL' }, { key: 'hba1c', label: 'سكر تراكمي HbA1c', unit: '%' },
          { key: 'tsh', label: 'TSH', unit: 'mIU/L' }, { key: 'ft4', label: 'Free T4', unit: 'ng/dL' },
          { key: 'chol', label: 'كوليسترول', unit: 'mg/dL' }, { key: 'tg', label: 'دهون ثلاثية', unit: 'mg/dL' },
          { key: 'creat', label: 'كرياتينين', unit: 'mg/dL' }, { key: 'uacr', label: 'زلال في البول (UACR)', unit: 'mg/g' },
          { key: 'insulin', label: 'جرعات الإنسولين', type: 'text', wide: true, ph: 'مثال: Lantus 20u ليلاً + Novorapid 6u مع كل وجبة' }
        ] },
        single('thyroid', 'الغدة الدرقية', 'Thyroid', ['Not palpable', 'Diffuse goiter', 'Single nodule', 'Multinodular goiter', 'Exophthalmos', 'Fine tremor'], 'Thyroid normal', 'activity'),
        single('foot', 'القدم السكري', 'Diabetic foot', ['Intact skin', 'Callus', 'Ulcer', 'Absent pulses', 'Loss of sensation (monofilament)', 'Deformity', 'Infection'], 'Foot exam normal', 'activity'),
        single('gen', 'الفحص العام', 'General', ['Obesity', 'Acanthosis nigricans', 'Hirsutism', 'Moon face', 'Striae', 'Edema'], 'General examination normal', 'user'),
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Type 2 diabetes — controlled', 'Type 2 diabetes — uncontrolled', 'Type 1 diabetes', 'Prediabetes', 'Hypoglycemia', 'Diabetic neuropathy', 'Diabetic foot ulcer',
        'Hypothyroidism', 'Hyperthyroidism', 'Thyroid nodule', 'Obesity', 'PCOS', 'Dyslipidemia', 'Vitamin D deficiency', 'Osteoporosis']) }
    ]
  };

  /* ---------------- General surgery ---------------- */
  P.surgery = {
    label: 'جراحة عامة',
    complaints: ['Abdominal pain', 'Right iliac fossa pain', 'Right hypochondrial pain', 'Groin swelling', 'Umbilical swelling', 'Breast lump', 'Neck swelling',
      'Anal pain', 'Bleeding per rectum', 'Wound', 'Abscess', 'Lipoma', 'Varicose veins', 'Post-operative follow-up'],
    groups: [
      { group: 'التاريخ', items: head({ hx: HX_GENERAL }) },
      { group: 'الفحص', items: [
        single('abd', 'البطن', 'Abdomen', ['Soft lax', 'RIF tenderness', 'Rebound tenderness', 'Murphy sign positive', 'Guarding', 'Rigidity', 'Distension', 'Palpable mass', 'Surgical scar'], 'Abdomen soft & lax', 'activity'),
        single('hernia', 'الفتق', 'Hernia', ['Inguinal hernia R', 'Inguinal hernia L', 'Umbilical hernia', 'Paraumbilical hernia', 'Incisional hernia', 'Reducible', 'Irreducible', 'Positive cough impulse'], 'No hernia', 'activity'),
        single('breast', 'الثدي', 'Breast', ['Mobile lump', 'Fixed lump', 'Nipple discharge', 'Axillary LN', 'Skin changes', 'Tender'], 'Breast exam normal', 'activity'),
        single('ano', 'الشرج والمستقيم', 'Perianal', ['Hemorrhoids', 'Anal fissure', 'Perianal abscess', 'Fistula in ano', 'Pilonidal sinus'], 'Perianal normal', 'activity'),
        single('wound', 'الجرح', 'Wound', ['Clean & healing', 'Signs of infection', 'Discharge', 'Dehiscence', 'Stitches removed'], 'Wound healing well', 'activity'),
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Acute appendicitis', 'Calcular cholecystitis', 'Inguinal hernia', 'Umbilical hernia', 'Incisional hernia', 'Hemorrhoids', 'Anal fissure',
        'Perianal abscess', 'Pilonidal sinus', 'Fibroadenoma', 'Breast abscess', 'Lipoma', 'Sebaceous cyst', 'Varicose veins', 'Thyroid nodule', 'Post-operative check']) }
    ]
  };

  /* ---------------- ENT ---------------- */
  P.ent = {
    label: 'أنف وأذن وحنجرة', sides: { od: 'الجهة اليمنى', os: 'الجهة اليسرى', codes: ['R', 'L', 'B'], word: 'الجهة' },
    complaints: ['Ear pain', 'Ear discharge', 'Hearing loss', 'Tinnitus', 'Vertigo', 'Nasal obstruction', 'Runny nose', 'Sneezing', 'Epistaxis', 'Snoring',
      'Sore throat', 'Difficulty swallowing', 'Hoarseness', 'Neck swelling', 'Facial pain', 'Post-nasal drip'],
    groups: [
      { group: 'التاريخ', items: head({ hx: HX_GENERAL, vitals: ['bp', 'pulse', 'temp', 'spo2', 'weight'] }) },
      { group: 'الفحص', items: [
        { id: 'ear', type: 'sided', label: 'الأذن', icon: 'activity', title: 'Ear', normal: 'Ear normal',
          list: ['Normal TM', 'Wax', 'Otitis externa', 'Otitis media', 'TM perforation', 'Retracted TM', 'Effusion', 'Discharge', 'Cholesteatoma'] },
        { id: 'nose', type: 'sided', label: 'الأنف', icon: 'activity', title: 'Nose', normal: 'Nose normal',
          list: ['Deviated septum', 'Inferior turbinate hypertrophy', 'Nasal polyps', 'Congested mucosa', 'Purulent discharge', 'Septal spur'] },
        single('throat', 'الحلق والحنجرة', 'Throat', ['Congested pharynx', 'Enlarged tonsils', 'Exudates', 'Peritonsillar swelling', 'Adenoid facies', 'Vocal cord nodule'], 'Throat normal', 'activity'),
        single('neck', 'الرقبة', 'Neck', ['Cervical lymphadenopathy', 'Thyroid swelling', 'Neck mass'], 'Neck normal', 'activity'),
        { id: 'hearing', type: 'fields', label: 'السمع', icon: 'activity', fields: [
          { key: 'rinneR', label: 'Rinne يمين', type: 'text', ph: '+ / -' }, { key: 'rinneL', label: 'Rinne شمال', type: 'text', ph: '+ / -' },
          { key: 'weber', label: 'Weber', type: 'text', ph: 'Central / R / L' }, { key: 'audio', label: 'رسم السمع', type: 'text', wide: true }
        ] },
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Acute otitis media', 'Otitis media with effusion', 'Chronic suppurative otitis media', 'Otitis externa', 'Impacted wax', 'Sensorineural hearing loss',
        'BPPV', 'Allergic rhinitis', 'Acute sinusitis', 'Chronic rhinosinusitis', 'Deviated nasal septum', 'Nasal polyps', 'Acute tonsillitis', 'Chronic tonsillitis',
        'Adenoid hypertrophy', 'Laryngitis', 'Epistaxis']) }
    ]
  };

  /* ---------------- Dermatology ---------------- */
  P.derma = {
    label: 'جلدية وتجميل',
    complaints: ['Itching', 'Rash', 'Acne', 'Hair loss', 'Pigmentation', 'Dry skin', 'Scaly patches', 'Warts', 'Nail changes', 'Blisters',
      'White patches', 'Excessive sweating', 'Mole check', 'Cosmetic consultation'],
    groups: [
      { group: 'التاريخ', items: head({ hx: [
        HX_GENERAL[0], HX_GENERAL[2],
        { key: 'derm', title: 'تاريخ جلدي', list: ['Atopy', 'Previous acne treatment', 'Isotretinoin', 'Topical steroids use', 'Sun exposure', 'Cosmetic procedures'] },
        HX_GENERAL[3]
      ], vitals: ['bp', 'weight'] }) },
      { group: 'الفحص', items: [
        single('lesion', 'شكل الآفة', 'Lesion', ['Macule', 'Papule', 'Plaque', 'Nodule', 'Vesicle', 'Pustule', 'Scale', 'Erosion', 'Ulcer', 'Comedones', 'Hyperpigmented', 'Hypopigmented', 'Erythematous'], 'No lesions', 'activity'),
        single('site', 'المكان والتوزيع', 'Distribution', ['Face', 'Scalp', 'Trunk', 'Upper limbs', 'Lower limbs', 'Hands', 'Feet', 'Flexures', 'Nails', 'Generalized', 'Symmetrical', 'Localized'], '', 'user'),
        single('hair', 'الشعر والأظافر', 'Hair / nails', ['Diffuse hair loss', 'Patchy hair loss', 'Androgenic pattern', 'Nail pitting', 'Onycholysis', 'Fungal nail'], 'Hair & nails normal', 'activity'),
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Acne vulgaris', 'Atopic dermatitis', 'Contact dermatitis', 'Seborrheic dermatitis', 'Psoriasis', 'Tinea corporis', 'Tinea capitis',
        'Pityriasis versicolor', 'Scabies', 'Urticaria', 'Vitiligo', 'Melasma', 'Alopecia areata', 'Androgenetic alopecia', 'Telogen effluvium', 'Viral warts',
        'Onychomycosis', 'Rosacea']) }
    ]
  };

  /* ---------------- Obstetrics & gynecology ---------------- */
  P.obgyn = {
    label: 'نساء وتوليد',
    complaints: ['Missed period', 'Pregnancy follow-up', 'Vaginal bleeding', 'Lower abdominal pain', 'Vaginal discharge', 'Irregular periods',
      'Painful periods', 'Heavy periods', 'Infertility', 'Contraception', 'Nausea & vomiting', 'Decreased fetal movement', 'Labour pains', 'Postnatal check'],
    groups: [
      { group: 'التاريخ', items: head({ hx: [
        { key: 'medical', title: 'أمراض', list: ['Diabetes', 'Gestational diabetes', 'Hypertension', 'Pre-eclampsia (previous)', 'Thyroid disease', 'Anemia', 'PCOS', 'Thrombophilia'] },
        { key: 'obs', title: 'تاريخ ولادة', list: ['Previous C-section', 'Previous normal delivery', 'Previous miscarriage', 'Ectopic pregnancy', 'Preterm labour', 'Stillbirth', 'IVF / ICSI'] },
        { key: 'gyn', title: 'تاريخ نسائي', list: ['Fibroids', 'Ovarian cyst', 'Endometriosis', 'IUD', 'Contraceptive pills', 'Pap smear done'] },
        HX_GENERAL[3]
      ], vitals: ['bp', 'pulse', 'temp', 'weight', 'height', 'bmi', 'rbs'] }) },
      { group: 'الفحص', items: [
        { id: 'obs', type: 'fields', label: 'الحمل', icon: 'calendar', calc: 'obstetric', fields: [
          { key: 'lmp', label: 'أول يوم آخر دورة (LMP)', type: 'date' }, { key: 'ga', label: 'عمر الحمل', type: 'text', readonly: true },
          { key: 'edd', label: 'الميعاد المتوقع للولادة (EDD)', type: 'text', readonly: true },
          { key: 'g', label: 'G (عدد الحمل)', unit: '' }, { key: 'p', label: 'P (عدد الولادات)', unit: '' }, { key: 'a', label: 'A (إجهاض)', unit: '' },
          { key: 'fundal', label: 'ارتفاع الرحم', unit: 'cm' }, { key: 'fhr', label: 'نبض الجنين', unit: 'bpm' },
          { key: 'presentation', label: 'وضع الجنين', type: 'text', ph: 'Cephalic / Breech / Transverse' }
        ] },
        { id: 'us', type: 'fields', label: 'السونار', icon: 'scan', fields: [
          { key: 'bpd', label: 'BPD', unit: 'mm' }, { key: 'fl', label: 'FL', unit: 'mm' }, { key: 'efw', label: 'الوزن التقديري', unit: 'g' },
          { key: 'afi', label: 'السائل الأمنيوسي AFI', unit: 'cm' }, { key: 'placenta', label: 'المشيمة', type: 'text', ph: 'Fundal / Anterior / Previa' },
          { key: 'usNote', label: 'ملاحظات السونار', type: 'text', wide: true }
        ] },
        single('pelvic', 'الفحص النسائي', 'Pelvic', ['Normal cervix', 'Cervical erosion', 'Discharge', 'Tender adnexa', 'Uterine enlargement', 'Adnexal mass', 'Os closed', 'Os open'], 'Pelvic exam normal', 'activity'),
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Normal pregnancy', 'Hyperemesis gravidarum', 'Threatened miscarriage', 'Missed miscarriage', 'Ectopic pregnancy', 'Gestational diabetes',
        'Pregnancy-induced hypertension', 'Pre-eclampsia', 'Anemia in pregnancy', 'Placenta previa', 'PCOS', 'Uterine fibroids', 'Ovarian cyst',
        'Vaginal candidiasis', 'Bacterial vaginosis', 'Dysmenorrhea', 'Menorrhagia', 'Primary infertility', 'Secondary infertility']) }
    ]
  };

  /* ---------------- Pediatrics ---------------- */
  P.peds = {
    label: 'أطفال',
    complaints: ['Fever', 'Cough', 'Runny nose', 'Vomiting', 'Diarrhea', 'Poor feeding', 'Abdominal pain', 'Rash', 'Ear pain', 'Crying a lot',
      'Jaundice (newborn)', 'Growth check', 'Vaccination', 'Convulsions', 'Follow-up'],
    groups: [
      { group: 'التاريخ', items: head({ hx: [
        { key: 'birth', title: 'الولادة', list: ['Full term', 'Preterm', 'Normal delivery', 'C-section', 'NICU admission', 'Neonatal jaundice'] },
        { key: 'feeding', title: 'الرضاعة والتغذية', list: ['Breastfed', 'Formula fed', 'Mixed feeding', 'Weaned'] },
        { key: 'vacc', title: 'التطعيمات', list: ['Up to date', 'Delayed', 'Incomplete'] },
        { key: 'medical', title: 'أمراض', list: ['Asthma', 'Allergy', 'Epilepsy', 'Congenital heart disease', 'G6PD deficiency', 'Anemia'] }
      ], vitals: ['temp', 'pulse', 'rr', 'spo2', 'weight', 'height', 'bmi'] }) },
      { group: 'الفحص', items: [
        { id: 'growth', type: 'fields', label: 'النمو', icon: 'activity', fields: [
          { key: 'hc', label: 'محيط الرأس', unit: 'cm' }, { key: 'wtPct', label: 'الوزن (Percentile)', unit: '' },
          { key: 'htPct', label: 'الطول (Percentile)', unit: '' }, { key: 'milestones', label: 'مراحل النمو', type: 'text', wide: true, ph: 'Appropriate for age' }
        ] },
        single('gen', 'الفحص العام', 'General', ['Active', 'Irritable', 'Lethargic', 'Dehydrated', 'Pallor', 'Jaundice', 'Rash', 'Lymphadenopathy'], 'General examination normal', 'user'),
        single('ent', 'الأذن والحلق', 'ENT', ['Congested throat', 'Enlarged tonsils', 'Red TM', 'Bulging TM'], 'ENT normal', 'activity'),
        single('chest', 'الصدر', 'Chest', ['Clear chest', 'Wheezes', 'Crepitations', 'Retractions'], 'Chest clear', 'activity'),
        single('abd', 'البطن', 'Abdomen', ['Soft', 'Tender', 'Distended', 'Hepatomegaly', 'Umbilical hernia'], 'Abdomen normal', 'activity'),
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Upper respiratory tract infection', 'Acute tonsillitis', 'Acute otitis media', 'Bronchiolitis', 'Pneumonia', 'Bronchial asthma',
        'Acute gastroenteritis', 'Dehydration', 'Febrile convulsion', 'Neonatal jaundice', 'Iron deficiency anemia', 'Failure to thrive', 'Atopic dermatitis', 'Well child']) }
    ]
  };

  /* ---------------- Orthopedics ---------------- */
  P.ortho = {
    label: 'عظام', sides: { od: 'الجهة اليمنى', os: 'الجهة اليسرى', codes: ['R', 'L', 'B'], word: 'الجهة' },
    complaints: ['Knee pain', 'Back pain', 'Neck pain', 'Shoulder pain', 'Hip pain', 'Ankle sprain', 'Fracture follow-up', 'Joint swelling', 'Limited movement',
      'Numbness of hand', 'Heel pain', 'Trauma', 'Post-operative follow-up'],
    groups: [
      { group: 'التاريخ', items: head({ hx: HX_GENERAL, vitals: ['bp', 'pulse', 'weight', 'height', 'bmi'] }) },
      { group: 'الفحص', items: [
        { id: 'joint', type: 'sided', label: 'المفاصل والأطراف', icon: 'activity', title: 'Limbs', normal: 'Full range, no tenderness',
          list: ['Tenderness', 'Swelling', 'Effusion', 'Limited ROM', 'Deformity', 'Crepitus', 'Instability', 'Positive McMurray', 'Positive Lachman', 'Wasting'] },
        single('spine', 'العمود الفقري', 'Spine', ['Paraspinal spasm', 'Tenderness', 'Limited flexion', 'Positive SLR', 'Scoliosis', 'Normal neurology'], 'Spine normal', 'activity'),
        single('neuro', 'الأعصاب والدورة الدموية', 'Neurovascular', ['Intact distal pulses', 'Normal sensation', 'Weakness', 'Paresthesia'], 'Neurovascular intact', 'activity'),
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Knee osteoarthritis', 'Meniscal tear', 'ACL tear', 'Lumbar disc prolapse', 'Mechanical low back pain', 'Cervical spondylosis', 'Frozen shoulder',
        'Rotator cuff tear', 'Carpal tunnel syndrome', 'Plantar fasciitis', 'Ankle sprain', 'Fracture', 'Osteoporosis']) }
    ]
  };

  /* ---------------- Cardiology ---------------- */
  P.cardio = {
    label: 'قلب وأوعية دموية',
    complaints: ['Chest pain', 'Palpitations', 'Shortness of breath', 'Orthopnea', 'Leg swelling', 'Syncope', 'Dizziness', 'High blood pressure', 'Fatigue', 'Follow-up'],
    groups: [
      { group: 'التاريخ', items: head({ hx: [
        { key: 'medical', title: 'أمراض', list: ['Hypertension', 'Diabetes', 'Dyslipidemia', 'Previous MI', 'Heart failure', 'Atrial fibrillation', 'Valve disease', 'Stroke', 'CKD'] },
        { key: 'proc', title: 'تدخلات سابقة', list: ['PCI / stent', 'CABG', 'Valve replacement', 'Pacemaker', 'ICD'] },
        HX_GENERAL[2], HX_GENERAL[4], HX_GENERAL[3]
      ] }) },
      { group: 'الفحص', items: [
        single('cvs', 'القلب', 'CVS', ['S1 + S2 normal', 'Systolic murmur', 'Diastolic murmur', 'S3', 'Irregularly irregular', 'Raised JVP', 'Displaced apex'], 'Heart normal', 'activity'),
        single('chest', 'الصدر', 'Chest', ['Clear chest', 'Basal crepitations', 'Pleural effusion'], 'Chest clear', 'activity'),
        single('periph', 'الأطراف', 'Peripheries', ['Bilateral leg edema', 'Weak peripheral pulses', 'Cold extremities', 'Varicose veins'], 'Peripheries normal', 'activity'),
        { id: 'cardio', type: 'fields', label: 'رسم القلب والإيكو', icon: 'activity', fields: [
          { key: 'ecg', label: 'رسم القلب ECG', type: 'text', wide: true, ph: 'Sinus rhythm, no ST changes' },
          { key: 'ef', label: 'EF', unit: '%' }, { key: 'echo', label: 'الإيكو', type: 'text', wide: true }
        ] },
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Essential hypertension', 'Stable angina', 'Acute coronary syndrome', 'Heart failure (HFrEF)', 'Heart failure (HFpEF)', 'Atrial fibrillation',
        'Mitral regurgitation', 'Aortic stenosis', 'Dyslipidemia', 'Palpitations — benign', 'Non-cardiac chest pain']) }
    ]
  };

  /* ---------------- Urology ---------------- */
  P.uro = {
    label: 'مسالك بولية',
    complaints: ['Burning micturition', 'Frequency', 'Urgency', 'Weak stream', 'Hematuria', 'Loin pain', 'Renal colic', 'Urinary retention', 'Incontinence', 'Scrotal swelling', 'Erectile dysfunction', 'Infertility'],
    groups: [
      { group: 'التاريخ', items: head({ hx: HX_GENERAL, vitals: ['bp', 'pulse', 'temp', 'weight'] }) },
      { group: 'الفحص', items: [
        single('abd', 'البطن والكلى', 'Abdomen / loins', ['Soft', 'Renal angle tenderness', 'Suprapubic tenderness', 'Palpable bladder'], 'Abdomen & loins normal', 'activity'),
        single('genital', 'الأعضاء التناسلية', 'Genitalia', ['Hydrocele', 'Varicocele', 'Inguinal hernia', 'Testicular mass', 'Phimosis'], 'Genitalia normal', 'activity'),
        single('dre', 'فحص البروستاتا', 'DRE', ['Enlarged prostate', 'Firm', 'Nodular', 'Tender'], 'Prostate normal', 'activity'),
        { id: 'uro', type: 'fields', label: 'تحاليل وسونار', icon: 'droplet', fields: [
          { key: 'psa', label: 'PSA', unit: 'ng/mL' }, { key: 'pvr', label: 'البول المتبقي', unit: 'mL' }, { key: 'stone', label: 'الحصوة (الحجم والمكان)', type: 'text', wide: true }
        ] },
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Urinary tract infection', 'Renal stone', 'Ureteric stone', 'BPH', 'Prostatitis', 'Overactive bladder', 'Stress incontinence', 'Hydrocele', 'Varicocele', 'Erectile dysfunction', 'Male infertility']) }
    ]
  };

  /* ---------------- Dentistry ---------------- */
  P.dental = {
    label: 'أسنان',
    complaints: ['Toothache', 'Sensitivity', 'Bleeding gums', 'Swelling', 'Broken tooth', 'Bad breath', 'Checkup & cleaning', 'Missing teeth', 'Orthodontic consultation', 'Whitening'],
    groups: [
      { group: 'التاريخ', items: head({ hx: [HX_GENERAL[0], HX_GENERAL[2], { key: 'dental', title: 'تاريخ الأسنان', list: ['Previous fillings', 'Root canal', 'Extractions', 'Crowns', 'Implants', 'Orthodontics', 'Bruxism'] }], vitals: ['bp', 'pulse'] }) },
      { group: 'الفحص', items: [
        { id: 'teeth', type: 'fields', label: 'الأسنان', icon: 'activity', fields: [
          { key: 'tooth', label: 'رقم السنة / الأسنان', type: 'text', ph: '36, 47' }, { key: 'caries', label: 'تسوس', type: 'text', ph: '16 MO, 26 O' },
          { key: 'missing', label: 'أسنان مفقودة', type: 'text' }, { key: 'xray', label: 'الأشعة', type: 'text', wide: true }
        ] },
        single('gum', 'اللثة', 'Gingiva', ['Healthy gingiva', 'Gingivitis', 'Periodontitis', 'Recession', 'Calculus', 'Pocket depth > 4mm'], 'Gingiva healthy', 'activity'),
        single('oral', 'الفم', 'Oral cavity', ['Ulcer', 'Abscess', 'Swelling', 'Malocclusion', 'TMJ click'], 'Oral cavity normal', 'activity'),
        { id: 'notes', type: 'notes', label: 'ملاحظات الفحص', icon: 'file' }
      ] },
      { group: 'الخطة', items: tail(['Dental caries', 'Reversible pulpitis', 'Irreversible pulpitis', 'Periapical abscess', 'Gingivitis', 'Chronic periodontitis', 'Fractured tooth',
        'Impacted wisdom tooth', 'Malocclusion', 'Missing teeth']) }
    ]
  };

  window.BEGOL_SPECIALTIES = P;
  /** List for menus: [[key, label], …] */
  window.BEGOL_SPECIALTY_LIST = Object.keys(P).map((k) => [k, P[k].label]);
})();
