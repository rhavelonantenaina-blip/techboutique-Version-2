# Application Android native — TechBoutique

L’application mobile Android est écrite nativement en Java dans `android/`.
Elle ne charge pas le frontend React/Vite et ne dépend pas de Capacitor.

Le backend reste le serveur Node.js/NestJS partagé avec le web. La base de
données est également commune : Android appelle les mêmes endpoints
`/api/v1` et lit le même état de catalogue que l’application web.

## Architecture

- `android/app/src/main/java/mg/techboutique/app/MainActivity.java` :
  interface native Android.
- `ApiClient.java` : client HTTP natif vers le serveur Node.js.
- `ApiConfig.java` : URL API configurable au build.
- `CatalogSnapshotParser.java` : lecture du snapshot public partagé.
- `backend/src/main.ts` : serveur Node/NestJS partagé web + mobile.
- `DATABASE_URL` ou `DB_PATH` : base durable commune au serveur.

L’application mobile ne possède pas de base locale de production. Elle
synchronise le catalogue public depuis `/api/v1/public/snapshot`.

## Prérequis

- Node.js 20+
- Android Studio ou SDK Android 34+
- JDK 17
- Une URL HTTPS vers le backend Node.js

## Configurer l’API

La valeur par défaut est le backend de production. Pour une autre instance,
définir `VITE_API_BASE_URL` au moment du build :

```bash
VITE_API_BASE_URL="https://api.example.com" npm run android:sync
```

Cette URL doit être un origin HTTPS, sans `/api/v1`.

## Construire l’application native

```bash
# APK debug
npm run android:sync

# APK release signé
npm run android:build

# Android App Bundle release
npm run android:bundle
```

Les sorties sont générées dans :

- `android/app/build/outputs/apk/debug/app-debug.apk`
- `android/app/build/outputs/apk/release/app-release.apk`
- `android/app/build/outputs/bundle/release/app-release.aab`

## Installer sur un appareil

Avec un appareil connecté ou un émulateur démarré :

```bash
npm run android:open
```

Cette commande installe la version debug via Gradle/ADB.

## Synchroniser web et mobile

```bash
VITE_API_BASE_URL="https://api.example.com" npm run sync:clients
```

Cette commande construit le web, puis construit l’application Android native
avec la même URL API. Les clients restent indépendants dans leur code, mais
partagent les endpoints, les règles serveur et la base de données.

## Signature release

Créer `android/keystore.properties` sans le committer :

```properties
storeFile=/chemin/absolu/techboutique.keystore
storePassword=...
keyAlias=...
keyPassword=...
```

Le build release refuse volontairement une signature debug.

## Sécurité réseau

- HTTPS uniquement (`android:usesCleartextTraffic="false"`).
- Aucun serveur Node.js embarqué dans l’APK.
- Aucun accès direct à SQLite/PostgreSQL depuis Android.
- Toutes les lectures et écritures passent par le backend partagé.
