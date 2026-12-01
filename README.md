# PhytoVision — Détection des maladies des plantes

Application web de diagnostic foliaire assistée par vision par ordinateur et Deep Learning (prétraitement 224×224 RGB, segmentation OpenCV HSV, CNN / MobileNetV2, explicabilité Grad-CAM, historique cloud Firebase et assistant botanique).

Réalisée par **Chaymae RIFKI** et **Imane OUBOUNI**, encadrée par **Pr. Youness Idrissi Khamlichi**.

## Prérequis

- Node.js 20+ (recommandé : Node.js 22)
- npm

## Installation et lancement en local (VS Code)

```bash
npm install
```

Créez un fichier `.env` à la racine du projet (à partir de `.env.example`) et ajoutez votre clé API Gemini :

```env
GEMINI_API_KEY=votre_cle_api_gemini
```

Lancez le serveur de développement :

```bash
npm run dev
```

Ouvrez ensuite `http://localhost:3000` dans votre navigateur.

## Structure du projet

- `server.ts` — Serveur Express + API (`/api/analyze`, `/api/chat`, `/api/deliverables`, `/api/health`)
- `src/` — Interface React + TypeScript + Tailwind CSS + Firebase Auth/Firestore
- `python_project/` — Pipeline Python (OpenCV, TensorFlow/Keras, Grad-CAM, Flask) consultable dans l'onglet *Code Python*
