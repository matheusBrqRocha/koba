import type { DsStatusReport, DsStatusSeverity } from './types';

const REPORT_URL = '/ds-status.json';
const BANNER_ID = 'koba-ds-status';

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const resolveSeverity = (report: DsStatusReport): DsStatusSeverity => {
  if (!report.available || report.errors.length > 0) {
    return 'error';
  }
  if (report.warnings.length > 0 || !report.buildFresh) {
    return 'warning';
  }
  return 'ok';
};

const buildLabel = (report: DsStatusReport, severity: DsStatusSeverity): string => {
  const build = report.buildFresh ? 'build atualizado' : 'build defasado';
  const summary =
    severity === 'error'
      ? `${report.errors.length} divergência(s)`
      : severity === 'warning'
        ? `${report.warnings.length} atenção(ões)`
        : 'sincronizado';
  return `DS · ${report.branch} · ${build} · ${summary}`;
};

const renderMessages = (report: DsStatusReport): string => {
  const messages = [
    ...report.errors.map((message) => ({ tone: 'error', message })),
    ...report.warnings.map((message) => ({ tone: 'warning', message })),
    ...report.infos.map((message) => ({ tone: 'info', message }))
  ];

  if (messages.length === 0) {
    return '';
  }

  const items = messages
    .map(
      ({ tone, message }) =>
        `<li class="koba-ds-status__item koba-ds-status__item--${tone}">${escapeHtml(message)}</li>`
    )
    .join('');

  return `<ul class="koba-ds-status__list">${items}</ul>`;
};

const paintBanner = (report: DsStatusReport): void => {
  const severity = resolveSeverity(report);
  const hasDetails = report.errors.length + report.warnings.length + report.infos.length > 0;

  let banner = document.getElementById(BANNER_ID);
  if (!banner) {
    banner = document.createElement('aside');
    banner.id = BANNER_ID;
    banner.setAttribute('aria-live', 'polite');
    const skipLink = document.querySelector('.koba-skip-link');
    if (skipLink) {
      skipLink.insertAdjacentElement('afterend', banner);
    } else {
      document.body.prepend(banner);
    }
  }

  banner.className = `koba-ds-status koba-ds-status--${severity}`;
  banner.innerHTML = `
    <button type="button" class="koba-ds-status__summary" aria-expanded="false" ${
      hasDetails ? '' : 'disabled'
    }>
      <span class="koba-ds-status__dot" aria-hidden="true"></span>
      <span class="koba-ds-status__label">${escapeHtml(buildLabel(report, severity))}</span>
      ${hasDetails ? '<span class="koba-ds-status__chevron" aria-hidden="true">▾</span>' : ''}
    </button>
    ${renderMessages(report)}
  `;

  const summaryButton = banner.querySelector<HTMLButtonElement>('.koba-ds-status__summary');
  summaryButton?.addEventListener('click', () => {
    const expanded = banner.classList.toggle('koba-ds-status--open');
    summaryButton.setAttribute('aria-expanded', String(expanded));
  });
};

export const mountDsStatusBanner = async (): Promise<void> => {
  try {
    const response = await fetch(REPORT_URL, { cache: 'no-store' });
    if (!response.ok) {
      return;
    }
    const report = (await response.json()) as DsStatusReport;
    paintBanner(report);
  } catch {
    // guard pode nao ter rodado; banner e progressivo, ausencia e silenciosa
  }
};
