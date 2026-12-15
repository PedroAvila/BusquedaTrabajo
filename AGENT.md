# AGENT.md — Guía para agentes de IA que trabajen en este proyecto

> Este archivo cumple la misma función que un `CLAUDE.md` o `AGENTS.md`.
> Léelo siempre antes de proponer o ejecutar cambios en este repositorio.

## Qué hace este proyecto

Una **Azure Function (Node.js/TypeScript)** que busca vacantes de trabajo diariamente en múltiples portales, filtra las que coinciden con el perfil de **Pedro Ávila** (Senior .NET/C#/Azure backend developer, con base en Lima, Perú: remoto/híbrido local y remoto internacional sin reubicación), evita reenviar las ya enviadas y manda un correo HTML con resumen, links de postulación y datos de contacto.

- **Timer Trigger**: todos los días a las 08:00 America/Lima (`0 0 13 * * *` UTC).
- **HTTP Trigger manual**: `POST /api/jobs/run`, protegido por la function key nativa de Azure Functions.
- **Persistencia**: Azure Table Storage en producción; archivo JSON local en desarrollo.
- **Correo**: Nodemailer + Gmail SMTP.
- **No hay App Service ni servidor NestJS.**

## Regla de oro: SIMPLICIDAD (ver ADR/0001)

**No agregar complejidad sin necesidad real.** Antes de proponer una nueva capa, librería, patrón o base de datos, pregúntate:

> ¿Hay una forma más simple y directa de resolver esto que funcione igual de bien?

Si la hay, úsala. Este proyecto no es una plataforma enterprise; es una herramienta personal práctica.

## Estructura del proyecto

```text
D:\BusquedaTrabajo\
├── azure-function-trigger/        # Único proyecto desplegable
│   ├── src/
│   │   ├── functions/             # Timer + HTTP manual
│   │   └── core/
│   │       ├── config.ts
│   │       ├── logger.ts
│   │       ├── composition-root.ts
│   │       ├── run-job-search.ts
│   │       ├── job-search.service.ts
│   │       ├── candidate-profile.config.ts
│   │       ├── search-queries.config.ts
│   │       ├── providers/
│   │       ├── matching/
│   │       ├── storage/
│   │       └── notifications/
│   ├── test/
│   ├── host.json
│   ├── local.settings.json.example
│   └── package.json
├── ADR/
├── DOCUMENTATION.md
├── PLAN.md
├── README.md
└── AGENT.md
```

## Convenciones de código

- **TypeScript estricto**: `strict: true`. No usar `any` sin justificación.
- **Sin NestJS**: no usar `@nestjs/*`, `@Injectable()`, `ConfigService` ni decoradores de DI.
- **Wiring manual**: las dependencias se crean en `src/core/composition-root.ts`.
- **Servicios como clases normales**: constructores explícitos, sin decoradores.
- **Tolerancia a fallos en proveedores**: todo `fetchJobs()` debe capturar errores y devolver `ProviderFetchResult` con `status: 'blocked' | 'error'` sin propagar la excepción.
- **Logging**: usar `createLogger(Scope.name)` de `src/core/logger.ts`, no `console.log` directo.
- **Configuración**: leer desde `AppConfig` (`src/core/config.ts`), nunca hardcodear valores.
- **Búsquedas**: agregar o cambiar queries solo en `src/core/search-queries.config.ts`, no dentro de los providers.
- **Geografía**: toda regla de ubicación/modalidad vive en `GEO_POLICY` (`candidate-profile.config.ts`) y se aplica en `GeoEligibilityService`. No duplicar filtros geográficos en providers ni en el matcher.
- **Sin lógica en los handlers de Functions**: el timer y el HTTP solo llaman a `runJobSearch()`.
- **Secretos**: nunca commitear `local.settings.json` ni credenciales.

## Agregar un nuevo portal de vacantes

1. Crear `src/core/providers/implementations/nombre-portal.provider.ts` implementando `JobProvider`.
2. Usar `httpGet()` y `buildProviderFailure()` de `provider-http.helper.ts`.
3. Si el portal acepta búsqueda por texto, agregar su formato en `src/core/search-queries.config.ts`.
4. Registrar la clase en `src/core/composition-root.ts`.
5. Agregar prueba unitaria en `test/`.

## Comandos útiles

```bash
# Todo se ejecuta dentro de azure-function-trigger/
cd azure-function-trigger

# Instalar dependencias
npm install

# Desarrollo local (requiere Azure Functions Core Tools)
Copy-Item local.settings.json.example local.settings.json
npm run build
npm start

# Pruebas
npm test
npm run test:cov

# Build y lint
npm run build
npm run lint

# Disparo manual local
curl -X POST http://localhost:7071/api/jobs/run
```

## Variables de entorno críticas

| Variable | Descripción |
|---|---|
| `AzureWebJobsStorage` | Storage requerido por el host de Functions para el Timer |
| `AZURE_STORAGE_CONNECTION_STRING` | Azure Table Storage (vacío = JSON local en desarrollo) |
| `SMTP_USER` / `SMTP_PASS` | Gmail + App Password |
| `MAIL_TO` | Correo destino |
| `DRY_RUN` | `true` guarda HTML en disco sin enviar correo |
| `JSEARCH_API_KEY` | Opcional; activa el agregador JSearch |
| `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` | Opcional; activa Adzuna (UK/DE/FR/PL/AU/CA/US/EU) |
| `ENABLE_DIRECT_SCRAPERS` | Opcional; activa LinkedIn/Computrabajo directos |
| `ENABLE_BUMERAN` | Activa Bumeran (Perú); `true` por defecto |
| `ENABLE_GREENHOUSE` | Activa Greenhouse (boards de USA/México/Sudamérica); `true` por defecto |
| `GREENHOUSE_BOARDS` | Tokens de empresas de Greenhouse separados por coma; si falta usa la lista curada |
| `ALLOW_UNVERIFIED_FOREIGN_REMOTE` | `true` acepta "Remote - país objetivo" sin confirmar apertura; `false` por defecto |

## Tests

Corren con Jest y no necesitan levantar la Function.

```bash
cd azure-function-trigger
npm test               # 116 tests
npm run test:cov       # Cobertura
```

- Providers HTTP: mocks de `axios`.
- Storage: mocks del cliente de Azure.
- Orquestador: providers/repositorio/email falsos.
- Geografía: `geo-eligibility.spec.ts` cubre remoto, híbrido Lima, restricciones y ambigüedad.

## Despliegue

Ver `README.md`. El workflow de GitHub Actions despliega únicamente la Function; no hay App Service.
