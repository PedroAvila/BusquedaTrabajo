# ADR-0001: Simplicidad y Cero Sobreingeniería

- **Estado**: Aceptado
- **Fecha**: 2026-11-27

## Contexto

Este proyecto es un servicio backend *headless* en NestJS con una Azure Function de disparo diario para buscar vacantes y enviarlas por correo. Es una herramienta práctica y enfocada, no una plataforma empresarial distribuida.

## Decisión

Priorizar soluciones **simples, directas y que funcionen** por encima de abstracciones complejas o patrones innecesarios:

1. **Solo la abstracción indispensable**: Usar interfaces únicamente donde hay implementaciones reales múltiples (por ejemplo, `JobProvider` para los distintos portales y `SeenJobsRepository` para Azure Table Storage vs. archivo JSON local). No crear capas de CQRS, DDD, Event Buses, DTOs redundantes ni fábricas abstractas sin necesidad real.
2. **Código legible y lineal**: Preferir funciones y servicios cortos, claros y fáciles de depurar antes que jerarquías de herencia profundas o metaprogramación.
3. **Configuración pragmática**: Variables de entorno claras en `.env` con valores por defecto sensatos; evitar sistemas de configuración dinámicos o bases de datos pesadas cuando Azure Table Storage y JSON local resuelven el problema.
4. **Cero dependencias innecesarias**: Instalar únicamente los paquetes que aportan valor directo al flujo (NestJS core/schedule/config, Axios, Cheerio, Nodemailer, `@azure/data-tables`, Joi).
5. **Tolerancia a fallos simple**: Si un portal falla o bloquea la petición, registrar el aviso, continuar con los demás portales y reportarlo en el correo; no introducir colas ni reintentos distribuidos complejos.

## Consecuencias

- El proyecto es rápido de entender, mantener, probar y desplegar en Azure App Service y Azure Functions.
- Cualquier colaborador o agente de IA debe respetar este principio antes de proponer nuevas capas o librerías.
