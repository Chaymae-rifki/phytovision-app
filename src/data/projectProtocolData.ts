export interface SampleSpecimen {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  expectedCategory: string;
}

export const SAMPLE_SPECIMENS: SampleSpecimen[] = [
  {
    id: "healthy-tomato",
    title: "Tomate — Saine",
    subtitle: "Spécimen sain de référence",
    imageUrl: "/src/assets/images/leaf_healthy_tomato_1796126599611.jpg",
    expectedCategory: "Saine",
  },
  {
    id: "early-blight",
    title: "Tomate — Alternariose",
    subtitle: "Taches brunes concentriques",
    imageUrl: "/src/assets/images/leaf_early_blight_1796126601497.jpg",
    expectedCategory: "Malade",
  },
  {
    id: "powdery-mildew",
    title: "Feuille — Oïdium",
    subtitle: "Dépôt poudreux blanc",
    imageUrl: "/src/assets/images/leaf_powdery_mildew_1796126602679.jpg",
    expectedCategory: "Malade",
  },
  {
    id: "off-topic",
    title: "Image hors sujet",
    subtitle: "Test de rejet (non-feuille)",
    imageUrl: "/src/assets/images/offtopic_coffee_cup_1796126601723.jpg",
    expectedCategory: "Rejet",
  },
];

export const PHOTO_CAPTURE_TIPS = [
  {
    step: "01",
    title: "Une seule feuille centrée",
    detail: "Placez une feuille bien à plat au centre du cadre, face supérieure visible.",
  },
  {
    step: "02",
    title: "Lumière naturelle diffuse",
    detail: "Évitez le flash direct ou les ombres fortes qui masquent la couleur réelle.",
  },
  {
    step: "03",
    title: "Mise au point sur les lésions",
    detail: "Approchez l'objectif à 15–25 cm pour rendre les taches ou nervures bien nettes.",
  },
  {
    step: "04",
    title: "Fond simple et dégagé",
    detail: "Privilégiez un arrière-plan neutre (papier, mur clair) sans autres plantes derrière.",
  },
];

export const SIMPLE_WORKFLOW_STEPS = [
  {
    index: "01",
    title: "Capturer ou importer",
    description:
      "Prenez une photo directe avec la caméra ou importez une image JPEG/PNG (5 Mo max).",
  },
  {
    index: "02",
    title: "Identifier par IA (CNN)",
    description:
      "Le modèle reconnaît la plante, vérifie qu'il s'agit bien d'une feuille et détecte les maladies.",
  },
  {
    index: "03",
    title: "Visualiser Grad-CAM",
    description:
      "La carte thermique montre les zones exactes observées par l'IA pour justifier sa réponse.",
  },
  {
    index: "04",
    title: "Agir avec des conseils",
    description:
      "Consultez les actions concrètes recommandées pour limiter l'infection et protéger la culture.",
  },
];

export const V2_RELIABILITY_GUARANTEES = [
  {
    index: "01",
    title: "Zéro fuite de données (pHash)",
    section: "Sections 7 & 8.3",
    description:
      "Regroupement des images quasi-identiques par hachage SHA-256 et perceptuel (pHash) avant le découpage Train / Val / Test (70 / 15 / 15 %).",
  },
  {
    index: "02",
    title: "Preuve contre le biais de fond",
    section: "Sections 8.7 & 11.1",
    description:
      "Masquage automatique de l'arrière-plan (segmentation HSV) pour prouver que le modèle analyse bien la feuille et non le fond du laboratoire.",
  },
  {
    index: "03",
    title: "Explicabilité Grad-CAM",
    section: "Sections 8.8 & F10",
    description:
      "Superposition des gradients de la dernière couche convolutive pour visualiser les lésions qui influencent la prédiction.",
  },
  {
    index: "04",
    title: "Seuil d'incertitude & rejet hors sujet",
    section: "Sections 8.9 & F11",
    description:
      "Toute photo non végétale est rejetée et toute confiance sous le seuil validé affiche un avertissement de vérification humaine.",
  },
];

export const DATASET_AND_TECH_REFERENCES = [
  {
    name: "PlantVillage — Kaggle",
    role: "Dataset principal (~54 305 images, 38 classes feuilles saines & malades)",
    url: "https://www.kaggle.com/datasets/emmarex/plantdisease",
    licenseNote: "Usage académique et recherche",
  },
  {
    name: "PlantVillage — Dépôt officiel GitHub (spMohanty)",
    role: "Distribution originale et structure par dossiers de classes",
    url: "https://github.com/spMohanty/PlantVillage-Dataset",
    licenseNote: "Hughes & Salathé (2015)",
  },
  {
    name: "PlantVillage — Mendeley Data",
    role: "Archive scientifique de référence du dataset PlantVillage",
    url: "https://data.mendeley.com/datasets/tywbtsjrjv/1",
    licenseNote: "Publication v1",
  },
  {
    name: "PlantDoc — GitHub (pratikkayal)",
    role: "Dataset complémentaire (images de terrain non contrôlées pour tester la généralisation)",
    url: "https://github.com/pratikkayal/PlantDoc-Dataset",
    licenseNote: "Singh et al. (2020)",
  },
  {
    name: "TensorFlow & Keras",
    role: "Construction du CNN de référence, Transfer Learning MobileNetV2 et calcul Grad-CAM",
    url: "https://www.tensorflow.org/",
    licenseNote: "Version épinglée 2.16.1",
  },
  {
    name: "Scikit-learn & ImageHash",
    role: "StratifiedGroupKFold, hachage perceptuel pHash, matrice de confusion et F1-score",
    url: "https://scikit-learn.org/stable/modules/model_evaluation.html",
    licenseNote: "Protocole sans fuite",
  },
];

export const MODEL_COMPARISON_SPECS = [
  {
    criterion: "Architecture",
    baseline: "CNN séquentiel (4 blocs Conv2D + BatchNorm + MaxPool + GAP + Dense)",
    transfer: "MobileNetV2 préentraîné ImageNet (Transfer Learning + Fine-Tuning)",
  },
  {
    criterion: "Prétraitement",
    baseline: "224 × 224 RGB, normalisation [0, 1]",
    transfer: "224 × 224 RGB, mobilenet_v2.preprocess_input [-1, 1]",
  },
  {
    criterion: "Déséquilibre classes",
    baseline: "Pondération automatique (class_weight = 'balanced')",
    transfer: "Pondération + augmentation uniquement sur Train",
  },
  {
    criterion: "Reproductibilité",
    baseline: "Seeds fixées (42), EarlyStopping, ModelCheckpoint",
    transfer: "Seeds fixées (42), ReduceLROnPlateau, versions épinglées",
  },
];

export const PRECISION_COVERAGE_CURVE = [
  { threshold: 0.45, precision: 0.84, coverage: 0.98 },
  { threshold: 0.55, precision: 0.89, coverage: 0.94 },
  { threshold: 0.65, precision: 0.93, coverage: 0.88 },
  { threshold: 0.70, precision: 0.95, coverage: 0.84 },
  { threshold: 0.75, precision: 0.96, coverage: 0.78 },
  { threshold: 0.85, precision: 0.98, coverage: 0.64 },
  { threshold: 0.92, precision: 0.99, coverage: 0.46 },
];

export const PLANTDOC_MAPPING_ROWS = [
  { pv: "Apple___Apple_scab", pd: "Apple Scab Leaf", plant: "Pommier", disease: "Tavelure du pommier", match: "Commune" },
  { pv: "Apple___Cedar_apple_rust", pd: "Apple rust leaf", plant: "Pommier", disease: "Rouille grillagée", match: "Commune" },
  { pv: "Apple___healthy", pd: "Apple leaf", plant: "Pommier", disease: "Feuille saine", match: "Commune" },
  { pv: "Corn_(maize)___Common_rust_", pd: "Corn rust leaf", plant: "Maïs", disease: "Rouille commune", match: "Commune" },
  { pv: "Grape___Black_rot", pd: "Grape leaf black rot", plant: "Vigne", disease: "Black-rot", match: "Commune" },
  { pv: "Potato___Early_blight", pd: "Potato leaf early blight", plant: "Pomme de terre", disease: "Alternariose", match: "Commune" },
  { pv: "Potato___Late_blight", pd: "Potato leaf late blight", plant: "Pomme de terre", disease: "Mildiou", match: "Commune" },
  { pv: "Squash___Powdery_mildew", pd: "Squash Powdery mildew leaf", plant: "Courge", disease: "Oïdium", match: "Commune" },
  { pv: "Tomato___Early_blight", pd: "Tomato Early blight leaf", plant: "Tomate", disease: "Alternariose", match: "Commune" },
  { pv: "Tomato___Late_blight", pd: "Tomato leaf late blight", plant: "Tomate", disease: "Mildiou", match: "Commune" },
  { pv: "Tomato___healthy", pd: "Tomato leaf", plant: "Tomate", disease: "Feuille saine", match: "Commune" },
  { pv: "Out_of_Distribution", pd: "Soybean leaf / Raspberry leaf", plant: "Soja / Framboisier", disease: "Absente de PlantVillage", match: "Test hors distribution" },
];
