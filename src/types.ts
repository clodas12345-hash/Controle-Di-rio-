export interface CarExpenseDetail {
  wash: number;
  toll: number;
  maintenance: number;
  parking: number;
  publicCharging?: number;
  other: number;
}

export interface FoodExpenseDetail {
  lunch: number;
  dinner: number;
  snacks: number;
  coffee: number;
}

export interface AppEarning {
  rides: number;
  earnings: number;
  bonus: number;
  ajuste?: number;
}

export interface DailyLog {
  id: string; // YYYY-MM-DD
  date: string; // YYYY-MM-DD
  isDayOff: boolean;
  isOff?: boolean;
  
  // Rodagem & Bateria
  sobrouBateria: number | null; // %
  valorKwh: number; // R$/kWh
  capacidadeBateria: number; // kWh
  kmRodado: number;
  custoEnergia: number; // R$ (Total do dia: Casa + Recarga na rua)
  recargaRua?: number; // R$ (Total gasto em recargas externas no dia)
  recargasRua?: { id: string; value: number }[];
  diariaCarro: number; // R$
  
  // Accordion details
  carExpenses: CarExpenseDetail;
  foodExpenses: FoodExpenseDetail;
  
  // App Earnings
  app99: AppEarning;
  appUber: AppEarning;
  appParticular: {
    rides: number;
    earnings: number;
  };
  
  recompensasExtra: number;
  outrasFontes: number;
  anjo?: number;
  
  exibirNoGeral: boolean;
}

export interface FixedExpense {
  id: string;
  name: string;
  value: number;
  installments?: string;
  startDate?: string; // Format YYYY-MM
}

export interface CarProfile {
  vehicleType: 'eletrico' | 'combustao';
  modelName: string;
  licensePlate: string;
  manufactureYear: string;
  color: string;
  ownershipType: 'alugado' | 'proprio' | 'financiado';
  tipoPropriedade?: string;
  currentKm: number;
  batteryCapacityKwh: number;
  estimatedAutonomyKm: number;
  kwhCostRate: number;
  rentalOrWeeklyRate: number;
  monthlyCarExpense: number;
  workScheduleType: 'mon_to_sat_sundays_off' | 'mon_to_fri_weekends_off' | 'all_days_work' | 'custom';
  customWorkDays?: { [monthKey: string]: number[] };
  insurerName?: string;
  insurancePolicyNumber?: string;
  insurancePolicyPdfUrl?: string;
  insurancePolicyPdfName?: string;
  nextMaintenanceKm?: string;
  maintenanceIntervalKm?: number;
  maintenanceAlertThresholdKm?: number;
  fipeValue?: number;
  financingBalance?: number;
  ipvaStateUf?: string;
  ipvaValue?: number;
  ipvaYear?: number;
  ipvaCustomRules?: IpvaPaymentRule;
  tireClass?: TireClassType;
  tireModel?: string;
  tireInstallKm?: number;
  tireLifespanKm?: number;
  tireChangeAlertKm?: number;
  tireLastRotationKm?: number;
  tireRotationIntervalKm?: number;
  tireRotationAlertKm?: number;
  tires?: TireSlotsMap;
  tireRotationHistory?: Array<{ date: string; km: number; pattern: string }>;
  lightReplacementHistory?: LightReplacementEntry[];
  notes?: string;
}

export interface LightReplacementEntry {
  id: string;
  date: string; // YYYY-MM-DD
  km: number;
  position: string;
  bulbSpec?: string;
  cost?: number;
}

export interface IpvaSourceLink {
  title: string;
  uri: string;
}

export interface IpvaPaymentRule {
  uf: string;
  stateName: string;
  year: number;
  aliquotaPct: number;
  cashDiscountPct: number;
  maxInstallmentsNoInterest: number;
  summaryNote: string;
  isLiveSearch?: boolean;
  sources?: IpvaSourceLink[];
  updatedAt?: string;
}

export type TireClassType = 'economico' | 'intermediario' | 'premium';
export type TirePositionKey = 'fl' | 'fr' | 'rl' | 'rr' | 'spare';

export interface TireSlot {
  brand?: string;
  tireClass: TireClassType;
  installKm: number;
  extraUsedKm?: number;
  lifespanKm: number;
}

export interface TireSlotsMap {
  fl: TireSlot;
  fr: TireSlot;
  rl: TireSlot;
  rr: TireSlot;
  spare: TireSlot;
}
