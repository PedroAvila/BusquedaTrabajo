# AGENT.md — Guía para agentes de IA que trabajen en este proyecto

> Este archivo cumple la misma función que un `CLAUDE.md` o `AGENTS.md`.
> Léelo siempre antes de proponer o ejecutar cambios en este repositorio.

## Qué hace este proyecto

Servicio backend **headless** en **NestJS + TypeScript** que busca vacantes de trabajo diariamente en múltiples portales, filtra las que coinciden con el perfil técnico de **Pedro Ávila** (Senior .NET/C#/Azure backend developer, remoto LATAM/USA), y envía un correo HTML a su Gmail con resumen, links directos de postulación y datos de contacto.

- **Disparador**: Azure Function Timer Trigger (`azure-function-trigger/`) → `POST /jobs/run`.
- **Persistencia**: Azure Table Storage en producción; archivo JSON local en desarrollo.
- **Envío de correo**: Nodemailer + cuenta Gmail propia vía SMTP (100% gratuito).
- **Node.js**: `v24.15.0` vía `nvm` (scoop). Ver `.nvmrc`. Ejecutable: `C:\Users\user\scoop\persist\nvm\.nodejs\node.exe`.

## Regla de oro: SIMPLICIDAD (ver ADR/0001-simplicidad-sin-sobreingenieria.md)

**No agregar complejidad sin necesidad real.** Antes de proponer una nueva capa de abstracción, una librería extra, un patrón de diseño, una base de datos adicional o cualquier arquitectura distribuida, pregúntate:
> ¿Hay una forma más simple y directa de resolver esto que funcione igual de bien?

Si la hay, úsala. Este proyecto no es una plataforma enterprise; es una herramienta personal práctica.

## Estructura del proyecto

```
D:\BusquedaTrabajo\
├── src/
│   ├── config/            # Variables de entorno y perfil de candidato
│   ├── providers/         # Un adaptador por portal (Remotive, RemoteOK, etc.)
│   │   └── implementations/
│   ├── matching/          # Normalización, scoring y extracción de contactos
│   ├── storage/           # Azure Table Storage + fallback JSON local
│   ├── notifications/     # Template HTML del correo + EmailService
│   ├── jobs/              # Orquestador, cron interno, controller POST /jobs/run
│   ├── health/            # GET /health para App Service
│   ├── app.module.ts
│   └── main.ts
├── azure-function-trigger/ # Azure Function v4 Timer Trigger independiente
│   └── src/functions/dailyJobSearchTrigger.ts
├── test/                  # Pruebas unitarias Jest
├── ADR/                   # Architecture Decision Records
├── .env.example           # Plantilla de variables de entorno
├── PLAN.md                # Plan de implementación aprobado
├── AGENT.md               # Este archivo
└── README.md              # Guía de despliegue
```

## Convenciones de código

- **TypeScript estricto**: `noImplicitAny`, `strictNullChecks`. No usar `any` sin justificación.
- **NestJS DI puro**: Todo servicio es `@Injectable()`. No instanciar servicios con `new` fuera de los providers de módulo o tests.
- **Tolerancia a fallos en proveedores**: Todo `fetchJobs()` debe capturar errores y devolver `ProviderFetchResult` con `status: 'blocked' | 'error'` sin propagar la excepción.
- **Sin `console.log`**: Usar el `Logger` de NestJS (`new Logger(ClassName.name)`).
- **Variables de entorno**: Siempre leer desde `ConfigService`, nunca hardcodear valores.
- **Sin lógica en controllers**: Solo validar API key y delegar al orquestador.

## Agregar un nuevo portal de vacantes

1. Crear `src/providers/implementations/nombre-portal.provider.ts` implementando `JobProvider`.
2. Usar `httpGet()` y `buildProviderFailure()` del helper `provider-http.helper.ts`.
3. Registrar la clase en `app.module.ts` (array `ALL_PROVIDER_CLASSES` y factory de `JOB_PROVIDERS`).
4. Agregar prueba unitaria en `test/`.

## Comandos útiles

```bash
# Usar Node 24.15.0 con nvm (scoop)
# El binario está en C:\Users\user\scoop\persist\nvm\.nodejs\node.exe
# y se expone en PATH mediante el junction de scoop

# Instalar dependencias (primera vez)
npm install

# Desarrollo local con DRY_RUN=true
cp .env.example .env   # Ajustar valores
npm run start:dev

# Pruebas
npm test
npm run test:cov

# Build
npm run build

# Azure Function (en azure-function-trigger/)
cd azure-function-trigger
npm install
npm run build
func start   # Requiere Azure Functions Core Tools
```

## Variables de entorno críticas

| Variable | Descripción |
|---|---|
| `TRIGGER_API_KEY` | Clave que usa la Azure Function para autenticarse en `POST /jobs/run` |
| `AZURE_STORAGE_CONNECTION_STRING` | Conexión a Azure Table Storage (vacío = usa JSON local) |
| `SMTP_USER` / `SMTP_PASS` | Cuenta Gmail + App Password de Google |
| `MAIL_TO` | Correo destino del reporte diario |
| `DRY_RUN` | `true` guarda HTML en disco sin enviar correo |
| `ENABLE_INTERNAL_CRON` | `false` cuando se usa Azure Function como disparador |

## Tests

Corren con Jest. Archivos en `test/*.spec.ts`. No hay que levantar la app para ejecutarlos.
Los providers HTTP se testean con mocks de `axios`. Los repos de storage con mocks del cliente de Azure.

```bash
npm test               # Todos los tests
npm run test:cov       # Con cobertura
```
