# Job Search Bot 🤖

Servicio **headless** en **Azure Functions (Node.js/TypeScript)** que busca vacantes diariamente según el perfil de Pedro Ávila (Senior .NET / C# / Azure Backend Developer), filtra las coincidencias y envía un correo HTML con resumen, link de postulación y datos de contacto de cada empresa.

> **No requiere App Service ni servidor HTTP propio.** Todo el pipeline vive dentro de una sola Azure Function.

## Arquitectura

```text
Azure Function App (Consumption, Node 22+)
│
├── Timer Trigger  08:00 Lima (13:00 UTC)
│      └── runJobSearch()
│
├── HTTP Trigger   POST /api/jobs/run  (function key)
│      └── runJobSearch()
│
└── runJobSearch()
       ├── Configuración + validación
       ├── Proveedores (Remotive, RemoteOK, Himalayas, Jobicy,
       │   WeWorkRemotely, WorkingNomads, GetOnBoard, Bumeran,
       │   Arbeitnow, JobTech, NAV, Landing.jobs, Greenhouse,
       │   Adzuna*, JSearch*, LinkedIn*, Computrabajo*)
       ├── Normalización + deduplicación
       ├── ProfileMatcher (gate must-have + geo ADR-0003 + score)
       ├── Azure Table Storage (vacantes ya enviadas)
       └── Gmail SMTP (Nodemailer) → correo HTML
```

`*` Proveedores opcionales (Adzuna requiere API keys; JSearch requiere RapidAPI;
LinkedIn/Computrabajo requieren `ENABLE_DIRECT_SCRAPERS=true`).

## Estructura del proyecto

```text
D:\BusquedaTrabajo\
├── azure-function-trigger/        # Único proyecto desplegable
│   ├── src/
│   │   ├── functions/             # Timer + HTTP manual
│   │   └── core/
│   │       ├── config.ts
│   │       ├── candidate-profile.config.ts
│   │       ├── search-queries.config.ts
│   │       ├── composition-root.ts
│   │       ├── job-search.service.ts
│   │       ├── run-job-search.ts
│   │       ├── providers/
│   │       ├── matching/
│   │       ├── storage/
│   │       └── notifications/
│   ├── test/
│   ├── host.json
│   ├── local.settings.json.example
│   └── package.json
├── ADR/
├── README.md
└── DOCUMENTATION.md
```

## Requisitos previos

- **Node.js 22+** (el proyecto se probó con 24.15.0; Azure Functions usa Node 22 LTS).
- **Azure Functions Core Tools v4** (`func --version`).
- **Azure CLI** (`az login`).
- Cuenta de **Azure** con Storage Account (Table Storage).
- Cuenta de **Gmail** con una App Password generada.

## Inicio rápido (local)

```powershell
cd azure-function-trigger

# 1. Instalar dependencias
npm install

# 2. Crear configuración local
Copy-Item local.settings.json.example local.settings.json

# 3. Editar local.settings.json:
#    - DRY_RUN=true para no enviar correo
#    - AZURE_STORAGE_CONNECTION_STRING vacío usa data/seen-jobs.json
#    - SMTP_USER / SMTP_PASS / MAIL_TO para envío real
#    - AzureWebJobsStorage: usa Azurite (recomendado) o una connection string real

# 4. Compilar y arrancar el host de Functions
npm run build
npm start
```

Disparar manualmente:

```powershell
curl -X POST http://localhost:7071/api/jobs/run
```

Si usas `AzureWebJobsStorage=UseDevelopmentStorage=true`, necesitas Azurite corriendo:

```powershell
npm install -g azurite
azurite
```

En local normalmente no se exige function key. Si el host la pide, usa la clave que muestra `func start` o el portal.

Revisar el correo generado en modo `DRY_RUN`:

```powershell
start tmp\last-email-preview.html
```

## Generar App Password de Gmail

1. Ve a [myaccount.google.com/security](https://myaccount.google.com/security).
2. Activa **Verificación en 2 pasos**.
3. Busca **"Contraseñas de aplicaciones"**.
4. Crea una nueva contraseña para `Job Search Bot`.
5. Copia la contraseña de 16 caracteres en `SMTP_PASS`.

## Configuración

Todas las variables se configuran como **App Settings** de la Function o en `local.settings.json`.

| Variable | Descripción | Default |
|---|---|---|
| `AzureWebJobsStorage` | Storage requerido por el host de Functions para el Timer | — |
| `AZURE_STORAGE_CONNECTION_STRING` | Table Storage para deduplicación | vacío = JSON local |
| `AZURE_TABLE_NAME` | Nombre de la tabla | `SeenJobOffers` |
| `LOCAL_SEEN_JOBS_PATH` | JSON local de desarrollo | `data/seen-jobs.json` |
| `DRY_RUN` | `true` guarda HTML sin enviar correo | `true` |
| `DRY_RUN_OUTPUT_PATH` | Ruta del HTML en DRY_RUN | `tmp/last-email-preview.html` |
| `MIN_MATCH_SCORE` | Puntaje mínimo | `45` |
| `MAX_JOBS_IN_EMAIL` | Máximo de vacantes por correo | `25` |
| `SEND_EMAIL_WHEN_EMPTY` | Enviar correo aunque no haya vacantes | `false` |
| `REQUEST_TIMEOUT_MS` | Timeout por portal | `15000` |
| `ENABLE_DIRECT_SCRAPERS` | Activa LinkedIn/Computrabajo directos | `false` |
| `ENABLE_BUMERAN` | Activa Bumeran (Perú) | `true` |
| `ENABLE_GREENHOUSE` | Activa Greenhouse (USA/México/Sudamérica) | `true` |
| `GREENHOUSE_BOARDS` | Tokens de empresas de Greenhouse separados por coma | lista curada |
| `ALLOW_UNVERIFIED_FOREIGN_REMOTE` | Acepta "Remote - país objetivo" sin confirmar que admita Perú | `false` |
| `JSEARCH_API_KEY` | RapidAPI JSearch (LinkedIn/Indeed/Google Jobs) | vacío = desactivado |
| `ADZUNA_APP_ID` | Adzuna app id (UK/DE/FR/NL/PL/AU/CA/US/ES/IT/AT/BE/CH) | vacío = desactivado |
| `ADZUNA_APP_KEY` | Adzuna app key | vacío = desactivado |
| `SMTP_HOST` | Servidor SMTP | `smtp.gmail.com` |
| `SMTP_PORT` | Puerto SMTP | `465` |
| `SMTP_SECURE` | TLS directo | `true` |
| `SMTP_USER` | Tu Gmail | — |
| `SMTP_PASS` | App Password de Gmail | — |
| `MAIL_FROM` | Remitente | `Job Search Bot <SMTP_USER>` |
| `MAIL_TO` | Destino | `SMTP_USER` |

### ⏳ Pendiente: activar Adzuna (gratuito para uso personal)

Landing.jobs ya está activo (API pública, sin clave). Para activar Adzuna:

1. Registrarse en [developer.adzuna.com/signup](https://developer.adzuna.com/signup) marcando **"Personal job search"** (no pide tarjeta; entrega `app_id` y `app_key` al instante).
2. Copiar las credenciales en `azure-function-trigger/local.settings.json`:
   ```json
   "ADZUNA_APP_ID": "<adzuna-app-id>",
   "ADZUNA_APP_KEY": "<adzuna-app-key>"
   ```
3. Cargarlas también como App Settings de la Function en Azure:
   ```bash
   az functionapp config appsettings set --name fn-jobbot-trigger --resource-group rg-jobbot --settings \
     ADZUNA_APP_ID="<adzuna-app-id>" \
     ADZUNA_APP_KEY="<adzuna-app-key>"
   ```
4. Verificar en los logs que Adzuna deja de aparecer como `skipped` (los App Settings se aplican sin redesplegar).

Notas: Adzuna se consulta país por país (no hay endpoint único "Europa"); el plan gratuito es para uso personal/evaluación y el código actual hace 13 consultas diarias (1 por país), muy por debajo del límite.

## Búsquedas y scoring

Las queries viven en **`src/core/search-queries.config.ts`** (fuente única de verdad). Cada portal usa su formato:

- **LinkedIn:** frases exactas con comillas (`.NET Developer`, `C# Developer`, `NestJS Developer`, `Node.js Developer`, `Full Stack .NET`, `Software Engineer .NET`).
- **JSearch:** 5 queries por corrida con `remote_jobs_only`; dos globales/LATAM y tres países rotativos entre `ie`, `ee`, `mt`, `rs`, `ch`, `at`, `be`, `au`, `pl`, `hu`, `dk` y `nl` para cubrir los huecos de Adzuna sin agotar la cuota gratuita.
- **Computrabajo:** slugs remotos (`/trabajo-de-{slug}-en-remoto`) y de Lima (`/trabajo-de-{slug}-en-lima`) para capturar híbridas; incluye `full-stack`, `analista-programador` y `tech-lead`.
- **GetOnBoard:** búsqueda por texto (`c#`, `nestjs`, `node.js`, `typescript`, `backend`, `full stack .net`, `backend engineer`, `software engineer .net`, `analista programador`, `tech lead`, `desarrollador full stack`).
- **Bumeran:** sitemap + regex de slugs, porque no acepta búsqueda por texto.
- **Jobicy:** dos consultas por `geo` (`latam`, `europe`).
- **JobTech / NAV:** consultas en inglés y en el idioma local (`.NET`, `backend`, `utvikler`).
- **Adzuna:** `.NET` por país (`gb`, `de`, `fr`, `nl`, `pl`, `au`, `ca`, `us`, `es`, `it`, `at`, `be`, `ch`).
- **Greenhouse:** boards por empresa (`GREENHOUSE_BOARDS`); prefiltra títulos de backend y ubicaciones de USA, México y Sudamérica, y descarga el detalle para puntuar.

El `ProfileMatcher` prioriza el stack **Microsoft/.NET** (C#, .NET, ASP.NET, Azure) y mantiene **Node/NestJS/TypeScript** como stack secundario con menor peso. Antes de puntuar aplica:

1. **Filtros de título**: excluye roles junior/trainee, frontend, QA, DevOps, DBA, foco equivocado (Data/AI/Dynamics/Magento/Code Reviewer/Manager, etc.) y **híbridos frontend-heavy** con React/Angular/Vue/Ionic/Redux/Next/Svelte aunque el título diga `.NET`, `C#` o `Full Stack .NET`. También excluye un full-stack si la descripción nombra un framework frontend. **Excepción:** los roles **Node/NestJS + Angular/React** sí se aceptan (full-stack incluido) y no se penalizan; Node/NestJS con Vue/Ionic-only sigue excluido.
2. **Stack**: exige al menos un must-have real: C#, .NET, ASP.NET, NestJS o Node.js. `TypeScript`, `Web API`, Azure, SQL o Docker por sí solos no abren la puerta.
3. **Geografía (ADR-0003)**: en Perú se acepta remoto e híbrido en Lima/Callao; fuera de Perú solo remoto y solo si la oferta admite Perú/LATAM/worldwide. Se excluyen presenciales y "remotos" que exigen residencia en el extranjero.

Se aceptan explícitamente niveles **semi-senior** (`Semi Senior`, `Semisenior`, `SSR`) y **senior** (`Senior`, `Sr`, `Lead`). El puntaje mínimo por defecto sigue siendo `MIN_MATCH_SCORE=45`. Ver detalle de pesos y penalizaciones en [DOCUMENTATION.md](DOCUMENTATION.md#6-motor-de-puntuación).

Greenhouse mantiene su propio alcance geográfico (USA, México y Sudamérica) y las ofertas que ya devolvió otro portal se descartan por URL o por título + empresa, para no repetirlas en el correo.

## Despliegue en Azure

### 1. Storage Account y Function App

```bash
az group create --name rg-jobbot --location eastus
az storage account create --name stjobbot --resource-group rg-jobbot --sku Standard_LRS
az storage account show-connection-string --name stjobbot --resource-group rg-jobbot --query connectionString -o tsv

az functionapp create \
  --name fn-jobbot-trigger \
  --resource-group rg-jobbot \
  --storage-account stjobbot \
  --consumption-plan-location eastus \
  --runtime node \
  --runtime-version 22 \
  --functions-version 4
```

### 2. App Settings

```bash
az functionapp config appsettings set --name fn-jobbot-trigger --resource-group rg-jobbot --settings \
  AZURE_STORAGE_CONNECTION_STRING="<connection-string>" \
  AZURE_TABLE_NAME=SeenJobOffers \
  SMTP_HOST=smtp.gmail.com \
  SMTP_PORT=465 \
  SMTP_SECURE=true \
  SMTP_USER="pedroulisesavila@gmail.com" \
  SMTP_PASS="<app-password-16-chars>" \
  MAIL_FROM="Job Search Bot <pedroulisesavila@gmail.com>" \
  MAIL_TO="pedroulisesavila@gmail.com" \
  DRY_RUN=false \
  MIN_MATCH_SCORE=45 \
  MAX_JOBS_IN_EMAIL=25 \
  SEND_EMAIL_WHEN_EMPTY=false \
  REQUEST_TIMEOUT_MS=15000 \
  ENABLE_DIRECT_SCRAPERS=false \
  ENABLE_BUMERAN=true \
  ENABLE_GREENHOUSE=true \
  ALLOW_UNVERIFIED_FOREIGN_REMOTE=false \
  ADZUNA_APP_ID="<adzuna-app-id>" \
  ADZUNA_APP_KEY="<adzuna-app-key>"
```

### 3. Deploy

```bash
cd azure-function-trigger
npm ci
npm run build
func azure functionapp publish fn-jobbot-trigger --no-build
```

También puedes desplegar con el workflow de GitHub Actions incluido en `.github/workflows/`.

### 4. Verificación

```bash
# Ver la function key del trigger manual
az functionapp function keys list \
  --name fn-jobbot-trigger \
  --resource-group rg-jobbot \
  --function-name manualJobSearchTrigger

# Disparar manualmente
curl -X POST "https://fn-jobbot-trigger.azurewebsites.net/api/jobs/run?code=<function-key>"
```

El Timer Trigger se ejecuta todos los días a las **08:00 America/Lima** (`0 0 13 * * *` UTC).

## Tests

```bash
cd azure-function-trigger
npm test          # 116 tests
npm run test:cov  # Cobertura
npm run build     # Compilación TypeScript
npm run lint      # ESLint + Prettier
```

## Agregar un nuevo portal

1. Crear `src/core/providers/implementations/nombre-portal.provider.ts` implementando `JobProvider`.
2. Usar `httpGet()` y `buildProviderFailure()` de `provider-http.helper.ts`.
3. Si el portal acepta búsqueda por texto, agregar el formato en `src/core/search-queries.config.ts`.
4. Registrar la clase en `src/core/composition-root.ts`.
5. Agregar prueba en `test/`.
6. No agregar filtros de ubicación en el provider: eso lo resuelve `GeoEligibilityService` (ADR-0003).

## Notas

- No hay App Service, endpoint `/jobs/run` de App Service, `x-api-key` ni `/health`. El HTTP trigger manual usa la autenticación nativa de Functions.
- En Azure el filesystem es efímero: `AZURE_STORAGE_CONNECTION_STRING` es obligatorio en producción.
- **Bumeran** descarga su sitemap diario y lee el JSON-LD de cada aviso. Si el portal devuelve el shell JavaScript o un reto anti-bot, la corrida lo reporta como `blocked` y los demás portales siguen funcionando.
- Si Azure bloquea SMTP saliente, se puede reemplazar `EmailService` por una API HTTPS (Resend/SendGrid) sin tocar el resto del pipeline.
- Ver `ADR/0001-simplicidad-sin-sobreingenieria.md`, `ADR/0002-azure-function-unica.md` y `ADR/0003-remoto-hibrido-base-peru.md`.
