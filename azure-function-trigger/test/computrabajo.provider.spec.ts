import {
  detectComputrabajoRemoteType,
  isComputrabajoBlocked,
  parseComputrabajoOffers,
} from '../src/core/providers/implementations/computrabajo.provider';

const OFFERS_FIXTURE = `
<article class="box_offer sel" data-id="238DC57759CB6BB661373E686DCF3405">
  <h2 class="fs18 fwB prB">
    <a class="js-o-link fc_base" href="/ofertas-de-trabajo/oferta-de-trabajo-de-desarrollador-net-en-lima-238DC57759CB6BB661373E686DCF3405">
      Desarrollador .NET Senior
    </a>
  </h2>
  <p class="dFlex vm_fx fs16 fc_base mt5">
    <span class="fx_none mr10"><span class="fwB">4,5</span><span class="star"></span></span>
    <a class="fc_base t_ellipsis" href="https://pe.computrabajo.com/empresas/acme" offer-grid-article-company-url>
      Acme
    </a>
  </p>
  <p class="fs16 fc_base mt5">
    <span class="mr10">San Isidro, Lima</span>
  </p>
  <div class="fs13 mt15">
    <span class="dIB mr10"><span class="icon i_home"></span>Remoto</span>
  </div>
  <p class="fs13 fc_aux mt15">Ayer</p>
</article>
`;

describe('ComputrabajoProvider helpers', () => {
  it('parses title, company, location and remote modality', () => {
    const jobs = parseComputrabajoOffers(OFFERS_FIXTURE);

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      externalId: '238DC57759CB6BB661373E686DCF3405',
      source: 'Computrabajo (Direct)',
      title: 'Desarrollador .NET Senior',
      company: 'Acme',
      location: 'San Isidro, Lima',
      remoteType: 'remote',
      url: 'https://pe.computrabajo.com/ofertas-de-trabajo/oferta-de-trabajo-de-desarrollador-net-en-lima-238DC57759CB6BB661373E686DCF3405',
    });
  });

  it('detects hybrid, remote and unknown modalities', () => {
    expect(detectComputrabajoRemoteType('Presencial y remoto', 'Lima')).toBe(
      'hybrid',
    );
    expect(detectComputrabajoRemoteType('Remoto', 'Lima')).toBe('remote');
    expect(detectComputrabajoRemoteType('', 'Lima')).toBe('unknown');
  });

  it('detects the anti-bot challenge and returns no offers', () => {
    const blocked = '<html><title>Just a moment...</title></html>';

    expect(isComputrabajoBlocked(blocked)).toBe(true);
    expect(parseComputrabajoOffers(blocked)).toHaveLength(0);
  });
});
