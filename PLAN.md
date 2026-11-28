# Plan de Implementación: Buscador Diario de Vacantes en NestJS para Azure

## Descripción del Objetivo

Construir un sistema *headless* (sin frontend) en **NestJS** (TypeScript) desplegado en **Azure App Service**, disparado diariamente mediante una **Azure Function (Timer Trigger)**, con persistencia en **Azure Table Storage**. El sistema buscará vacantes acordes a tu perfil (**Senior Backend Developer C# / .NET / .NET Framework / Microservicios / Azure**, remoto **LATAM / USA**, inglés **B2**), puntuará las coincidencias, evitará duplicados y te enviará un correo HTML detallado a tu Gmail que incluya para cada oferta: **resumen técnico, enlace directo a la publicación/postulación y medios de contacto con la empresa o reclutador para enviar tu CV**.

---

## Decisiones Técnicas y Aclaraciones

- **Envío de correo (Nodemailer + tu cuenta de Gmail — 100% gratuito)**:
  - **Nodemailer** no es un servicio de pago ni una plataforma externa: es una librería gratuita y de código abierto para Node.js que permite a la app conectarse a tu propia cuenta de **Gmail** vía SMTP.
  - Solo necesitarás generar una **Contraseña de aplicación (App Password)** en la configuración de seguridad de tu cuenta de Google (gratis) y colocar tu correo y esa clave en las variables de entorno (`SMTP_USER`, `SMTP_PASS`). También queda compatible con Outlook, Resend o SendGrid si alguna vez quisieras cambiar sin tocar código.
- **Disparador diario**: **Azure Function (Timer Trigger)** (TypeScript / Azure Functions v4) programada a las `08:00 AM` (`America/Lima` / `UTC-5`, NCRONTAB `0 0 13 * * *`) que invoca el endpoint protegido `POST /jobs/run` de la app NestJS en App Service.
- **Persistencia / Deduplicación**: **Azure Table Storage** (`@azure/data-tables`) en producción y archivo JSON local (`data/seen-jobs.json`) en desarrollo.
- **Información accionable por vacante**: Cada resultado en el correo incluirá resumen estructurado, enlace directo de la publicación/postulación y bloque dedicado de contacto para enviar tu CV.

> **Nota sobre extracción realista de contactos de reclutadores/empresas**
> No todos los portales publican un correo electrónico directo en la oferta. Para resolver esto de forma honesta y útil sin inventar datos, implementaremos un servicio `ContactExtractorService` que extrae en orden de prioridad:
> 1. **Correos electrónicos** explícitos en la descripción o payload de la API (filtrando direcciones `noreply`, `example`, etc.).
> 2. **Nombre/perfil de reclutador, teléfono/WhatsApp o formulario ATS directo** (`applyUrl` como Greenhouse, Lever, Workday, SmartRecruiters, etc.) cuando aparezcan en la oferta.
> 3. **Sitio web / página de Careers / LinkedIn de la empresa** provisto por la API del portal.
> 4. **Respaldo accionable**: cuando la publicación no incluya email ni contacto directo, se incluirá el enlace directo de postulación junto con un enlace pre-construido de búsqueda de reclutadores de esa empresa en LinkedIn (etiquetado explícitamente como búsqueda sugerida) para facilitar el envío directo de tu CV.

> **Nota sobre bloqueos anti-bot en LinkedIn y Computrabajo**
> LinkedIn y Computrabajo suelen bloquear peticiones directas desde IPs de Azure (muros de login o desafíos anti-bot). El sistema integrará de serie portales abiertos estables (Remotive, RemoteOK, Himalayas, Jobicy, We Work Remotely, Get on Board), soporte listo para agregador vía API (`JSEARCH_API_KEY` / `SERPAPI_KEY` que indexa LinkedIn, Indeed y Computrabajo sin bloqueos) y adaptadores directos opcionales que reportan limpiamente en el correo si fueron bloqueados sin detener el resto de la búsqueda.

---

## Arquitectura Propuesta

```mermaid
flowchart LR
    AzFunc["Azure Function (Timer Trigger 08:00 AM)"] -->|"POST /jobs/run + x-api-key"| NestAPI["NestJS App Service (Headless)"]
    NestAPI --> Orch["JobSearchOrchestrator"]
    Orch --> P1["Remotive / RemoteOK / Himalayas"]
    Orch --> P2["Jobicy / WeWorkRemotely / GetOnBoard"]
    Orch --> P3["Agregador API (JSearch/SerpApi) + Opcionales"]
    P1 & P2 & P3 --> Norm["Normalizador + ContactExtractorService"]
    Norm --> Match["ProfileMatcherService (Scoring C#/.NET/Azure/Remoto)"]
    Match --> Store["Azure Table Storage (SeenJobsRepository)"]
    Store --> Mail["EmailService (Nodemailer + Gmail SMTP)"]
```

---

## Estructura y Componentes a Construir

El workspace contendrá dos componentes desacoplados dentro de `D:\BusquedaTrabajo`:
1. La aplicación principal **NestJS** en la raíz (`src/`, `test/`, `package.json`).
2. La **Azure Function (Timer Trigger)** en `azure-function-trigger/` (TypeScript / Azure Functions v4) encargada de disparar diariamente el endpoint protegido de la app NestJS.

---

### 1. Configuración y Perfil Técnico (`src/config/`)

- **`package.json`**: Dependencias principales (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/config`, `@nestjs/schedule`, `axios`, `cheerio`, `nodemailer`, `@azure/data-tables`, `joi`).
- **`.env.example`**: Variables documentadas para puerto (`PORT`), clave de disparo (`TRIGGER_API_KEY`), Azure Table Storage (`AZURE_STORAGE_CONNECTION_STRING`, `AZURE_TABLE_NAME`), Gmail SMTP (`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `MAIL_TO`), `DRY_RUN`, `MIN_MATCH_SCORE`, `ENABLE_INTERNAL_CRON`, y API keys opcionales (`JSEARCH_API_KEY`, `SERPAPI_KEY`).
- **`src/config/env.validation.ts`**: Validación de variables de entorno al arranque con `joi`.
- **`src/config/candidate-profile.config.ts`**: Definición ponderada de tu perfil basada en tu CV:
  - **Core Microsoft / Backend (+peso alto)**: `C#`, `.NET`, `.NET Core`, `.NET 6`, `.NET 8`, `.NET Framework`, `ASP.NET`, `ASP.NET Core`, `Web API`, `ASP.NET MVC`, `Microservices`, `Microservicios`.
  - **Azure (+peso alto/medio)**: `Azure`, `Azure Functions`, `App Service`, `API Management`, `Table Storage`, `Azure SQL`, `Blob Storage`, `Service Bus`.
  - **Backend secundario & Arquitectura (+peso medio)**: `NestJS`, `Node.js`, `TypeScript`, `Entity Framework`, `EF Core`, `LINQ`, `Dapper`, `REST API`, `JWT`, `Swagger`, `AutoMapper`, `FluentValidation`, `Repository Pattern`, `Clean Architecture`, `Docker`, `Jenkins`, `Scrum`.
  - **Bases de datos & Legacy (+peso medio/bonus)**: `SQL Server`, `Oracle`, `MySQL`, `Windows Forms`, `WebForms`, `IIS`, `Crystal Reports`.
  - **Dominios con ventaja competitiva (+bonus)**: `Banking`, `Fintech`, `Insurance`, `Seguros`, `ERP`, `Billing`, `POS`, `E-invoicing`.
  - **Seniority y Modalidad**: `Senior`, `Sr`, `Lead`, `Architect`, `10+ years`, `Remote`, `Remoto`, `LATAM`, `Peru`, `USA`, `Worldwide`, `Americas`.
  - **Exclusiones**: `Junior`, `Trainee`, `Intern`, ofertas presenciales fuera de región o puramente ajenas al stack backend.

---

### 2. Proveedores de Portales de Empleo (`src/providers/`)

- **`src/providers/job-provider.interface.ts`**: Contrato común `JobProvider` y tipo `RawJobOffer`:

```typescript
export interface RawJobOffer {
  externalId: string;
  source: string;
  title: string;
  company: string;
  companyUrl?: string;
  location: string;
  remoteType: 'remote' | 'hybrid' | 'onsite' | 'unknown';
  url: string;
  applyUrl?: string;
  description: string;
  tags: string[];
  publishedAt?: Date;
  salary?: string;
  recruiterName?: string;
  contactEmail?: string;
}
```

- **`src/providers/implementations/`**:
  - `remotive.provider.ts` (API JSON pública, incluye `url` y datos de empresa/postulación).
  - `remoteok.provider.ts` (API JSON pública con `apply_url` y tags).
  - `himalayas.provider.ts` (API JSON pública con filtros de ubicación/timezone y datos de empresa).
  - `jobicy.provider.ts` (API JSON pública de trabajo remoto).
  - `weworkremotely.provider.ts` (Feeds RSS oficiales parseados con `cheerio`).
  - `getonboard.provider.ts` (Enfoque LATAM, inglés/español).
  - `jsearch-aggregator.provider.ts` (Opcional vía `JSEARCH_API_KEY` para cubrir LinkedIn, Indeed y Computrabajo de forma estable con `job_apply_link` y `employer_website`).
  - `linkedin-guest.provider.ts` y `computrabajo.provider.ts` (Adaptadores opcionales con detección limpia de bloqueos 403/429/login wall).

---

### 3. Extracción de Contacto, Normalización y Matching (`src/matching/`)

- **`src/matching/contact-extractor.service.ts`**: Construye el bloque accionable de contacto para cada oferta:

```typescript
export interface JobContactInfo {
  emails: string[];
  phonesOrWhatsapp: string[];
  applyUrl: string;
  postingUrl: string;
  companyWebsite?: string;
  linkedinUrls: string[];
  recruiterName?: string;
  recruiterSearchUrl: string;
  howToApplySummary: string;
}
```

  - Extrae emails válidos del texto/HTML de la descripción (descartando `noreply@`, `no-reply@`, dominios de imágenes o trackers).
  - Extrae números de teléfono/WhatsApp (frecuentes en ofertas LATAM) y enlaces a perfiles de LinkedIn o páginas de carreras incluidos en el texto.
  - Distingue entre `postingUrl` (donde está publicada la oferta) y `applyUrl` (enlace directo de postulación/ATS si es distinto).
  - Genera `howToApplySummary` claro para saber exactamente dónde y cómo enviar tu CV.

- **`src/matching/job-normalizer.service.ts`**: Limpia HTML preservando texto legible para generar un **resumen conciso** (`summarySnippet`) con los puntos clave de la oferta (stack requerido, experiencia, salario y responsabilidades), normaliza URLs y deduplica ofertas repetidas entre portales.
- **`src/matching/profile-matcher.service.ts`**: Filtra por modalidad/ubicación (remoto / LATAM / USA), descarta perfiles Junior/no compatibles y calcula el score ponderado (`0-100`) destacando qué tecnologías de tu perfil coincidieron (`matchedSkills`).

---

### 4. Persistencia en Azure Table Storage (`src/storage/`)

- **`src/storage/seen-jobs.repository.ts`**: Interfaz común `SeenJobsRepository` (`filterUnseen`, `markAsSeen`).
- **`src/storage/azure-table-seen-jobs.repository.ts`**: Implementación con `@azure/data-tables`:
  - Crea la tabla automáticamente si no existe (`createTable` idempotente).
  - Almacena cada vacante enviada usando `PartitionKey` (`YYYY-MM`) y `RowKey` (hash SHA-256 de la huella canónica) junto con `title`, `company`, `source`, `url` y `sentAt`.
- **`src/storage/file-seen-jobs.repository.ts`**: Fallback local (`data/seen-jobs.json`) cuando no esté configurada `AZURE_STORAGE_CONNECTION_STRING` (ideal para desarrollo local).

---

### 5. Notificaciones por Correo (`src/notifications/`)

- **`src/notifications/email-template.builder.ts`**: Genera el correo HTML diario estructurado en tarjetas por cada vacante encontrada, ordenadas de mayor a menor afinidad. Cada tarjeta mostrará:
  1. **Encabezado**: Título del puesto, Empresa, Score de afinidad (`%`), Portal de origen y Modalidad/Región.
  2. **Resumen de la vacante**: Extracto limpio de responsabilidades/requisitos + etiquetas de tus skills detectadas (`C#`, `.NET`, `Azure Functions`, etc.) + rango salarial si está disponible.
  3. **Links de publicación y postulación**:
     - Botón/link **"Ver publicación original"** (`postingUrl`).
     - Botón/link **"Postular directamente"** (`applyUrl`, si difiere del link de publicación).
  4. **Cómo contactar / Enviar CV** (bloque destacado):
     - Emails de contacto extraídos (con enlace `mailto:` directo).
     - Reclutador / LinkedIn / WhatsApp si fueron detectados en la oferta.
     - Sitio web de la empresa y enlace directo sugerido para localizar al reclutador en LinkedIn si la oferta no incluyó correo explícito.
  - Al final incluye una tabla de estado de cada portal consultado (`ok`, `blocked`, `error`).
- **`src/notifications/email.service.ts`**: Envío gratuito con `nodemailer` conectado a tu cuenta de **Gmail** vía SMTP (con App Password) y soporte de modo `DRY_RUN=true` que guarda el correo HTML generado en `tmp/last-email-preview.html` para inspeccionarlo localmente antes de enviar correos reales.

---

### 6. Endpoints NestJS y Azure Function Trigger (`src/jobs/`, `src/health/`, `azure-function-trigger/`)

- **`src/health/health.controller.ts`**: `GET /health` para verificación de salud en Azure App Service.
- **`src/jobs/jobs.controller.ts`**: `POST /jobs/run` protegido mediante guard con header `x-api-key` (`TRIGGER_API_KEY`).
- **`src/jobs/daily-search.cron.ts`**: Cron opcional en NestJS controlado por `ENABLE_INTERNAL_CRON` (`false` por defecto al usar Azure Function).
- **`azure-function-trigger/`**: Proyecto ligero de **Azure Functions v4 (Node/TypeScript)** con:
  - `src/functions/dailyJobSearchTrigger.ts`: `app.timer('dailyJobSearchTrigger', ...)` programado a las `08:00 AM` (`America/Lima`) haciendo `POST` a `${JOB_BOT_BASE_URL}/jobs/run` con el header `x-api-key`, timeout amplio ante cold start y logging claro de la respuesta.
  - `host.json`, `package.json`, `tsconfig.json`, `local.settings.json.example`.

---

### 7. Documentación de Despliegue (`README.md`)

Guía paso a paso para:
1. Crear el App Password de Gmail y probar localmente en modo `DRY_RUN` y envío real.
2. Desplegar la app NestJS en **Azure App Service** + configurar **Azure Storage Account (Table Storage)**.
3. Desplegar `azure-function-trigger` en **Azure Functions (Consumption Plan)** apuntando a tu App Service.

---

## Plan de Verificación

### Pruebas Automatizadas
- `npm run build` — Compilación TypeScript de la app NestJS y de `azure-function-trigger`.
- `npm run lint` — Verificación de estilo y reglas ESLint.
- `npm test` — Pruebas unitarias con Jest para:
  - `ContactExtractorService` (extracción de emails válidos, filtrado de `noreply`, detección de WhatsApp/LinkedIn, `applyUrl` vs `postingUrl`, y fallback de búsqueda de reclutadores).
  - `ProfileMatcherService` (scoring C#/.NET/Azure/Microservicios/Remoto LATAM-USA y exclusiones).
  - `JobNormalizerService` y deduplicación multi-portal.
  - `AzureTableSeenJobsRepository` (mock de `TableClient` verificando generación segura de `RowKey` y filtrado de ya vistas).
  - `EmailTemplateBuilder` (verificación de que el HTML contiene resumen, link de publicación y sección de contacto en cada tarjeta).
  - `JobSearchOrchestratorService` y guard `x-api-key` de `POST /jobs/run`.

### Verificación Manual
1. Ejecutar localmente `npm run start:dev` en modo `DRY_RUN=true`.
2. Verificar `GET http://localhost:3000/health` (`200 OK`).
3. Disparar `POST http://localhost:3000/jobs/run` con `x-api-key` y abrir el HTML generado localmente para comprobar que cada vacante trae **resumen**, **link directo de publicación/postulación** y **datos/guía de contacto para enviar el CV**.
4. Confirmar una segunda corrida para validar la deduplicación y probar envío real hacia tu Gmail.
