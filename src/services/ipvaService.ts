import { fetchApi } from '../lib/api';
import { IpvaPaymentRule } from '../types';

export interface BrazilianStateIpvaBaseline {
  uf: string;
  name: string;
  aliquotaPct: number;
  cashDiscountPct: number;
  maxInstallmentsNoInterest: number;
  sefazOrg: string;
  cashWindowText: string;
}

export const BRAZILIAN_STATES_IPVA: BrazilianStateIpvaBaseline[] = [
  { uf: 'AC', name: 'Acre', aliquotaPct: 2, cashDiscountPct: 10, maxInstallmentsNoInterest: 3, sefazOrg: 'SEFAZ-AC', cashWindowText: 'em cota única' },
  { uf: 'AL', name: 'Alagoas', aliquotaPct: 3, cashDiscountPct: 5, maxInstallmentsNoInterest: 6, sefazOrg: 'SEFAZ-AL', cashWindowText: 'em cota única' },
  { uf: 'AP', name: 'Amapá', aliquotaPct: 3, cashDiscountPct: 20, maxInstallmentsNoInterest: 6, sefazOrg: 'SEFAZ-AP', cashWindowText: 'em cota única' },
  { uf: 'AM', name: 'Amazonas', aliquotaPct: 3, cashDiscountPct: 10, maxInstallmentsNoInterest: 3, sefazOrg: 'SEFAZ-AM', cashWindowText: 'em cota única' },
  { uf: 'BA', name: 'Bahia', aliquotaPct: 2.5, cashDiscountPct: 15, maxInstallmentsNoInterest: 5, sefazOrg: 'SEFAZ-BA', cashWindowText: 'em pagamento antecipado' },
  { uf: 'CE', name: 'Ceará', aliquotaPct: 3.5, cashDiscountPct: 5, maxInstallmentsNoInterest: 5, sefazOrg: 'SEFAZ-CE', cashWindowText: 'em cota única' },
  { uf: 'DF', name: 'Distrito Federal', aliquotaPct: 3.5, cashDiscountPct: 10, maxInstallmentsNoInterest: 6, sefazOrg: 'SEF-DF', cashWindowText: 'em cota única' },
  { uf: 'ES', name: 'Espírito Santo', aliquotaPct: 2, cashDiscountPct: 15, maxInstallmentsNoInterest: 6, sefazOrg: 'SEFAZ-ES', cashWindowText: 'em cota única' },
  { uf: 'GO', name: 'Goiás', aliquotaPct: 3.75, cashDiscountPct: 8, maxInstallmentsNoInterest: 10, sefazOrg: 'SEFAZ-GO', cashWindowText: 'em cota única' },
  { uf: 'MA', name: 'Maranhão', aliquotaPct: 2.5, cashDiscountPct: 10, maxInstallmentsNoInterest: 3, sefazOrg: 'SEFAZ-MA', cashWindowText: 'em cota única' },
  { uf: 'MT', name: 'Mato Grosso', aliquotaPct: 3, cashDiscountPct: 5, maxInstallmentsNoInterest: 8, sefazOrg: 'SEFAZ-MT', cashWindowText: 'em cota única' },
  { uf: 'MS', name: 'Mato Grosso do Sul', aliquotaPct: 3.25, cashDiscountPct: 15, maxInstallmentsNoInterest: 5, sefazOrg: 'SEFAZ-MS', cashWindowText: 'em cota única' },
  { uf: 'MG', name: 'Minas Gerais', aliquotaPct: 4, cashDiscountPct: 3, maxInstallmentsNoInterest: 3, sefazOrg: 'SEF-MG', cashWindowText: 'em cota única' },
  { uf: 'PA', name: 'Pará', aliquotaPct: 2.5, cashDiscountPct: 15, maxInstallmentsNoInterest: 3, sefazOrg: 'SEFA-PA', cashWindowText: 'em pagamento antecipado' },
  { uf: 'PB', name: 'Paraíba', aliquotaPct: 2.5, cashDiscountPct: 10, maxInstallmentsNoInterest: 3, sefazOrg: 'SEFAZ-PB', cashWindowText: 'em cota única' },
  { uf: 'PR', name: 'Paraná', aliquotaPct: 3.5, cashDiscountPct: 6, maxInstallmentsNoInterest: 5, sefazOrg: 'SEFA-PR', cashWindowText: 'em cota única' },
  { uf: 'PE', name: 'Pernambuco', aliquotaPct: 2.4, cashDiscountPct: 7, maxInstallmentsNoInterest: 10, sefazOrg: 'SEFAZ-PE', cashWindowText: 'em cota única' },
  { uf: 'PI', name: 'Piauí', aliquotaPct: 2.5, cashDiscountPct: 15, maxInstallmentsNoInterest: 3, sefazOrg: 'SEFAZ-PI', cashWindowText: 'em cota única' },
  { uf: 'RJ', name: 'Rio de Janeiro', aliquotaPct: 4, cashDiscountPct: 3, maxInstallmentsNoInterest: 3, sefazOrg: 'SEFAZ-RJ', cashWindowText: 'em cota única' },
  { uf: 'RN', name: 'Rio Grande do Norte', aliquotaPct: 3, cashDiscountPct: 5, maxInstallmentsNoInterest: 7, sefazOrg: 'SET-RN', cashWindowText: 'em cota única' },
  { uf: 'RS', name: 'Rio Grande do Sul', aliquotaPct: 3, cashDiscountPct: 6, maxInstallmentsNoInterest: 6, sefazOrg: 'SEFAZ-RS', cashWindowText: 'em pagamento antecipado' },
  { uf: 'RO', name: 'Rondônia', aliquotaPct: 3, cashDiscountPct: 10, maxInstallmentsNoInterest: 3, sefazOrg: 'SEFIN-RO', cashWindowText: 'em cota única' },
  { uf: 'RR', name: 'Roraima', aliquotaPct: 3, cashDiscountPct: 10, maxInstallmentsNoInterest: 6, sefazOrg: 'SEFAZ-RR', cashWindowText: 'em cota única' },
  { uf: 'SC', name: 'Santa Catarina', aliquotaPct: 2, cashDiscountPct: 0, maxInstallmentsNoInterest: 3, sefazOrg: 'SEF-SC', cashWindowText: 'sem desconto à vista' },
  { uf: 'SP', name: 'São Paulo', aliquotaPct: 4, cashDiscountPct: 3, maxInstallmentsNoInterest: 5, sefazOrg: 'SEFAZ-SP', cashWindowText: 'em janeiro' },
  { uf: 'SE', name: 'Sergipe', aliquotaPct: 2.5, cashDiscountPct: 10, maxInstallmentsNoInterest: 10, sefazOrg: 'SEFAZ-SE', cashWindowText: 'em cota única' },
  { uf: 'TO', name: 'Tocantins', aliquotaPct: 2, cashDiscountPct: 10, maxInstallmentsNoInterest: 10, sefazOrg: 'SEFAZ-TO', cashWindowText: 'em cota única' }
];

/**
 * O campo de IPVA surge em Dezembro (para o ano seguinte) e permanece durante Janeiro.
 * De Fevereiro a Novembro a informação desaparece automaticamente.
 */
export function isIpvaSeasonalWindow(now: Date = new Date()): { visible: boolean; targetYear: number } {
  const month = now.getMonth(); // 0 = Janeiro, 11 = Dezembro
  const visible = month === 11 || month === 0;
  const targetYear = month === 11 ? now.getFullYear() + 1 : now.getFullYear();
  return { visible, targetYear };
}

export function getStateBaselineIpvaRule(uf: string, targetYear: number): IpvaPaymentRule {
  const cleanUf = (uf || 'SP').toUpperCase();
  const state = BRAZILIAN_STATES_IPVA.find(s => s.uf === cleanUf) || BRAZILIAN_STATES_IPVA.find(s => s.uf === 'SP')!;

  const discountPhrase =
    state.cashDiscountPct > 0
      ? `oferece ${state.cashDiscountPct}% à vista ${state.cashWindowText} ou até ${state.maxInstallmentsNoInterest}x sem juros.`
      : `não possui desconto padrão à vista, permitindo parcelamento em até ${state.maxInstallmentsNoInterest}x sem juros.`;

  return {
    uf: state.uf,
    stateName: state.name,
    year: targetYear,
    aliquotaPct: state.aliquotaPct,
    cashDiscountPct: state.cashDiscountPct,
    maxInstallmentsNoInterest: state.maxInstallmentsNoInterest,
    summaryNote: `${state.sefazOrg} (alíquota padrão ${String(state.aliquotaPct).replace('.', ',')}%) ${discountPhrase} Consulte sempre o portal oficial da ${state.sefazOrg} para confirmar o valor venal e as datas de ${targetYear}.`,
    isLiveSearch: false
  };
}

export function calculateIpvaFromFipe(fipeValue: number, aliquotaPct: number): number {
  if (!fipeValue || fipeValue <= 0 || !aliquotaPct || aliquotaPct <= 0) return 0;
  return Math.round(fipeValue * (aliquotaPct / 100) * 100) / 100;
}

export async function searchStateIpvaPaymentForms(params: {
  uf: string;
  year: number;
  fipeValue?: number;
  vehicleModel?: string;
  vehicleType?: string;
}): Promise<IpvaPaymentRule> {
  const state =
    BRAZILIAN_STATES_IPVA.find(s => s.uf === (params.uf || 'SP').toUpperCase()) ||
    BRAZILIAN_STATES_IPVA.find(s => s.uf === 'SP')!;

  const res = await fetchApi('/api/ipva-rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uf: state.uf,
      stateName: state.name,
      year: params.year,
      fipeValue: params.fipeValue || 0,
      vehicleModel: params.vehicleModel || '',
      vehicleType: params.vehicleType || ''
    })
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Erro ao consultar formas de pagamento do IPVA ${params.year} (${state.uf}).`);
  }

  return await res.json();
}
