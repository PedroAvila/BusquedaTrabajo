# Job Search Bot 🤖

Servicio backend **headless** en NestJS que busca vacantes diariamente según el perfil de Pedro Ávila (Senior .NET / C# / Azure Backend Developer), filtra las coincidencias y envía un correo HTML con resumen, link de postulación y datos de contacto de cada empresa.

## Arquitectura

```
Azure Function Timer (08:00 AM Lima)
       │  POST /jobs/run
       ▼
NestJS App Service (Headless)
       │
       ├── Proveedores (Remotive, RemoteOK, Himalayas, Jobicy, WeWorkRemotely, GetOnBoard, JSearch*)
       ├── Normalización + Deduplicación
       ├── ProfileMatcher (Scoring C#/.NET/Azure/Microservices/Remote)
       ├── Azure Table Storage (vacantes ya enviadas)
       └── Gmail SMTP (Nodemailer) → correo HTML con resumen + contacto
```

## Requisitos previos

- **Node.js 24.15.0** (nvm scoop: `C:\Users\user\scoop\persist\nvm\.nodejs`)
- **Azure CLI** (`az login`)
- Cuenta de **Azure** con Storage Account (Table Storage)
- Cuenta de **Gmail** con una App Password generada

## Inicio rápido (Local)

```bash
# 1. Copiar variables de entorno
cp .env.example .env

# 2. Instalar dependencias
npm install

# 3. Ejecutar en modo DRY_RUN (no envía correo, genera HTML en tmp/)
npm run start:dev

# 4. Disparar manualmente el flujo
curl -X POST http://localhost:3000/jobs/run -H "x-api-key: dev-local-api-key"

# 5. Revisar el correo generado
start tmp\last-email-preview.html
```

## Generar App Password de Gmail (gratuito)

1. Ve a [myaccount.google.com/security](https://myaccount.google.com/security).
2. Activa **Verificación en 2 pasos** si no la tienes.
3. Busca **"Contraseñas de aplicaciones"** (App passwords).
4. Crea una nueva contraseña → selecciona "Otro (nombre personalizado)" → `Job Search Bot`.
5. Copia la contraseña de 16 caracteres al `.env` como `SMTP_PASS`.

## Despliegue en Azure

### 1. Azure Storage Account (Table Storage)

```bash
az group create --name rg-jobbot --location eastus
az storage account create --name stjobbot --resource-group rg-jobbot --sku Standard_LRS
az storage account show-connection-string --name stjobbot --resource-group rg-jobbot --query connectionString -o tsv
# Copia la connection string → AZURE_STORAGE_CONNECTION_STRING en App Settings
```

### 2. Azure App Service (Node 24 LTS)

```bash
az appservice plan create --name plan-jobbot --resource-group rg-jobbot --sku B1 --is-linux
az webapp create --name app-jobbot --resource-group rg-jobbot --plan plan-jobbot --runtime "NODE:22-lts"

# Configurar variables de entorno en App Service
az webapp config appsettings set --name app-jobbot --resource-group rg-jobbot --settings \
  NODE_ENV=production \
  PORT=8080 \
  TRIGGER_API_KEY="<tu-clave-secreta>" \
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
  ENABLE_INTERNAL_CRON=false \
  MIN_MATCH_SCORE=45

# Deploy (ZIP deploy)
npm run build
Compress-Archive -Path dist,node_modules,package.json -DestinationPath deploy.zip
az webapp deployment source config-zip --name app-jobbot --resource-group rg-jobbot --src deploy.zip
```

### 3. Azure Function Timer Trigger

```bash
cd azure-function-trigger
npm install
npm run build

az functionapp create \
  --name fn-jobbot-trigger \
  --resource-group rg-jobbot \
  --storage-account stjobbot \
  --consumption-plan-location eastus \
  --runtime node \
  --runtime-version 22 \
  --functions-version 4

az functionapp config appsettings set --name fn-jobbot-trigger --resource-group rg-jobbot --settings \
  JOB_BOT_BASE_URL="https://app-jobbot.azurewebsites.net" \
  JOB_BOT_API_KEY="<misma-clave-secreta>" \
  REQUEST_TIMEOUT_MS=120000

# Deploy Function
func azure functionapp publish fn-jobbot-trigger
```

## Verificación manual

```bash
# Health check
curl https://app-jobbot.azurewebsites.net/health

# Disparar corrida manual
curl -X POST https://app-jobbot.azurewebsites.net/jobs/run \
  -H "x-api-key: <tu-clave-secreta>"
```

## Tests

```bash
npm test          # Pruebas unitarias
npm run test:cov  # Con reporte de cobertura
npm run build     # Verificar compilación TypeScript
npm run lint      # ESLint
```

## Agregar portales adicionales

Ver `AGENT.md` → sección "Agregar un nuevo portal de vacantes".

## Variables de entorno

Ver `.env.example` para la lista completa documentada.
# BusquedaTrabajo
