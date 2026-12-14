import { ScoredJob } from '../matching/profile-matcher.service';
import { JobContactInfo } from '../matching/contact-extractor.service';
import { ProviderFetchResult } from '../providers/job-provider.interface';

export interface EmailJobEntry {
  scored: ScoredJob;
  contact: JobContactInfo;
}

export class EmailTemplateBuilder {
  build(
    jobs: EmailJobEntry[],
    providerResults: ProviderFetchResult[],
    runDate: Date,
  ): string {
    const dateStr = runDate.toLocaleDateString('es-PE', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'America/Lima',
    });

    const cards = jobs.map((entry) => this.buildCard(entry)).join('\n');
    const statusTable = this.buildProviderStatusTable(providerResults);
    const noJobsMsg =
      jobs.length === 0
        ? `<p style="color:#888;text-align:center;padding:32px 0;">No se encontraron nuevas vacantes que coincidan con tu perfil hoy. ¡Mañana revisamos de nuevo!</p>`
        : '';

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Vacantes del día – ${dateStr}</title>
  <style>
    body { font-family: Arial, sans-serif; background:#f5f5f5; color:#222; margin:0; padding:0; }
    .container { max-width:680px; margin:24px auto; background:#fff; border-radius:8px; overflow:hidden; box-shadow:0 2px 8px rgba(0,0,0,.1); }
    .header { background:#0078d4; color:#fff; padding:24px 28px; }
    .header h1 { margin:0; font-size:1.3rem; }
    .header p { margin:4px 0 0; font-size:.9rem; opacity:.85; }
    .summary-bar { background:#e8f1fb; padding:12px 28px; font-size:.88rem; color:#0078d4; border-bottom:1px solid #d0e4f7; }
    .content { padding:20px 28px; }
    .card { border:1px solid #e0e0e0; border-radius:6px; margin-bottom:20px; overflow:hidden; }
    .card-header { background:#f9f9f9; padding:14px 16px; border-bottom:1px solid #e0e0e0; }
    .card-header h2 { margin:0 0 4px; font-size:1rem; color:#0078d4; }
    .card-header .meta { font-size:.8rem; color:#666; }
    .score-badge { display:inline-block; background:#0078d4; color:#fff; border-radius:12px; padding:2px 10px; font-size:.78rem; font-weight:bold; margin-left:8px; }
    .card-body { padding:14px 16px; }
    .snippet { font-size:.88rem; color:#444; line-height:1.5; margin-bottom:10px; }
    .skills { margin-bottom:12px; }
    .skill-tag { display:inline-block; background:#e8f1fb; color:#0078d4; border-radius:4px; padding:2px 8px; font-size:.76rem; margin:2px 3px 2px 0; }
    .salary { font-size:.84rem; color:#2e7d32; font-weight:bold; margin-bottom:10px; }
    .btn-row { margin:10px 0 6px; }
    .btn { display:inline-block; padding:8px 16px; border-radius:4px; font-size:.84rem; text-decoration:none; margin-right:8px; margin-bottom:6px; font-weight:bold; }
    .btn-primary { background:#0078d4; color:#fff !important; }
    .btn-secondary { background:#fff; color:#0078d4 !important; border:1px solid #0078d4; }
    .contact-box { background:#fffde7; border:1px solid #ffe082; border-radius:4px; padding:12px 14px; margin-top:12px; font-size:.85rem; }
    .contact-box h3 { margin:0 0 8px; font-size:.9rem; color:#f57f17; }
    .contact-box a { color:#0078d4; word-break:break-all; }
    .contact-box .summary { color:#555; font-style:italic; margin-top:8px; }
    .provider-table { width:100%; border-collapse:collapse; font-size:.82rem; margin-top:8px; }
    .provider-table th { text-align:left; color:#888; font-weight:normal; padding:4px 8px; border-bottom:1px solid #eee; }
    .provider-table td { padding:4px 8px; border-bottom:1px solid #f5f5f5; }
    .status-ok { color:#2e7d32; font-weight:bold; }
    .status-blocked { color:#e65100; font-weight:bold; }
    .status-error { color:#c62828; font-weight:bold; }
    .status-skipped { color:#9e9e9e; }
    .footer { background:#f5f5f5; padding:14px 28px; font-size:.78rem; color:#aaa; text-align:center; border-top:1px solid #eee; }
  </style>
</head>
<body>
<div class="container">
  <div class="header">
    <h1>🔍 Vacantes del día — Pedro Ávila</h1>
    <p>${dateStr} | Senior .NET / C# / Azure Backend Developer</p>
  </div>
  <div class="summary-bar">
    <strong>${jobs.length}</strong> nueva${jobs.length !== 1 ? 's vacantes coinciden' : ' vacante coincide'} con tu perfil hoy.
    ${jobs.length > 0 ? `Mayor afinidad: <strong>${jobs[0].scored.score}%</strong> — ${jobs[0].scored.normalized.raw.title} @ ${jobs[0].scored.normalized.raw.company}` : ''}
  </div>
  <div class="content">
    ${noJobsMsg}
    ${cards}
    <hr style="border:none;border-top:1px solid #eee;margin:24px 0 16px;"/>
    <p style="font-size:.82rem;color:#888;margin-bottom:8px;">Estado de portales consultados:</p>
    ${statusTable}
  </div>
  <div class="footer">
    Este correo fue generado automáticamente por tu Job Search Bot en Azure.<br/>
    GitHub: <a href="https://github.com/PedroAvila" style="color:#aaa;">PedroAvila</a>
  </div>
</div>
</body>
</html>`;
  }

  private buildCard(entry: EmailJobEntry): string {
    const { scored, contact } = entry;
    const job = scored.normalized.raw;

    const skillTags = scored.matchedSkills
      .map((s) => `<span class="skill-tag">${s}</span>`)
      .join('');

    const salaryHtml = job.salary
      ? `<div class="salary">💰 ${job.salary}</div>`
      : '';

    const applyBtnHtml =
      contact.applyUrl && contact.applyUrl !== contact.postingUrl
        ? `<a href="${contact.applyUrl}" class="btn btn-primary">📨 Postular directamente</a>`
        : '';

    // Contact block
    const emailRows = contact.emails
      .map((e) => `<div>📧 <a href="mailto:${e}">${e}</a></div>`)
      .join('');

    const phoneRows = contact.phonesOrWhatsapp
      .map(
        (p) =>
          `<div>📱 <a href="https://wa.me/${p.replace(/\D/g, '')}">${p}</a></div>`,
      )
      .join('');

    const linkedinRows = contact.linkedinUrls
      .map((l) => `<div>🔗 <a href="${l}">${l}</a></div>`)
      .join('');

    const companyWebHtml = contact.companyWebsite
      ? `<div>🌐 <a href="${contact.companyWebsite}">${contact.companyWebsite}</a></div>`
      : '';

    const recruiterFallback =
      contact.emails.length === 0 && contact.linkedinUrls.length === 0
        ? `<div style="margin-top:6px;">🔎 <a href="${contact.recruiterSearchUrl}">Buscar reclutador de ${job.company} en LinkedIn</a></div>`
        : '';

    return `
<div class="card">
  <div class="card-header">
    <h2>${job.title} <span class="score-badge">${scored.score}%</span></h2>
    <div class="meta">
      🏢 ${job.company} &nbsp;|&nbsp; 🌐 ${job.source} &nbsp;|&nbsp; 📍 ${job.location}
      &nbsp;|&nbsp; <span title="${this.escapeAttr(scored.geo.reason)}">${this.geoBadge(scored)}</span>
    </div>
  </div>
  <div class="card-body">
    <div class="snippet">${scored.normalized.summarySnippet.replace(/</g, '&lt;')}</div>
    <div class="skills">${skillTags}</div>
    ${salaryHtml}
    <div class="btn-row">
      <a href="${contact.postingUrl}" class="btn btn-secondary">🔗 Ver publicación</a>
      ${applyBtnHtml}
    </div>
    <div class="contact-box">
      <h3>📬 Cómo enviar tu CV</h3>
      ${emailRows}
      ${phoneRows}
      ${linkedinRows}
      ${companyWebHtml}
      ${recruiterFallback}
      <div class="summary">${contact.howToApplySummary}</div>
    </div>
  </div>
</div>`;
  }

  private geoBadge(scored: ScoredJob): string {
    switch (scored.geo.scope) {
      case 'peru-hybrid':
        return '🇵🇪 Híbrido Perú';
      case 'latam-remote':
        return '🏠 Remoto LATAM';
      case 'latam-expanded-remote':
        return '🌎 Remoto LATAM/USA';
      case 'international-remote':
        return '🌎 Remoto internacional';
      case 'unverified':
        return '⚠️ Verificar elegibilidad';
      default:
        return '🚫 No elegible';
    }
  }

  private escapeAttr(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private buildProviderStatusTable(results: ProviderFetchResult[]): string {
    const rows = results
      .map((r) => {
        const statusClass = `status-${r.status}`;
        const statusLabel =
          r.status === 'ok'
            ? '✅ OK'
            : r.status === 'blocked'
              ? '⛔ Bloqueado'
              : r.status === 'error'
                ? '❌ Error'
                : '⏭ Omitido';
        const msg = r.message
          ? `<span style="color:#aaa"> — ${r.message.slice(0, 80)}</span>`
          : '';
        return `<tr><td>${r.source}</td><td class="${statusClass}">${statusLabel}${msg}</td><td>${r.jobs.length}</td></tr>`;
      })
      .join('');

    return `<table class="provider-table">
  <tr><th>Portal</th><th>Estado</th><th>Encontradas</th></tr>
  ${rows}
</table>`;
  }
}
