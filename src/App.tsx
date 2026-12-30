import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { getApiUrl, fetchApi } from './lib/api';
import { ExcelImportModal } from './components/ExcelImportModal';
import { PermissionsModal } from './components/PermissionsModal';
import { TollCalculator } from './components/TollCalculator';
import { GkdMobilityLogo } from './components/GkdMobilityLogo';
import { DeepSweepModal, DeepSweepReport } from './components/DeepSweepModal';
import { MultimodalAiModal } from './components/MultimodalAiModal';
import { ConflictResolverModal, ConflictData } from './components/ConflictResolverModal';
import { TireManagementSection, TIRE_CLASS_INFO, TIRE_POSITION_META, resolveTireSlots, computeTireStats } from './components/TireManagementSection';
import { TireClassType, TirePositionKey, TireSlotsMap, IpvaPaymentRule } from './types';
import { BRAZILIAN_STATES_IPVA, isIpvaSeasonalWindow, getStateBaselineIpvaRule, calculateIpvaFromFipe, searchStateIpvaPaymentForms } from './services/ipvaService';
import { requestNotificationPermission, sendAppNotification, ensureNotificationChannels, getNotificationPermissionStatus } from './services/notificationService';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { App as CapApp } from '@capacitor/app';
import { fetchFipeValue, fetchFipePriceByCode, getFipeReferences, FipeAlternativeModel, FipeReferenceOption } from './services/fipeService';
import JSZip from 'jszip';
import { 
  Car, 
  Gauge,
  Calendar,
  Calendar as CalendarIcon, 
  Coins, 
  Plus, 
  Trash2, 
  Pencil,
  Sparkles, 
  ChevronLeft, 
  ChevronRight,
  Info,
  DollarSign,
  TrendingUp,
  AlertCircle,
  Clock,
  MapPin,
  Check,
  X,
  ChevronDown,
  ChevronUp,
  Award,
  Zap,
  Coffee,
  PieChart,
  LayoutGrid,
  Receipt,
  Camera,
  Upload,
  Loader2,
  CheckCircle2,
  ShieldCheck,
  Cpu,
  Mic,
  MicOff,
  Search,
  Volume2,
  VolumeX,
  Send,
  Bot,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  PlusCircle,
  FileText,
  AlertTriangle,
  ArrowRight,
  MessageSquare,
  Settings,
  FileSpreadsheet,
  Download,
  Folder,
  FolderDown,
  Share2,
  Utensils,
  Target,
  Clipboard,
  Copy,
  RefreshCw,
  Eye,
  Filter,
  Bell,
  ExternalLink
} from 'lucide-react';
import { DEFAULT_CAR_PROFILE, DEFAULT_FIXED_EXPENSES_BY_MONTH, DEFAULT_DAILY_LOGS } from './defaultBackupData';
import { motion } from 'motion/react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
  Legend
} from 'recharts';

// Types and Interfaces
interface CarExpenseDetail {
  wash: number;
  toll: number;
  maintenance: number;
  parking: number;
  publicCharging?: number;
  other: number;
}

interface FoodExpenseDetail {
  lunch: number;
  dinner: number;
  snacks: number;
  coffee: number;
}

interface AppEarning {
  rides: number;
  earnings: number;
  bonus: number;
  ajuste?: number;
}

interface DailyLog {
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
  anjo?: number; // Recebidos Anjo (não soma no dia, conta no consolidado do mês)
  
  exibirNoGeral: boolean;
}

interface FixedExpense {
  id: string;
  name: string;
  value: number;
  installments?: string;
  startDate?: string; // Format YYYY-MM
}

interface CarProfile {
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
  monthlyCarExpense: number; // Despesa total com o carro no mês (padrão: R$ 7.000,00)
  workScheduleType: 'mon_to_sat_sundays_off' | 'custom_calendar' | string; 
  customWorkDays?: { [monthKey: string]: number[] }; // monthKey like '2024-08', value is array of day numbers
  insurerName: string;
  insurancePolicyNumber: string;
  insurancePolicyPdfUrl?: string;
  insurancePolicyPdfName?: string;
  nextMaintenanceKm: string;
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
  lightReplacementHistory?: Array<{
    id: string;
    date: string;
    km: number;
    position: string;
    bulbSpec?: string;
    cost?: number;
  }>;
  notes: string;
}

const INITIAL_CAR_PROFILE: CarProfile = {
  vehicleType: 'eletrico',
  modelName: 'BYD Dolphin EV',
  licensePlate: 'ABC-1D23',
  manufactureYear: '2024',
  color: 'Cinza',
  ownershipType: 'alugado',
  currentKm: 0,
  batteryCapacityKwh: 53.6,
  estimatedAutonomyKm: 300,
  kwhCostRate: 1.05,
  rentalOrWeeklyRate: 0,
  monthlyCarExpense: 7093.05,
  workScheduleType: 'mon_to_sat_sundays_off',
  customWorkDays: {},
  insurerName: '',
  insurancePolicyNumber: '',
  nextMaintenanceKm: '10.000 KM',
  fipeValue: 0,
  financingBalance: 0,
  ipvaStateUf: 'SP',
  ipvaValue: 0,
  ipvaYear: 0,
  tireClass: 'intermediario',
  tireModel: '',
  tireInstallKm: 0,
  tireLifespanKm: 45000,
  tireChangeAlertKm: 3000,
  tireLastRotationKm: 0,
  tireRotationIntervalKm: 10000,
  tireRotationAlertKm: 1000,
  notes: ''
};

export const TRULY_BLANK_CAR_PROFILE: CarProfile = {
  vehicleType: 'eletrico',
  modelName: '',
  licensePlate: '',
  manufactureYear: '',
  color: '',
  ownershipType: 'alugado',
  currentKm: 0,
  batteryCapacityKwh: 0,
  estimatedAutonomyKm: 0,
  kwhCostRate: 0,
  rentalOrWeeklyRate: 0,
  monthlyCarExpense: 0,
  workScheduleType: 'mon_to_sat_sundays_off',
  customWorkDays: {},
  insurerName: '',
  insurancePolicyNumber: '',
  nextMaintenanceKm: '',
  fipeValue: 0,
  financingBalance: 0,
  ipvaStateUf: 'SP',
  ipvaValue: 0,
  ipvaYear: 0,
  tireClass: 'intermediario',
  tireModel: '',
  tireInstallKm: 0,
  tireLifespanKm: 45000,
  tireChangeAlertKm: 3000,
  tireLastRotationKm: 0,
  tireRotationIntervalKm: 10000,
  tireRotationAlertKm: 1000,
  notes: ''
};

export const BLANK_CAR_PROFILE: CarProfile = {
  vehicleType: 'eletrico',
  modelName: 'GKD Controle Diário',
  licensePlate: '',
  manufactureYear: '2024',
  color: '',
  ownershipType: 'alugado',
  currentKm: 0,
  batteryCapacityKwh: 53.6,
  estimatedAutonomyKm: 300,
  kwhCostRate: 1.05,
  rentalOrWeeklyRate: 0,
  monthlyCarExpense: 7021.05,
  workScheduleType: 'mon_to_sat_sundays_off',
  customWorkDays: {},
  insurerName: '',
  insurancePolicyNumber: '',
  nextMaintenanceKm: '',
  fipeValue: 0,
  financingBalance: 0,
  ipvaStateUf: 'SP',
  ipvaValue: 0,
  ipvaYear: 0,
  tireClass: 'intermediario',
  tireModel: '',
  tireInstallKm: 0,
  tireLifespanKm: 45000,
  tireChangeAlertKm: 3000,
  tireLastRotationKm: 0,
  tireRotationIntervalKm: 10000,
  tireRotationAlertKm: 1000,
  notes: ''
};

// Helper to calculate working days and daily car rate
export const getMonthWorkDaysAndRate = (year: number, month: number, monthlyTotalCost: number = 0, customWorkDays?: number[], monthLogs?: DailyLog[]) => {
  const daysInMonth = new Date(year, month, 0).getDate();
  let workDaysCount = 0;

  if (customWorkDays && customWorkDays.length > 0) {
    workDaysCount = customWorkDays.length;
  } else if (monthLogs && monthLogs.length > 0) {
    for (let day = 1; day <= daysInMonth; day++) {
      const pad = (n: number) => String(n).padStart(2, '0');
      const dateStr = `${year}-${pad(month)}-${pad(day)}`;
      const log = monthLogs.find(l => l.date === dateStr);
      const isOff = log ? Boolean(log.isDayOff) : (new Date(year, month - 1, day).getDay() === 0);
      if (!isOff) {
        workDaysCount++;
      }
    }
  } else {
    // Default: Monday to Saturday (or all days minus Sundays)
    for (let day = 1; day <= daysInMonth; day++) {
      const dayOfWeek = new Date(year, month - 1, day).getDay(); // 0 = Domingo
      if (dayOfWeek !== 0) {
        workDaysCount++;
      }
    }
  }

  const cost = typeof monthlyTotalCost === 'number' && !isNaN(monthlyTotalCost) && monthlyTotalCost > 0 ? monthlyTotalCost : 0;
  const dailyRateExact = workDaysCount > 0 ? cost / workDaysCount : 0;
  const dailyRate = Math.round(dailyRateExact * 100) / 100;

  return {
    daysInMonth,
    workDaysCount,
    offDaysCount: daysInMonth - workDaysCount,
    monthlyTotalCost: cost,
    dailyRate,
    dailyRateExact
  };
};

export const recalculateAllMonthsRates = (
  allLogs: DailyLog[], 
  fixedMap: Record<string, FixedExpense[]>, 
  carProf: CarProfile
): DailyLog[] => {
  if (!allLogs || allLogs.length === 0) return allLogs;

  return allLogs.map(log => {
    const [y, m, d] = log.date.split('-').map(Number);
    if (!y || !m || !d) return log;

    const mKeyPadded = `${y}-${String(m).padStart(2, '0')}`;
    const mKeyUnpadded = `${y}-${m}`;
    const monthExpenses = fixedMap[mKeyPadded] || fixedMap[mKeyUnpadded] || [];
    const monthFixedSum = monthExpenses.reduce((sum, item) => sum + item.value, 0);
    const costToUse = monthFixedSum > 0 ? monthFixedSum : (carProf.monthlyCarExpense || 0);

    const customDays = carProf.customWorkDays?.[mKeyPadded] || carProf.customWorkDays?.[mKeyUnpadded];
    const hasCustomDays = Boolean(customDays && customDays.length > 0);
    const effectiveIsDayOff = hasCustomDays ? !customDays!.includes(d) : Boolean(log.isDayOff);

    const rateInfo = getMonthWorkDaysAndRate(y, m, costToUse, customDays, allLogs);
    const expectedDiaria = effectiveIsDayOff ? 0 : rateInfo.dailyRate;

    return {
      ...log,
      isDayOff: effectiveIsDayOff,
      diariaCarro: expectedDiaria
    };
  });
};

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const WEEK_DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

// Helpers for monetary numbers, formatting and automatic comma inputs (máscara de moeda automática)
export const parseNum = (val: any): number => {
  if (typeof val === 'number') return isNaN(val) ? 0 : Math.round(val * 100) / 100;
  if (!val) return 0;
  let s = String(val).trim();
  if (!s) return 0;

  // Se a string tem múltiplos pontos (ex: "1.280.00"), remove todos os pontos antes do último
  const dotCount = (s.match(/\./g) || []).length;
  if (dotCount > 1) {
    const lastDotIndex = s.lastIndexOf('.');
    s = s.substring(0, lastDotIndex).replace(/\./g, '') + s.substring(lastDotIndex);
  }

  if (s.includes(',') && s.includes('.')) {
    if (s.indexOf('.') < s.indexOf(',')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes('.')) {
    const parts = s.split('.');
    if (parts.length === 2 && parts[1].length === 3) {
      s = s.replace(/\./g, '');
    }
  }

  const parsed = parseFloat(s);
  return isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100;
};

export const parseI = (val: any): number => {
  if (typeof val === 'number') return Math.round(val);
  if (!val) return 0;
  const cleaned = String(val).replace(/\D/g, '');
  const parsed = parseInt(cleaned, 10);
  return isNaN(parsed) ? 0 : parsed;
};

export const getUberTotal = (app?: { earnings?: number; bonus?: number; ajuste?: number }) => {
  if (!app) return 0;
  return (app.earnings || 0) + (app.bonus || 0) + (app.ajuste || 0);
};

export const get99Total = (app?: { earnings?: number; bonus?: number; ajuste?: number }) => {
  if (!app) return 0;
  return (app.earnings || 0) + (app.bonus || 0) + (app.ajuste || 0);
};

export const formatMoneyValue = (val: any): string => {
  if (val === undefined || val === null || val === '' || val === 0 || val === '0') return '';
  let num: number;
  if (typeof val === 'number') {
    num = val;
  } else {
    const s = String(val).trim();
    if (!s) return '';
    num = parseNum(s);
  }
  if (num <= 0) return '';
  return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const handleCurrencyChange = (rawInput: string, setter: (val: string) => void) => {
  if (rawInput === undefined || rawInput === null) {
    setter('');
    return;
  }
  const digits = String(rawInput).replace(/\D/g, '');
  if (!digits || parseInt(digits, 10) === 0) {
    setter('');
    return;
  }
  const num = parseInt(digits, 10) / 100;
  setter(num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
};

// Preloaded fixed expenses generator by month
const getPreloadedFixedExpenses = (month: number, year: number = 2024): FixedExpense[] => {
  const pad = (n: number) => String(n).padStart(2, '0');
  
  const expenses: FixedExpense[] = [
    { id: '2', name: 'Seguro', value: 698.00 },
    { id: '3', name: 'MEI', value: 87.05 },
    { id: '4', name: 'IPVA', value: 750.00 },
    { id: '6', name: 'Estacionamento', value: 260.00 },
    { id: '7', name: 'Preventiva', value: 700.00 },
    { id: '8', name: 'Film', value: 50.00, installments: `${pad(month)}/12` },
    { id: '9', name: 'Pneu', value: 126.00, installments: `${pad(Math.min(month, 10))}/10` },
    { id: '10', name: 'Suspensão', value: 259.00, installments: '06/06' },
    { id: '11', name: 'Mão de obra Susp', value: 163.00, installments: '06/06' },
  ];

  // Financiamento: Parcela 01/60 começou estritamente em Outubro de 2024 (2024-10).
  // Em Setembro de 2024 ou meses anteriores, ela NÃO existia!
  const monthsFromOct2024 = (year - 2024) * 12 + (month - 10);
  if (monthsFromOct2024 >= 0 && monthsFromOct2024 < 60) {
    const instNum = monthsFromOct2024 + 1;
    expenses.unshift({
      id: '1',
      name: 'Financiamento',
      value: 4000.00,
      installments: `${pad(instNum)}/60`,
      startDate: '2024-10'
    });
  }

  return expenses;
};

// Função utilitária para normalizar o nome de despesas fixas para comparação e evitar duplicidades
export const normalizeExpenseName = (name: string) => {
  return (name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
};

// Clean empty daily logs generator for all 12 months
export const generateCleanEmptyYearLogs = (year: number = 2026): DailyLog[] => {
  const cleanLogs: DailyLog[] = [];
  const pad = (n: number) => String(n).padStart(2, '0');

  for (let m = 1; m <= 12; m++) {
    const daysInMonth = new Date(year, m, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${pad(m)}-${pad(d)}`;
      const dayOfWeek = new Date(year, m - 1, d).getDay(); // 0 = Sunday
      const isOff = dayOfWeek === 0;

      cleanLogs.push({
        id: dateStr,
        date: dateStr,
        isDayOff: isOff,
        sobrouBateria: 0,
        valorKwh: 1.05,
        capacidadeBateria: 53.6,
        kmRodado: 0,
        custoEnergia: 0,
        diariaCarro: 0,
        carExpenses: {
          wash: 0,
          toll: 0,
          maintenance: 0,
          parking: 0,
          publicCharging: 0,
          other: 0
        },
        foodExpenses: {
          lunch: 0,
          dinner: 0,
          snacks: 0,
          coffee: 0
        },
        app99: {
          rides: 0,
          earnings: 0,
          bonus: 0
        },
        appUber: {
          rides: 0,
          earnings: 0,
          bonus: 0
        },
        appParticular: {
          rides: 0,
          earnings: 0
        },
        recompensasExtra: 0,
        outrasFontes: 0,
        anjo: 0,
        exibirNoGeral: true
      });
    }
  }

  return cleanLogs.sort((a, b) => a.date.localeCompare(b.date));
};

// Generates complete launched data payload for system notifications
export const generateLogNotificationDetails = (log: DailyLog): { title: string; shortBody: string; fullSummary: string; lines: string[] } => {
  const [y, m, d] = log.date.split('-');
  const dateFormatted = `${d}/${m}/${y}`;
  const fmt = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const uTotal = (log.appUber?.earnings || 0) + (log.appUber?.bonus || 0) + (log.appUber?.ajuste || 0);
  const uRides = log.appUber?.rides || 0;

  const nTotal = (log.app99?.earnings || 0) + (log.app99?.bonus || 0) + (log.app99?.ajuste || 0);
  const nRides = log.app99?.rides || 0;

  const pTotal = log.appParticular?.earnings || 0;
  const pRides = log.appParticular?.rides || 0;

  const recomp = log.recompensasExtra || 0;
  const anjo = log.outrasFontes || log.anjo || 0;

  const totalGross = uTotal + nTotal + pTotal + recomp;
  const totalRides = uRides + nRides + pRides;

  const totalFood = (log.foodExpenses?.snacks || 0) + (log.foodExpenses?.lunch || 0) + (log.foodExpenses?.coffee || 0) + (log.foodExpenses?.dinner || 0);
  const totalCar = (log.carExpenses?.parking || 0) + (log.carExpenses?.toll || 0) + (log.carExpenses?.wash || 0) + (log.carExpenses?.maintenance || 0) + (log.carExpenses?.publicCharging || 0) + (log.carExpenses?.other || 0);
  const totalCosts = (log.custoEnergia || 0) + (log.diariaCarro || 0) + totalFood + totalCar;
  const netDaily = totalGross - totalCosts;

  if (log.isDayOff && (log.kmRodado || 0) === 0 && totalGross === 0) {
    const title = `✓ ${dateFormatted} • Folga`;
    const shortBody = `Registrado como Folga / Sem rodagem no dia ${dateFormatted}.`;
    return {
      title,
      shortBody,
      fullSummary: shortBody,
      lines: [shortBody]
    };
  }

  // Active day: Title contains main metrics directly in headline
  const title = `✓ ${dateFormatted} • Bruto: ${fmt(totalGross)} | Líq: ${fmt(netDaily)}`;

  // Short body for single-line collapsed preview (Android One UI lockscreen/banner)
  const appParts: string[] = [];
  if (uTotal > 0 || uRides > 0) appParts.push(`Uber: ${fmt(uTotal)} (${uRides})`);
  if (nTotal > 0 || nRides > 0) appParts.push(`99: ${fmt(nTotal)} (${nRides})`);
  if (pTotal > 0 || pRides > 0) appParts.push(`Part: ${fmt(pTotal)} (${pRides})`);
  const appsSummary = appParts.length > 0 ? appParts.join(' • ') : 'Sem corridas';

  const shortBody = `🚘 ${log.kmRodado || 0} KM | 💰 ${appsSummary} | 📊 Líq: ${fmt(netDaily)}`;

  // Expanded detailed lines for BigText/InboxStyle view
  const lines: string[] = [];
  lines.push(`✓ Lançamento de ${dateFormatted} salvo com sucesso!`);

  let rodagemStr = `🚘 Rodagem: ${log.kmRodado || 0} KM`;
  if (log.sobrouBateria !== null && log.sobrouBateria !== undefined && log.sobrouBateria > 0) {
    rodagemStr += ` • Bateria: ${log.sobrouBateria}%`;
  }
  lines.push(rodagemStr);

  lines.push(`💰 Ganhos Totais: ${fmt(totalGross)} (${totalRides} corridas)`);
  if (uTotal > 0 || uRides > 0) lines.push(`  • Uber: ${fmt(uTotal)} (${uRides} corr.)`);
  if (nTotal > 0 || nRides > 0) lines.push(`  • 99: ${fmt(nTotal)} (${nRides} corr.)`);
  if (pTotal > 0 || pRides > 0) lines.push(`  • Particular: ${fmt(pTotal)} (${pRides} corr.)`);
  if (recomp > 0) lines.push(`  • Recompensas: ${fmt(recomp)}`);
  if (anjo > 0) lines.push(`  • Outras Fontes: ${fmt(anjo)}`);

  if (log.custoEnergia > 0) {
    const recRua = log.recargaRua || 0;
    const casaVal = Math.max(0, log.custoEnergia - recRua);
    lines.push(
      recRua > 0
        ? `⚡ Energia/Combustível: ${fmt(log.custoEnergia)} (Casa: ${fmt(casaVal)} + Rua: ${fmt(recRua)})`
        : `⚡ Energia/Combustível: ${fmt(log.custoEnergia)}`
    );
  }

  const foodItems: string[] = [];
  if (log.foodExpenses?.snacks > 0) foodItems.push(`Café: ${fmt(log.foodExpenses.snacks)}`);
  if (log.foodExpenses?.lunch > 0) foodItems.push(`Almoço: ${fmt(log.foodExpenses.lunch)}`);
  if (log.foodExpenses?.coffee > 0) foodItems.push(`Café Tarde: ${fmt(log.foodExpenses.coffee)}`);
  if (log.foodExpenses?.dinner > 0) foodItems.push(`Jantar: ${fmt(log.foodExpenses.dinner)}`);
  if (totalFood > 0) {
    lines.push(`🍽️ Alimentação: ${fmt(totalFood)}${foodItems.length > 0 ? ` (${foodItems.join(', ')})` : ''}`);
  }

  const carItems: string[] = [];
  if (log.carExpenses?.parking > 0) carItems.push(`Aspiração: ${fmt(log.carExpenses.parking)}`);
  if (log.carExpenses?.toll > 0) carItems.push(`Pedágios: ${fmt(log.carExpenses.toll)}`);
  if (log.carExpenses?.wash > 0) carItems.push(`Lava-jato: ${fmt(log.carExpenses.wash)}`);
  if (log.carExpenses?.maintenance > 0) carItems.push(`Manutenção: ${fmt(log.carExpenses.maintenance)}`);
  if ((log.carExpenses?.publicCharging || 0) > 0) carItems.push(`Recarga Ext.: ${fmt(log.carExpenses.publicCharging || 0)}`);
  if (log.carExpenses?.other > 0) carItems.push(`Outros: ${fmt(log.carExpenses.other)}`);
  if (totalCar > 0) {
    lines.push(`🛠️ Despesas Carro: ${fmt(totalCar)}${carItems.length > 0 ? ` (${carItems.join(', ')})` : ''}`);
  }

  lines.push(`📊 Lucro Líquido: ${fmt(netDaily)}`);

  return {
    title,
    shortBody,
    fullSummary: lines.join('\n'),
    lines
  };
};

export const generateLogSummaryNotificationText = (log: DailyLog): string => {
  return generateLogNotificationDetails(log).fullSummary;
};

// Helpers for installments and persistence
const parseInstallmentInfo = (installments?: string) => {
  if (!installments) return null;
  // Handle "01/10", "1/10", "01 de 10", "1 de 10", "01 / 10", etc.
  const match = installments.match(/(\d+)\s*(\/|de|-)\s*(\d+)/i);
  if (match) {
    return {
      current: parseInt(match[1], 10),
      total: parseInt(match[3], 10),
      separator: match[2],
      padCurrent: match[1].startsWith('0') && match[1].length > 1,
      padTotal: match[3].startsWith('0') && match[3].length > 1
    };
  }
  return null;
};

const isLastInstallment = (installments?: string): boolean => {
  const info = parseInstallmentInfo(installments);
  return info ? info.current >= info.total : false;
};

const incrementInstallment = (installments?: string, distance: number = 1): string | undefined => {
  const info = parseInstallmentInfo(installments);
  if (info) {
    const nextVal = info.current + distance;
    
    // Termination logic:
    // Se passar do total de parcelas, a despesa encerrou -> undefined
    if (nextVal > info.total) return undefined;
    // Se for menor que 1 (ex: mês anterior à 1ª parcela), ela NÃO existia ainda -> undefined
    if (nextVal < 1) return undefined;
    
    const currStr = info.padCurrent ? String(nextVal).padStart(2, '0') : String(nextVal);
    const totalStr = info.padTotal ? String(info.total).padStart(2, '0') : String(info.total);
    
    return `${currStr} ${info.separator} ${totalStr}`.replace(/\s+/g, ' ').replace(/\s*\/\s*/, '/').trim();
  }
  return installments;
};

// Saneamento e alinhamento automático de parcelas e despesas fixas
export const sanitizeFixedExpensesMap = (expensesMap: Record<string, FixedExpense[]>): Record<string, FixedExpense[]> => {
  if (!expensesMap || typeof expensesMap !== 'object') return {};
  const cleaned: Record<string, FixedExpense[]> = {};

  Object.entries(expensesMap).forEach(([mKey, list]) => {
    if (!Array.isArray(list)) return;
    const [yStr, mStr] = mKey.split('-');
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);

    const filtered = list.filter(exp => {
      const norm = normalizeExpenseName(exp.name);

      // Regra 1: O Financiamento iniciou estritamente em Outubro de 2024 (2024-10) com a parcela 01/60.
      // Em Setembro de 2024 (2024-09) ou qualquer mês anterior, ele NÃO existia!
      if (norm.includes('financiamento')) {
        if (year < 2024 || (year === 2024 && month < 10)) {
          return false;
        }
      }

      // Regra 2: Se possuir startDate explícito, não pode existir antes dele
      if (exp.startDate) {
        const [sYear, sMonth] = exp.startDate.split('-').map(Number);
        if (year < sYear || (year === sYear && month < sMonth)) {
          return false;
        }
      }

      // Regra 3: Validação de parcelas (não pode ser parcela 0 ou negativa, nem superior ao total)
      if (exp.installments) {
        const info = parseInstallmentInfo(exp.installments);
        if (info) {
          if (info.current < 1 || info.current > info.total) {
            return false;
          }
        }
      }

      return true;
    }).map(exp => {
      const norm = normalizeExpenseName(exp.name);
      // Alinhamento exato de parcelas do Financiamento: Outubro/2024 = 01/60, Novembro/2024 = 02/60, etc.
      if (norm.includes('financiamento') && (year > 2024 || (year === 2024 && month >= 10))) {
        const monthsFromOct2024 = (year - 2024) * 12 + (month - 10);
        if (monthsFromOct2024 >= 0 && monthsFromOct2024 < 60) {
          const installmentNum = monthsFromOct2024 + 1;
          const padNum = String(installmentNum).padStart(2, '0');
          return {
            ...exp,
            startDate: '2024-10',
            installments: `${padNum}/60`
          };
        }
      }
      return exp;
    });

    cleaned[mKey] = filtered;
  });

  return cleaned;
};

const getPreloadedLogs = (year: number, month: number): DailyLog[] => {
  return generateCleanEmptyYearLogs(year).filter(l => {
    const m = parseInt(l.date.split('-')[1], 10);
    return m === month;
  });
};

const sanitizeDailyLog = (l: DailyLog): DailyLog => {
  const sanitizeNum = (v: any) => {
    if (typeof v === 'number') return isNaN(v) ? 0 : Math.round(v * 100) / 100;
    return parseNum(v);
  };

  const sanitizeNumOrNull = (v: any) => {
    if (v === undefined || v === null || v === '' || v === -1) return null;
    if (typeof v === 'number') return isNaN(v) ? null : Math.round(v * 100) / 100;
    const p = parseNum(v);
    return p > 0 ? p : null;
  };
  
  const dateStr = l.date || '';
  const dateMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const safeDate = dateMatch ? dateStr : new Date().toISOString().slice(0, 10);

  return {
    ...l,
    id: safeDate,
    date: safeDate,
    sobrouBateria: sanitizeNumOrNull(l.sobrouBateria),
    valorKwh: sanitizeNum(l.valorKwh),
    capacidadeBateria: sanitizeNum(l.capacidadeBateria),
    kmRodado: sanitizeNum(l.kmRodado),
    custoEnergia: sanitizeNum(l.custoEnergia),
    recargaRua: sanitizeNum(l.recargaRua),
    recargasRua: Array.isArray(l.recargasRua)
      ? l.recargasRua
          .map((item, idx) => ({ id: item?.id || `rec-${idx}`, value: sanitizeNum(item?.value) }))
          .filter(item => item.value > 0)
      : undefined,
    diariaCarro: sanitizeNum(l.diariaCarro),
    carExpenses: {
      wash: sanitizeNum(l.carExpenses?.wash),
      toll: sanitizeNum(l.carExpenses?.toll),
      maintenance: sanitizeNum(l.carExpenses?.maintenance),
      parking: sanitizeNum(l.carExpenses?.parking),
      publicCharging: sanitizeNum(l.carExpenses?.publicCharging),
      other: sanitizeNum(l.carExpenses?.other)
    },
    foodExpenses: {
      lunch: sanitizeNum(l.foodExpenses?.lunch),
      dinner: sanitizeNum(l.foodExpenses?.dinner),
      snacks: sanitizeNum(l.foodExpenses?.snacks),
      coffee: sanitizeNum(l.foodExpenses?.coffee)
    },
    appUber: {
      rides: [1.04, 1.05, 5.8].includes(sanitizeNum(l.appUber?.earnings)) ? 0 : sanitizeNum(l.appUber?.rides),
      earnings: [1.04, 1.05, 5.8].includes(sanitizeNum(l.appUber?.earnings)) ? 0 : sanitizeNum(l.appUber?.earnings),
      bonus: sanitizeNum(l.appUber?.bonus),
      ajuste: sanitizeNum(l.appUber?.ajuste)
    },
    app99: {
      rides: [1.04, 1.05, 5.8].includes(sanitizeNum(l.app99?.earnings)) ? 0 : sanitizeNum(l.app99?.rides),
      earnings: [1.04, 1.05, 5.8].includes(sanitizeNum(l.app99?.earnings)) ? 0 : sanitizeNum(l.app99?.earnings),
      bonus: sanitizeNum(l.app99?.bonus),
      ajuste: sanitizeNum(l.app99?.ajuste)
    },
    appParticular: {
      rides: [1.04, 1.05, 5.8].includes(sanitizeNum(l.appParticular?.earnings)) ? 0 : (sanitizeNum(l.appParticular?.earnings) > 0 ? sanitizeNum(l.appParticular?.rides) : 0),
      earnings: [1.04, 1.05, 5.8].includes(sanitizeNum(l.appParticular?.earnings)) ? 0 : sanitizeNum(l.appParticular?.earnings)
    },
    recompensasExtra: [1.04, 1.05, 5.8].includes(sanitizeNum(l.recompensasExtra)) ? 0 : sanitizeNum(l.recompensasExtra),
    outrasFontes: [1.04, 1.05, 5.8].includes(sanitizeNum(l.outrasFontes !== undefined ? l.outrasFontes : l.anjo)) ? 0 : sanitizeNum(l.outrasFontes !== undefined ? l.outrasFontes : l.anjo),
    anjo: [1.04, 1.05, 5.8].includes(sanitizeNum(l.anjo !== undefined ? l.anjo : l.outrasFontes)) ? 0 : sanitizeNum(l.anjo !== undefined ? l.anjo : l.outrasFontes)
  };
};

const performCalendarSweep = (currentLogs: DailyLog[], targetYear: number): DailyLog[] => {
  const currMonth = new Date().getMonth() + 1;
  const prevMonth = currMonth === 1 ? 12 : currMonth - 1;

  // Pre-process existing logs into a map for fast lookup
  const logsMap = new Map<string, DailyLog>();
  currentLogs.forEach(l => {
    const s = sanitizeDailyLog(l);
    if (!s.date) return;
    logsMap.set(s.date, s);
  });

  const pad = (n: number) => String(n).padStart(2, '0');

  // Ensure targetYear is fully populated
  for (let m = 1; m <= 12; m++) {
    const daysInMonth = new Date(targetYear, m, 0).getDate();
    const isRecentMonth = (m === currMonth || m === prevMonth || m === 7 || m === 8);
    const defaultValorKwh = isRecentMonth ? 1.05 : (m === 1 ? 1.42 : 0.97);

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${targetYear}-${pad(m)}-${pad(d)}`;
      if (!logsMap.has(dateStr)) {
        const dayOfWeek = new Date(targetYear, m - 1, d).getDay();
        logsMap.set(dateStr, {
          id: dateStr,
          date: dateStr,
          isDayOff: dayOfWeek === 0,
          sobrouBateria: 0,
          valorKwh: defaultValorKwh,
          capacidadeBateria: 53.6,
          kmRodado: 0,
          custoEnergia: 0,
          diariaCarro: 0,
          carExpenses: { wash: 0, toll: 0, maintenance: 0, parking: 0, publicCharging: 0, other: 0 },
          foodExpenses: { lunch: 0, dinner: 0, snacks: 0, coffee: 0 },
          app99: { rides: 0, earnings: 0, bonus: 0 },
          appUber: { rides: 0, earnings: 0, bonus: 0 },
          appParticular: { rides: 0, earnings: 0 },
          recompensasExtra: 0,
          outrasFontes: 0,
          exibirNoGeral: true
        });
      }
    }
  }

  return Array.from(logsMap.values()).sort((a, b) => a.date.localeCompare(b.date));
};

let initialLogsData: { initialLogs: DailyLog[]; initialYear: number; initialMonth: number } | null = null;

function getInitialLogsAndPeriod(): { initialLogs: DailyLog[]; initialYear: number; initialMonth: number } {
  if (initialLogsData) return initialLogsData;

  const today = new Date();
  const currentDeviceYear = today.getFullYear();
  const currentDeviceMonth = today.getMonth() + 1;

  let allStoredLogs: DailyLog[] = [];
  const cleanSaved = localStorage.getItem('driver_daily_tracker_logs_v_clean');
  const isInitialized = localStorage.getItem('driver_app_initialized');

  if (cleanSaved) {
    try {
      const parsed = JSON.parse(cleanSaved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        allStoredLogs = performCalendarSweep(parsed, currentDeviceYear);
      }
    } catch (e) {
      // ignore
    }
  }

  // Iniciamos o app sempre 100% limpo e zerado por padrão!
  if (allStoredLogs.length === 0) {
    allStoredLogs = generateCleanEmptyYearLogs(currentDeviceYear);
    localStorage.setItem('driver_app_initialized', 'true');
    localStorage.setItem('driver_daily_tracker_logs_v_clean', JSON.stringify(allStoredLogs));
  }

  // Regra fundamental: o aplicativo abre SEMPRE no mês vigente (ano e mês atuais do aparelho do usuário)
  initialLogsData = {
    initialLogs: allStoredLogs,
    initialYear: currentDeviceYear,
    initialMonth: currentDeviceMonth
  };

  return initialLogsData;
}

export default function App() {
  const initialData = getInitialLogsAndPeriod();
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;

  // Inicializa estritamente no ano e mês vigentes atuais
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [isAllYear, setIsAllYear] = useState<boolean>(false);
  const [sweepNotification, setSweepNotification] = useState<string | null>(null);
  const [maintenanceAlert, setMaintenanceAlert] = useState<{ show: boolean, type: '2k' | '1k', remaining: number, currentKm: number, targetKm: number } | null>(null);
  const [tireAlert, setTireAlert] = useState<{
    show: boolean;
    kind: 'replacement' | 'rotation';
    remaining: number;
    currentKm: number;
    targetKm: number;
    tireClassLabel: string;
    affectedSlots?: TirePositionKey[];
    affectedLabel?: string;
  } | null>(null);
  const [maintenanceTab, setMaintenanceTab] = useState<'revisao' | 'pneu'>('revisao');
  const [lightDate, setLightDate] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });
  const [lightKm, setLightKm] = useState<string>('');
  const [lightPosition, setLightPosition] = useState<string>('');
  const [lightBulbSpec, setLightBulbSpec] = useState<string>('');
  const [lightCost, setLightCost] = useState<string>('');
  const [notificationPermission, setNotificationPermission] = useState<'granted' | 'denied' | 'prompt'>('prompt');
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('gkd_notifications_active');
      if (saved === null) {
        localStorage.setItem('gkd_notifications_active', 'true');
        return true;
      }
      return saved !== 'false';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('gkd_notifications_active', String(notificationsEnabled));
    } catch {}
  }, [notificationsEnabled]);

  // Car Profile State & Modal
  const [carProfile, setCarProfile] = useState<CarProfile>(() => {
    const saved = localStorage.getItem('driver_car_profile_v2');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && parsed.modelName) {
          return {
            vehicleType: parsed.vehicleType || 'eletrico',
            modelName: parsed.modelName ?? DEFAULT_CAR_PROFILE.modelName,
            licensePlate: parsed.licensePlate ?? DEFAULT_CAR_PROFILE.licensePlate,
            manufactureYear: parsed.manufactureYear ?? DEFAULT_CAR_PROFILE.manufactureYear,
            color: parsed.color ?? DEFAULT_CAR_PROFILE.color,
            ownershipType: parsed.ownershipType || DEFAULT_CAR_PROFILE.ownershipType,
            currentKm: Math.round(parsed.currentKm ?? DEFAULT_CAR_PROFILE.currentKm),
            batteryCapacityKwh: parsed.batteryCapacityKwh ?? DEFAULT_CAR_PROFILE.batteryCapacityKwh,
            estimatedAutonomyKm: parsed.estimatedAutonomyKm ?? DEFAULT_CAR_PROFILE.estimatedAutonomyKm,
            kwhCostRate: parsed.kwhCostRate ?? DEFAULT_CAR_PROFILE.kwhCostRate,
            rentalOrWeeklyRate: parsed.rentalOrWeeklyRate ?? DEFAULT_CAR_PROFILE.rentalOrWeeklyRate,
            monthlyCarExpense: parsed.monthlyCarExpense ?? DEFAULT_CAR_PROFILE.monthlyCarExpense,
            workScheduleType: parsed.workScheduleType || DEFAULT_CAR_PROFILE.workScheduleType,
            customWorkDays: parsed.customWorkDays ?? DEFAULT_CAR_PROFILE.customWorkDays,
            insurerName: parsed.insurerName ?? '',
            insurancePolicyNumber: parsed.insurancePolicyNumber ?? '',
            insurancePolicyPdfUrl: parsed.insurancePolicyPdfUrl ?? '',
            insurancePolicyPdfName: parsed.insurancePolicyPdfName ?? '',
            nextMaintenanceKm: parsed.nextMaintenanceKm ?? DEFAULT_CAR_PROFILE.nextMaintenanceKm,
            maintenanceIntervalKm: parsed.maintenanceIntervalKm ?? DEFAULT_CAR_PROFILE.maintenanceIntervalKm ?? 10000,
            maintenanceAlertThresholdKm: parsed.maintenanceAlertThresholdKm ?? 2000,
            fipeValue: parsed.fipeValue ?? DEFAULT_CAR_PROFILE.fipeValue,
            financingBalance: parsed.financingBalance ?? DEFAULT_CAR_PROFILE.financingBalance,
            ipvaStateUf: parsed.ipvaStateUf ?? 'SP',
            ipvaValue: parsed.ipvaValue ?? 0,
            ipvaYear: parsed.ipvaYear ?? 0,
            ipvaCustomRules: parsed.ipvaCustomRules ?? undefined,
            tireClass: parsed.tireClass ?? 'intermediario',
            tireModel: parsed.tireModel ?? '',
            tireInstallKm: parsed.tireInstallKm ?? 0,
            tireLifespanKm: parsed.tireLifespanKm ?? TIRE_CLASS_INFO[(parsed.tireClass as 'economico' | 'intermediario' | 'premium') || 'intermediario'].defaultLifespanKm,
            tireChangeAlertKm: parsed.tireChangeAlertKm ?? 3000,
            tireLastRotationKm: parsed.tireLastRotationKm ?? 0,
            tireRotationIntervalKm: parsed.tireRotationIntervalKm ?? 10000,
            tireRotationAlertKm: parsed.tireRotationAlertKm ?? 1000,
            tires: parsed.tires ?? undefined,
            tireRotationHistory: Array.isArray(parsed.tireRotationHistory) ? parsed.tireRotationHistory : undefined,
            lightReplacementHistory: Array.isArray(parsed.lightReplacementHistory) ? parsed.lightReplacementHistory : undefined,
            notes: parsed.notes ?? ''
          };
        }
      } catch (e) {
        console.error(e);
      }
    }
    return TRULY_BLANK_CAR_PROFILE;
  });

  // Fixed Monthly Expenses State - Inicia com dados limpos e saneados
  const [fixedExpensesByMonth, setFixedExpensesByMonth] = useState<Record<string, FixedExpense[]>>(() => {
    const saved = localStorage.getItem('driver_fixed_expenses_v6_by_month');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (typeof parsed === 'object' && parsed !== null && Object.keys(parsed).length > 0) {
          const sanitized = sanitizeFixedExpensesMap(parsed);
          localStorage.setItem('driver_fixed_expenses_v6_by_month', JSON.stringify(sanitized));
          return sanitized;
        }
      } catch (e) {
        console.error(e);
      }
    }
    return {};
  });

  const currentMonthKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  const allFixedExpenses = fixedExpensesByMonth[currentMonthKey] || [];
  const fixedExpenses = allFixedExpenses.filter(exp => {
    const norm = normalizeExpenseName(exp.name);
    // Financiamento iniciou estritamente em Outubro de 2024 (2024-10) com a parcela 01/60.
    // Em Setembro/2024 ou meses anteriores, ele NUNCA deve ser listado.
    if (norm.includes('financiamento')) {
      if (selectedYear < 2024 || (selectedYear === 2024 && selectedMonth < 10)) {
        return false;
      }
    }
    if (!exp.startDate) return true;
    const [startYear, startMonth] = exp.startDate.split('-').map(Number);
    if (startYear > selectedYear) return false;
    if (startYear === selectedYear && startMonth > selectedMonth) return false;
    return true;
  }).sort((a, b) => {
    const aInfo = parseInstallmentInfo(a.installments);
    const bInfo = parseInstallmentInfo(b.installments);
    const aIsInst = Boolean(aInfo);
    const bIsInst = Boolean(bInfo);

    if (aIsInst !== bIsInst) {
      return aIsInst ? 1 : -1; // Despesas fixas normais em cima, parceladas agrupadas embaixo
    }

    if (aInfo && bInfo) {
      const aRem = aInfo.total - aInfo.current;
      const bRem = bInfo.total - bInfo.current;
      return aRem - bRem;
    }

    return a.name.localeCompare(b.name);
  });

  const getEffectiveMonthlyCost = (year: number, month: number): number => {
    const mKey = `${year}-${String(month).padStart(2, '0')}`;
    const monthExpenses = (fixedExpensesByMonth[mKey] || []).filter(exp => {
      const norm = normalizeExpenseName(exp.name);
      if (norm.includes('financiamento')) {
        if (year < 2024 || (year === 2024 && month < 10)) return false;
      }
      return true;
    });
    const monthFixedSum = monthExpenses.reduce((sum, item) => sum + item.value, 0);
    return monthFixedSum > 0 ? monthFixedSum : (carProfile.monthlyCarExpense || 0);
  };

  // Store all daily logs - initialized with clean default logs or saved data
  const [logs, setLogs] = useState<DailyLog[]>(initialData.initialLogs);

  // Modal Open/Close States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isProjectionModalOpen, setIsProjectionModalOpen] = useState(false);
  const [isConfirmClearAllModalOpen, setIsConfirmClearAllModalOpen] = useState(false);
  const [isDeepSweepModalOpen, setIsDeepSweepModalOpen] = useState(false);
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);
  const [isTollCalculatorOpen, setIsTollCalculatorOpen] = useState(false);
  const [deepSweepReport, setDeepSweepReport] = useState<DeepSweepReport | null>(null);
  const [selectedWeekModalData, setSelectedWeekModalData] = useState<any | null>(null);
  const [isWeeklySummaryOpen, setIsWeeklySummaryOpen] = useState(false);
  const [projectionPaceMode, setProjectionPaceMode] = useState<'all_year' | 'selected_month'>('all_year');
  const [editingLogId, setEditingLogId] = useState<string | null>(null);

  // Multimodal AI & Conflict States
  const [isMultimodalAiOpen, setIsMultimodalAiOpen] = useState(false);
  const [multimodalInitialMode, setMultimodalInitialMode] = useState<'voice' | 'camera' | 'files' | 'paste'>('voice');
  const [conflictData, setConflictData] = useState<ConflictData | null>(null);
  const [isConflictModalOpen, setIsConflictModalOpen] = useState(false);
  const [isAiIntakeSectionOpen, setIsAiIntakeSectionOpen] = useState(false);

  const handleOpenMultimodalAi = (mode: 'voice' | 'camera' | 'files' | 'paste' = 'voice') => {
    setMultimodalInitialMode(mode);
    setIsMultimodalAiOpen(true);
  };

  // Handler to apply AI extracted multimodal data
  const handleApplyMultimodalData = (extracted: any, targetDate: string, extractedFixedExpenses?: any[]) => {
    if (!targetDate && (!extractedFixedExpenses || extractedFixedExpenses.length === 0)) return;

    // 1. Handle Fixed Expenses if present in AI response
    if (extractedFixedExpenses && extractedFixedExpenses.length > 0) {
      const [fy, fm] = targetDate ? targetDate.split('-').map(Number) : [selectedYear, selectedMonth];
      const convertedFixed: FixedExpense[] = extractedFixedExpenses.map((fe: any) => ({
        id: `ai-f-${Math.random()}`,
        name: fe.description || fe.name,
        value: Number(fe.value) || 0,
        installments: fe.installments
      }));
      handleApplyExtractedFixedExpenses(fm, fy, convertedFixed);
    }

    if (!targetDate) return;

    const existing = logs.find(l => l.date === targetDate);
    const [y, m, d] = targetDate.split('-').map(Number);
    const monthKey = `${y}-${String(m).padStart(2, '0')}`;
    const customDays = carProfile.customWorkDays?.[monthKey] || [];
    const { dailyRate } = getMonthWorkDaysAndRate(y, m, getEffectiveMonthlyCost(y, m), customDays);
    const defValKwh = carProfile.vehicleType === 'eletrico' ? (carProfile.kwhCostRate || 1.05) : 5.80;
    const defCap = carProfile.vehicleType === 'eletrico' ? (carProfile.batteryCapacityKwh || 53.6) : 50;

    const kmVal = Number(extracted.kmRodado || extracted.tripKm || (existing ? existing.kmRodado : 0)) || 0;
    let initialCustoEnergia = extracted.custoEnergia !== undefined ? Number(extracted.custoEnergia) : (existing ? existing.custoEnergia : 0);
    if (kmVal > 0 && (!initialCustoEnergia || initialCustoEnergia <= 0)) {
      const isElec = carProfile.vehicleType === 'eletrico';
      const vKwh = extracted.valorKwh || (existing ? existing.valorKwh : defValKwh);
      const cBat = extracted.capacidadeBateria || (existing ? existing.capacidadeBateria : defCap);
      const estAut = carProfile.estimatedAutonomyKm || (isElec ? 300 : 450);
      const sobrouBat = extracted.sobrouBateria !== undefined && extracted.sobrouBateria !== null ? Number(extracted.sobrouBateria) : (existing ? existing.sobrouBateria : 0);
      const consumedPct = (sobrouBat > 0 && sobrouBat < 100) ? (100 - sobrouBat) : Math.min(95, (kmVal / estAut) * 100);
      initialCustoEnergia = parseFloat(((consumedPct / 100) * cBat * vKwh).toFixed(2));
    }

    const newLog: DailyLog = {
      id: targetDate,
      date: targetDate,
      isDayOff: extracted.isDayOff !== undefined ? extracted.isDayOff : (existing ? existing.isDayOff : false),
      sobrouBateria: extracted.sobrouBateria !== undefined && extracted.sobrouBateria !== null ? Number(extracted.sobrouBateria) : (existing ? existing.sobrouBateria : 0),
      valorKwh: extracted.valorKwh || (existing ? existing.valorKwh : defValKwh),
      capacidadeBateria: extracted.capacidadeBateria || (existing ? existing.capacidadeBateria : defCap),
      kmRodado: kmVal,
      custoEnergia: initialCustoEnergia,
      diariaCarro: extracted.diariaCarro !== undefined ? Number(extracted.diariaCarro) : (existing ? existing.diariaCarro : (dailyRate || 0)),
      carExpenses: {
        wash: extracted.carExpenses_wash !== undefined ? Number(extracted.carExpenses_wash) : (existing?.carExpenses?.wash || 0),
        toll: extracted.carExpenses_toll !== undefined ? Number(extracted.carExpenses_toll) : (existing?.carExpenses?.toll || 0),
        maintenance: extracted.carExpenses_maintenance !== undefined ? Number(extracted.carExpenses_maintenance) : (existing?.carExpenses?.maintenance || 0),
        parking: extracted.carExpenses_parking !== undefined ? Number(extracted.carExpenses_parking) : (existing?.carExpenses?.parking || 0),
        publicCharging: existing?.carExpenses?.publicCharging || 0,
        other: extracted.carExpenses_other !== undefined ? Number(extracted.carExpenses_other) : (existing?.carExpenses?.other || 0),
      },
      foodExpenses: {
        lunch: extracted.foodExpenses_lunch !== undefined ? Number(extracted.foodExpenses_lunch) : (existing?.foodExpenses?.lunch || 0),
        dinner: extracted.foodExpenses_dinner !== undefined ? Number(extracted.foodExpenses_dinner) : (existing?.foodExpenses?.dinner || 0),
        snacks: extracted.foodExpenses_snacks !== undefined ? Number(extracted.foodExpenses_snacks) : (existing?.foodExpenses?.snacks || 0),
        coffee: extracted.foodExpenses_coffee !== undefined ? Number(extracted.foodExpenses_coffee) : (existing?.foodExpenses?.coffee || 0),
      },
      app99: {
        rides: extracted.app99_rides !== undefined ? Number(extracted.app99_rides) : (existing?.app99?.rides || 0),
        earnings: extracted.app99_earnings !== undefined ? Number(extracted.app99_earnings) : (existing?.app99?.earnings || 0),
        bonus: extracted.app99_bonus !== undefined ? Number(extracted.app99_bonus) : (existing?.app99?.bonus || 0),
      },
      appUber: {
        rides: extracted.appUber_rides !== undefined ? Number(extracted.appUber_rides) : (existing?.appUber?.rides || 0),
        earnings: extracted.appUber_earnings !== undefined ? Number(extracted.appUber_earnings) : (existing?.appUber?.earnings || 0),
        bonus: extracted.appUber_bonus !== undefined ? Number(extracted.appUber_bonus) : (existing?.appUber?.bonus || 0),
      },
      appParticular: {
        rides: extracted.appParticular_rides !== undefined ? Number(extracted.appParticular_rides) : (existing?.appParticular?.rides || 0),
        earnings: extracted.appParticular_earnings !== undefined ? Number(extracted.appParticular_earnings) : (existing?.appParticular?.earnings || 0),
      },
      recompensasExtra: extracted.recompensasExtra !== undefined ? Number(extracted.recompensasExtra) : (existing ? existing.recompensasExtra : 0),
      outrasFontes: extracted.outrasFontes !== undefined ? Number(extracted.outrasFontes) : (existing ? existing.outrasFontes : 0),
      exibirNoGeral: true,
    };

    const prevKmExtracted = existing ? (existing.kmRodado || 0) : 0;
    const kmDiffExtracted = (newLog.kmRodado || 0) - prevKmExtracted;
    if (kmDiffExtracted !== 0) {
      setCarProfile(prev => {
        const updated = {
          ...prev,
          currentKm: Math.max(0, Math.round((prev.currentKm || 0) + kmDiffExtracted))
        };
        try {
          localStorage.setItem('driver_car_profile_v2', JSON.stringify(updated));
        } catch (e) {
          console.error(e);
        }
        return updated;
      });
    }

    setLogs(prev => {
      const filtered = prev.filter(l => l.date !== targetDate);
      return [...filtered, newLog].sort((a, b) => a.date.localeCompare(b.date));
    });

    // If current edit modal is open on this date, update the form state in real-time
    if (isModalOpen && formDate === targetDate) {
      setEditingLogId(newLog.id);
      setIsDayOff(newLog.isDayOff);
      setSobrouBateria(newLog.sobrouBateria > 0 ? String(newLog.sobrouBateria).replace('.', ',') : '');
      setValorKwh(String(newLog.valorKwh).replace('.', ','));
      setCapacidadeBateria(String(newLog.capacidadeBateria).replace('.', ','));
      setKmRodado(newLog.kmRodado > 0 ? String(newLog.kmRodado).replace('.', ',') : '');
      setCustoEnergia(newLog.custoEnergia > 0 ? formatMoneyValue(newLog.custoEnergia) : '');
      setDiariaCarro(newLog.diariaCarro > 0 ? formatMoneyValue(newLog.diariaCarro) : '0,00');
      
      setWash(newLog.carExpenses.wash > 0 ? formatMoneyValue(newLog.carExpenses.wash) : '');
      setToll(newLog.carExpenses.toll > 0 ? formatMoneyValue(newLog.carExpenses.toll) : '');
      setMaintenance(newLog.carExpenses.maintenance > 0 ? formatMoneyValue(newLog.carExpenses.maintenance) : '');
      setParking(newLog.carExpenses.parking > 0 ? formatMoneyValue(newLog.carExpenses.parking) : '');
      setPublicCharging(newLog.carExpenses.publicCharging ? formatMoneyValue(newLog.carExpenses.publicCharging) : '');
      setCarOther(newLog.carExpenses.other > 0 ? formatMoneyValue(newLog.carExpenses.other) : '');

      setLunch(newLog.foodExpenses.lunch > 0 ? formatMoneyValue(newLog.foodExpenses.lunch) : '');
      setDinner(newLog.foodExpenses.dinner > 0 ? formatMoneyValue(newLog.foodExpenses.dinner) : '');
      setSnacks(newLog.foodExpenses.snacks > 0 ? formatMoneyValue(newLog.foodExpenses.snacks) : '');
      setCoffee(newLog.foodExpenses.coffee > 0 ? formatMoneyValue(newLog.foodExpenses.coffee) : '');

      setURides(newLog.appUber.rides > 0 ? String(newLog.appUber.rides) : '');
      setUEarnings(newLog.appUber.earnings > 0 ? formatMoneyValue(newLog.appUber.earnings) : '');
      setUBonus(newLog.appUber.bonus > 0 ? formatMoneyValue(newLog.appUber.bonus) : '');

      setNRides(newLog.app99.rides > 0 ? String(newLog.app99.rides) : '');
      setNEarnings(newLog.app99.earnings > 0 ? formatMoneyValue(newLog.app99.earnings) : '');
      setNBonus(newLog.app99.bonus > 0 ? formatMoneyValue(newLog.app99.bonus) : '');

      setPRides(newLog.appParticular.rides > 0 ? String(newLog.appParticular.rides) : '');
      setPEarnings(newLog.appParticular.earnings > 0 ? formatMoneyValue(newLog.appParticular.earnings) : '');

      setRecompensasExtra(newLog.recompensasExtra > 0 ? formatMoneyValue(newLog.recompensasExtra) : '');
      setOutrasFontes(newLog.outrasFontes > 0 ? formatMoneyValue(newLog.outrasFontes) : '');
      setExibirNoGeral(newLog.exibirNoGeral);
      setIsEnergyCostOverridden(true);
    }

    const notifDetails = generateLogNotificationDetails(newLog);
    setSweepNotification(notifDetails.fullSummary);
    if (notificationsEnabled) {
      sendAppNotification(notifDetails.title, {
        body: notifDetails.shortBody,
        largeBody: notifDetails.fullSummary,
        inboxList: notifDetails.lines,
        tag: `log-${targetDate}`
      });
    }
    setTimeout(() => setSweepNotification(null), 6000);
  };

  const handleConflictDetected = (data: ConflictData) => {
    setConflictData(data);
    setIsConflictModalOpen(true);
  };

  const handleResolveConflict = (resolvedData: any, targetDate: string) => {
    setIsConflictModalOpen(false);
    setConflictData(null);
    handleApplyMultimodalData(resolvedData, targetDate);
  };

  // Solicitar permissão de notificação automaticamente na inicialização e manter ativas
  useEffect(() => {
    requestNotificationPermission().then(async (granted) => {
      if (granted) {
        setNotificationPermission('granted');
      } else {
        const status = await getNotificationPermissionStatus();
        setNotificationPermission(status);
      }
    });
  }, []);

  // Disparar notificação nativa para avisos do sistema que não sejam de log diário
  useEffect(() => {
    if (notificationsEnabled && sweepNotification && !sweepNotification.includes('✓ Lançamento') && !sweepNotification.includes('💰 Ganhos Totais')) {
      sendAppNotification('Controle Diário', {
        body: sweepNotification,
        tag: 'controle-diario-status'
      });
    }
  }, [sweepNotification, notificationsEnabled]);

  // Automatic 100% rate distribution across all logs when fixed expenses or working days change
  useEffect(() => {
    setLogs(prevLogs => recalculateAllMonthsRates(prevLogs, fixedExpensesByMonth, carProfile));
  }, [fixedExpensesByMonth, carProfile.monthlyCarExpense, carProfile.customWorkDays]);

  // Handle Excel Data Import
  const handleExcelImport = (importedLogs: DailyLog[], importedFixedExpenses: FixedExpense[] = [], importedCarProfile?: any) => {
    if (!importedLogs || importedLogs.length === 0) {
      if (importedFixedExpenses.length === 0 && !importedCarProfile) return;
    }

    if (importedCarProfile) {
      setCarProfile(prev => {
        const merged = { ...prev };
        Object.keys(importedCarProfile).forEach(key => {
          if (importedCarProfile[key] !== undefined && importedCarProfile[key] !== null && importedCarProfile[key] !== '') {
            (merged as any)[key] = importedCarProfile[key];
          }
        });
        localStorage.setItem('driver_car_profile_v2', JSON.stringify(merged));
        return merged;
      });
    }

    // Update Logs
    if (importedLogs.length > 0) {
      // Sync vehicle odometer when importing daily KM unless explicit odometer was supplied
      if (!(importedCarProfile && importedCarProfile.currentKm !== undefined && importedCarProfile.currentKm !== null && importedCarProfile.currentKm !== '')) {
        const kmByDate = new Map<string, number>();
        logs.forEach(l => {
          if (l.date) kmByDate.set(l.date, l.kmRodado || 0);
        });
        let totalKmDiff = 0;
        importedLogs.forEach(newLog => {
          if (!newLog.date) return;
          const prevKm = kmByDate.get(newLog.date) ?? 0;
          const finalKm = (newLog.kmRodado || 0) > 0 ? newLog.kmRodado : prevKm;
          totalKmDiff += finalKm - prevKm;
          kmByDate.set(newLog.date, finalKm);
        });
        if (totalKmDiff !== 0) {
          setCarProfile(prev => {
            const updated = {
              ...prev,
              currentKm: Math.max(0, Math.round((prev.currentKm || 0) + totalKmDiff))
            };
            try {
              localStorage.setItem('driver_car_profile_v2', JSON.stringify(updated));
            } catch (e) {
              console.error(e);
            }
            return updated;
          });
        }
      }

      setLogs(prev => {
        const logsMap = new Map<string, DailyLog>();
        prev.forEach(l => {
          if (l.date) logsMap.set(l.date, l);
        });
        
        importedLogs.forEach(newLog => {
          if (!newLog.date) return;
          const existing = logsMap.get(newLog.date);
          
          const isElec = carProfile.vehicleType === 'eletrico';
          const vKwh = newLog.valorKwh > 0 ? newLog.valorKwh : (carProfile.kwhCostRate || (isElec ? 1.05 : 5.80));
          const cBat = newLog.capacidadeBateria > 0 ? newLog.capacidadeBateria : (carProfile.batteryCapacityKwh || (isElec ? 53.6 : 50));
          const estAut = carProfile.estimatedAutonomyKm || (isElec ? 300 : 450);

          if (existing) {
            const finalKm = newLog.kmRodado > 0 ? newLog.kmRodado : existing.kmRodado;
            let finalSobrouBateria = (newLog.sobrouBateria !== undefined && newLog.sobrouBateria !== null && newLog.sobrouBateria > 0)
              ? newLog.sobrouBateria
              : (existing.sobrouBateria !== undefined && existing.sobrouBateria !== null && existing.sobrouBateria > 0 ? existing.sobrouBateria : null);

            // Auto-cálculo da sobra de bateria no lançamento em massa sem necessidade de confirmação
            if (finalKm > 0 && (finalSobrouBateria === null || finalSobrouBateria <= 0)) {
              const consumedPct = Math.min(100, Math.round((finalKm / estAut) * 100));
              finalSobrouBateria = Math.max(0, 100 - consumedPct);
            }

            let finalCusto = (newLog.custoEnergia && newLog.custoEnergia > 0) 
              ? newLog.custoEnergia 
              : (existing.custoEnergia > 0 ? existing.custoEnergia : 0);
            if (finalKm > 0 && finalCusto <= 0) {
              const consumedPct = finalSobrouBateria !== null ? Math.max(0, 100 - finalSobrouBateria) : Math.min(100, Math.round((finalKm / estAut) * 100));
              finalCusto = parseFloat(((consumedPct / 100) * cBat * vKwh).toFixed(2));
            }

            const finalUberEarnings = newLog.appUber.earnings > 0 ? newLog.appUber.earnings : existing.appUber.earnings;
            let finalUberRides = newLog.appUber.rides > 0 ? newLog.appUber.rides : existing.appUber.rides;
            if (finalUberEarnings > 0 && finalUberRides <= 0) {
              finalUberRides = Math.max(1, Math.round(finalUberEarnings / 23));
            }

            const final99Earnings = newLog.app99.earnings > 0 ? newLog.app99.earnings : existing.app99.earnings;
            let final99Rides = newLog.app99.rides > 0 ? newLog.app99.rides : existing.app99.rides;
            if (final99Earnings > 0 && final99Rides <= 0) {
              final99Rides = Math.max(1, Math.round(final99Earnings / 22));
            }

            const finalPartEarnings = newLog.appParticular.earnings > 0 ? newLog.appParticular.earnings : (existing.appParticular?.earnings || 0);
            let finalPartRides = finalPartEarnings > 0 ? (newLog.appParticular.rides > 0 ? newLog.appParticular.rides : (existing.appParticular?.rides || 0)) : 0;
            if (finalPartEarnings > 0 && finalPartRides <= 0) {
              finalPartRides = Math.max(1, Math.round(finalPartEarnings / 35));
            } else if (finalPartEarnings <= 0) {
              finalPartRides = 0;
            }

            logsMap.set(newLog.date, {
              ...existing,
              kmRodado: finalKm,
              sobrouBateria: finalSobrouBateria,
              valorKwh: existing.valorKwh > 0 ? existing.valorKwh : vKwh,
              capacidadeBateria: existing.capacidadeBateria > 0 ? existing.capacidadeBateria : cBat,
              custoEnergia: finalCusto,
              appUber: {
                ...existing.appUber,
                earnings: finalUberEarnings,
                rides: finalUberRides
              },
              app99: {
                ...existing.app99,
                earnings: final99Earnings,
                rides: final99Rides
              },
              appParticular: {
                ...existing.appParticular,
                earnings: finalPartEarnings,
                rides: finalPartRides
              },
              carExpenses: {
                wash: (newLog.carExpenses?.wash || 0) > 0 ? newLog.carExpenses.wash : (existing.carExpenses?.wash || 0),
                toll: (newLog.carExpenses?.toll || 0) > 0 ? newLog.carExpenses.toll : (existing.carExpenses?.toll || 0),
                maintenance: (newLog.carExpenses?.maintenance || 0) > 0 ? newLog.carExpenses.maintenance : (existing.carExpenses?.maintenance || 0),
                parking: (newLog.carExpenses?.parking || 0) > 0 ? newLog.carExpenses.parking : (existing.carExpenses?.parking || 0),
                publicCharging: (newLog.carExpenses?.publicCharging || 0) > 0 ? newLog.carExpenses.publicCharging : (existing.carExpenses?.publicCharging || 0),
                other: (newLog.carExpenses?.other || 0) > 0 ? newLog.carExpenses.other : (existing.carExpenses?.other || 0),
              },
              foodExpenses: {
                lunch: (newLog.foodExpenses?.lunch || 0) > 0 ? newLog.foodExpenses.lunch : (existing.foodExpenses?.lunch || 0),
                dinner: (newLog.foodExpenses?.dinner || 0) > 0 ? newLog.foodExpenses.dinner : (existing.foodExpenses?.dinner || 0),
                snacks: (newLog.foodExpenses?.snacks || 0) > 0 ? newLog.foodExpenses.snacks : (existing.foodExpenses?.snacks || 0),
                coffee: (newLog.foodExpenses?.coffee || 0) > 0 ? newLog.foodExpenses.coffee : (existing.foodExpenses?.coffee || 0),
              },
              recompensasExtra: newLog.recompensasExtra > 0 ? newLog.recompensasExtra : (existing.recompensasExtra || 0),
              outrasFontes: (newLog.outrasFontes || newLog.anjo || 0) > 0 ? (newLog.outrasFontes || newLog.anjo || 0) : (existing.outrasFontes || existing.anjo || 0),
              anjo: (newLog.anjo || newLog.outrasFontes || 0) > 0 ? (newLog.anjo || newLog.outrasFontes || 0) : (existing.anjo || existing.outrasFontes || 0)
            });
          } else {
            const sanitized = sanitizeDailyLog(newLog);

            // Auto-cálculo da sobra de bateria no lançamento em massa sem necessidade de confirmação
            if (sanitized.kmRodado > 0 && (sanitized.sobrouBateria === null || sanitized.sobrouBateria <= 0)) {
              const consumedPct = Math.min(100, Math.round((sanitized.kmRodado / estAut) * 100));
              sanitized.sobrouBateria = Math.max(0, 100 - consumedPct);
            }

            if (sanitized.kmRodado > 0 && sanitized.custoEnergia <= 0) {
              const consumedPct = sanitized.sobrouBateria !== null ? Math.max(0, 100 - sanitized.sobrouBateria) : Math.min(100, Math.round((sanitized.kmRodado / estAut) * 100));
              sanitized.custoEnergia = parseFloat(((consumedPct / 100) * cBat * vKwh).toFixed(2));
            }

            if (sanitized.valorKwh <= 0) sanitized.valorKwh = vKwh;
            if (sanitized.capacidadeBateria <= 0) sanitized.capacidadeBateria = cBat;

            if (sanitized.appUber.earnings > 0 && sanitized.appUber.rides <= 0) {
              sanitized.appUber.rides = Math.max(1, Math.round(sanitized.appUber.earnings / 23));
            }
            if (sanitized.app99.earnings > 0 && sanitized.app99.rides <= 0) {
              sanitized.app99.rides = Math.max(1, Math.round(sanitized.app99.earnings / 22));
            }
            if (sanitized.appParticular.earnings > 0 && sanitized.appParticular.rides <= 0) {
              sanitized.appParticular.rides = Math.max(1, Math.round(sanitized.appParticular.earnings / 35));
            } else if (sanitized.appParticular.earnings <= 0) {
              sanitized.appParticular.rides = 0;
            }
            logsMap.set(newLog.date, sanitized);
          }
        });

        const sorted = Array.from(logsMap.values()).sort((a, b) => a.date.localeCompare(b.date));
        return sorted;
      });
    }

    // Update Fixed Expenses if found
    let ignoredFixedCount = 0;
    let addedFixedCount = 0;
    if (importedFixedExpenses.length > 0) {
      setFixedExpensesByMonth(prev => {
        const updated = { ...prev };
        
        importedFixedExpenses.forEach(imp => {
          const targetMonth = (imp as any).monthKey || currentMonthKey;
          const existing = updated[targetMonth] || [];
          const normImp = normalizeExpenseName(imp.name);
          const alreadyExists = existing.some(e => normalizeExpenseName(e.name) === normImp);
          if (alreadyExists) {
            // Se já tiver no mês, desconsidere novo lançamento
            ignoredFixedCount++;
          } else {
            updated[targetMonth] = [...existing, imp];
            addedFixedCount++;
          }
        });
        
        // CRITICAL: Update carProfile monthlyCarExpense based on the COMPLETE MERGED LIST
        const currentMonthList = updated[currentMonthKey] || [];
        const totalFixed = currentMonthList.reduce((sum, e) => sum + e.value, 0);
        setCarProfile(prev => ({ ...prev, monthlyCarExpense: totalFixed }));

        // Recalculate daily rate for all logs in this month
        const customDays = carProfile.customWorkDays?.[currentMonthKey] || [];
        const { dailyRate } = getMonthWorkDaysAndRate(selectedYear, selectedMonth, totalFixed, customDays);
        setTimeout(() => {
          setLogs(currentLogs => currentLogs.map(log => {
            const [ly, lm, ld] = log.date.split('-').map(Number);
            if (ly === selectedYear && lm === selectedMonth) {
              const isSunday = new Date(ly, lm - 1, ld).getDay() === 0;
              if (!log.isDayOff) {
                return { ...log, diariaCarro: dailyRate };
              }
            }
            return log;
          }));
        }, 0);

        return updated;
      });
    }

    let fixedMsg = '';
    if (importedFixedExpenses.length > 0) {
      if (addedFixedCount > 0) {
        fixedMsg += ` ${addedFixedCount} despesa(s) fixa(s) adicionada(s).`;
      }
      if (ignoredFixedCount > 0) {
        fixedMsg += ` ${ignoredFixedCount} despesa(s) já existente(s) no mês foram desconsideradas.`;
      }
    }
    setSweepNotification(`Importação concluída! ${importedLogs.length} dias processados.${fixedMsg}`);
    setTimeout(() => setSweepNotification(null), 6000);
  };

  // Voice & Text Data Search Assistant States
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [assistantQuery, setAssistantQuery] = useState('');
  const [isAssistantSearching, setIsAssistantSearching] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [assistantResult, setAssistantResult] = useState<{
    textAnswer: string;
    speechText: string;
    matchingDates?: string[];
    highlightMetric?: string;
    suggestedAction?: string;
  } | null>(null);
  const [isAssistantListening, setIsAssistantListening] = useState(false);
  const [isAssistantSpeaking, setIsAssistantSpeaking] = useState(false);
  const [highlightedAssistantDates, setHighlightedAssistantDates] = useState<Set<string>>(new Set());

  const assistantRecognitionRef = React.useRef<any>(null);
  const assistantLastQueryRef = React.useRef<string>('');

  // Form Field States
  const [formDate, setFormDate] = useState('');
  const [isDayOff, setIsDayOff] = useState(false);
  const [confirmPrevDayPrompt, setConfirmPrevDayPrompt] = useState(false);
  const [prevDayPromptInfo, setPrevDayPromptInfo] = useState<{ prevDateStr: string; formDate: string } | null>(null);
  const [confirmHighKmPrompt, setConfirmHighKmPrompt] = useState(false);
  const [highKmTargetDate, setHighKmTargetDate] = useState<string>('');
  const [customManualDeductKm, setCustomManualDeductKm] = useState<string>('');
  const [confirmBatteryEstimatePrompt, setConfirmBatteryEstimatePrompt] = useState(false);
  const [batteryEstimateInfo, setBatteryEstimateInfo] = useState<{
    km: number;
    autonomy: number;
    consumedPercent: number;
    remainingPercent: number;
    energyConsumedKwh: number;
    estimatedCost: string;
  } | null>(null);
  const batteryEstimateDismissedRef = React.useRef(false);
  
  // Rodagem & Bateria States
  const [sobrouBateria, setSobrouBateria] = useState('');
  const [valorKwh, setValorKwh] = useState('');
  const [capacidadeBateria, setCapacidadeBateria] = useState('');
  const [kmRodado, setKmRodado] = useState('');
  const [custoEnergia, setCustoEnergia] = useState('');
  const [streetCharges, setStreetCharges] = useState<{ id: string; value: string }[]>([]);
  const lastAddedChargeRef = useRef<HTMLInputElement | null>(null);
  const shouldFocusLastChargeRef = useRef(false);

  const [diariaCarro, setDiariaCarro] = useState('0');

  // Accordion Expand States inside Modal
  const [isCarExpensesOpen, setIsCarExpensesOpen] = useState(false);
  const [isFoodExpensesOpen, setIsFoodExpensesOpen] = useState(false);

  // Car Expenses detail inputs
  const [wash, setWash] = useState('');
  const [toll, setToll] = useState('');
  const [maintenance, setMaintenance] = useState('');
  const [parking, setParking] = useState('');
  const [publicCharging, setPublicCharging] = useState('');
  const [carOther, setCarOther] = useState('');

  // Food Expenses detail inputs (empty without zero by default)
  const [lunch, setLunch] = useState('');
  const [dinner, setDinner] = useState('');
  const [snacks, setSnacks] = useState('');
  const [coffee, setCoffee] = useState('');

  // Earnings States
  const [uRides, setURides] = useState('');
  const [uEarnings, setUEarnings] = useState('');
  const [uBonus, setUBonus] = useState('');
  const [uAj, setUAj] = useState('');

  const [nRides, setNRides] = useState('');
  const [nEarnings, setNEarnings] = useState('');
  const [nBonus, setNBonus] = useState('');
  const [nAj, setNAj] = useState('');

  const [pRides, setPRides] = useState('');
  const [pEarnings, setPEarnings] = useState('');

  const [recompensasExtra, setRecompensasExtra] = useState('');
  const [outrasFontes, setOutrasFontes] = useState('');
  const [exibirNoGeral, setExibirNoGeral] = useState(true);
  const [selectedExpenseTopicFilter, setSelectedExpenseTopicFilter] = useState<string>('all');
  const [filterStartDate, setFilterStartDate] = useState<string>('');
  const [filterEndDate, setFilterEndDate] = useState<string>('');

  // Auto-calculated state flags
  const [isEnergyCostOverridden, setIsEnergyCostOverridden] = useState(false);
  const [lastEditedEnergyField, setLastEditedEnergyField] = useState<'bateria' | 'km'>('bateria');

  // Highlighted row inside the table
  const [highlightedRowId, setHighlightedRowId] = useState<string | null>(null);

  // Fast Navigation Refs for Modal Inputs (Bateria -> KM -> 99 Qtd -> 99 Valor -> Uber Qtd -> Uber Valor -> Particular Qtd -> Particular Valor)
  const sobrouBateriaInputRef = useRef<HTMLInputElement>(null);
  const kmRodadoInputRef = useRef<HTMLInputElement>(null);
  const nRidesInputRef = useRef<HTMLInputElement>(null);
  const nEarningsInputRef = useRef<HTMLInputElement>(null);
  const nBonusInputRef = useRef<HTMLInputElement>(null);
  const uRidesInputRef = useRef<HTMLInputElement>(null);
  const uEarningsInputRef = useRef<HTMLInputElement>(null);
  const uBonusInputRef = useRef<HTMLInputElement>(null);
  const uAjInputRef = useRef<HTMLInputElement>(null);
  const pRidesInputRef = useRef<HTMLInputElement>(null);
  const pEarningsInputRef = useRef<HTMLInputElement>(null);

  const focusNextModalInput = (ref: React.RefObject<HTMLInputElement | null>) => {
    if (ref.current) {
      ref.current.focus();
      try {
        ref.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        ref.current.select();
      } catch {
        // ignore
      }
    }
  };

  const handleModalInputNext = (e: React.KeyboardEvent<HTMLInputElement>, targetRef: React.RefObject<HTMLInputElement | null>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      focusNextModalInput(targetRef);
    }
  };

  // Fixed Monthly Expenses State
  const currentMonthFixedTotal = useMemo(() => {
    return fixedExpenses.reduce((acc, curr) => acc + (curr.value || 0), 0);
  }, [fixedExpenses]);

  const setFixedExpensesForCurrentMonth = (updater: FixedExpense[] | ((prev: FixedExpense[]) => FixedExpense[])) => {
    let newList: FixedExpense[] = [];
    
    setFixedExpensesByMonth(prev => {
      const currentList = prev[currentMonthKey] || [];
      newList = typeof updater === 'function' ? updater(currentList) : updater;
      return {
        ...prev,
        [currentMonthKey]: newList
      };
    });

    // We use setTimeout to ensure this runs after state update, or just use the newList directly to update others.
    setTimeout(() => {
      const total = newList.reduce((acc, curr) => acc + (curr.value || 0), 0);
      const mK = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
      const customDays = carProfile.customWorkDays?.[mK] || [];
      const { dailyRate } = getMonthWorkDaysAndRate(selectedYear, selectedMonth, total, customDays);

      setCarProfile(prev => ({
        ...prev,
        monthlyCarExpense: total
      }));

      setLogs(prev => prev.map(log => {
        const [ly, lm, ld] = log.date.split('-').map(Number);
        if (ly === selectedYear && lm === selectedMonth) {
          const dayOfWeek = new Date(ly, lm - 1, ld).getDay();
          let resolvedDailyRate = dailyRate;
          let isOff = false;

          if (customDays && customDays.length > 0) {
            isOff = !customDays.includes(ld);
            resolvedDailyRate = isOff ? 0 : dailyRate;
          } else {
            isOff = dayOfWeek === 0;
            resolvedDailyRate = isOff ? 0 : dailyRate;
          }

          return { 
            ...log, 
            diariaCarro: resolvedDailyRate,
            isDayOff: isOff
          };
        }
        return log;
      }));
    }, 0);
  };

  // Car Profile State & Modal
  const [isCarModalOpen, setIsCarModalOpen] = useState(false);
  const [isFetchingFipe, setIsFetchingFipe] = useState(false);
  const [fipeInputStr, setFipeInputStr] = useState<string>('');
  const [financingInputStr, setFinancingInputStr] = useState<string>('');
  const [fipeStatusMessage, setFipeStatusMessage] = useState<{ text: string, type: 'error' | 'success' | 'info' } | null>(null);
  const [fipeAlternatives, setFipeAlternatives] = useState<FipeAlternativeModel[]>([]);
  const [fipeDetails, setFipeDetails] = useState<{ brandCode: string; modelFullName: string; refMonth: string; fipeCode: string } | null>(null);

  // IPVA Sazonal (Surge em Dezembro para o ano seguinte e permanece durante Janeiro; desaparece de Fev a Nov)
  const ipvaSeason = useMemo(() => isIpvaSeasonalWindow(), [isCarModalOpen]);
  const [ipvaInputStr, setIpvaInputStr] = useState<string>('');
  const [ipvaManualEdited, setIpvaManualEdited] = useState<boolean>(false);
  const [isFetchingIpva, setIsFetchingIpva] = useState<boolean>(false);
  const [ipvaErrorMsg, setIpvaErrorMsg] = useState<string | null>(null);

  const activeIpvaUf = (carProfile.ipvaStateUf || 'SP').toUpperCase();
  const activeIpvaRule = useMemo<IpvaPaymentRule>(() => {
    const saved = carProfile.ipvaCustomRules;
    if (saved && saved.uf === activeIpvaUf && saved.year === ipvaSeason.targetYear) {
      return saved;
    }
    return getStateBaselineIpvaRule(activeIpvaUf, ipvaSeason.targetYear);
  }, [carProfile.ipvaCustomRules, activeIpvaUf, ipvaSeason.targetYear]);

  const handleChangeIpvaUf = (newUf: string) => {
    const cleanUf = newUf.toUpperCase();
    const saved = carProfile.ipvaCustomRules;
    const ruleForUf =
      saved && saved.uf === cleanUf && saved.year === ipvaSeason.targetYear
        ? saved
        : getStateBaselineIpvaRule(cleanUf, ipvaSeason.targetYear);

    const fipeVal = carProfile.fipeValue || 0;
    const nextIpvaVal = !ipvaManualEdited && fipeVal > 0
      ? calculateIpvaFromFipe(fipeVal, ruleForUf.aliquotaPct)
      : (carProfile.ipvaValue || 0);

    setIpvaErrorMsg(null);
    setCarProfile(prev => ({
      ...prev,
      ipvaStateUf: cleanUf,
      ...( !ipvaManualEdited && fipeVal > 0 ? { ipvaValue: nextIpvaVal, ipvaYear: ipvaSeason.targetYear } : {} )
    }));
    if (!ipvaManualEdited && fipeVal > 0) {
      setIpvaInputStr(formatMoneyValue(nextIpvaVal));
    }
  };

  const handleSearchIpvaPaymentForms = async () => {
    setIsFetchingIpva(true);
    setIpvaErrorMsg(null);
    try {
      const rule = await searchStateIpvaPaymentForms({
        uf: activeIpvaUf,
        year: ipvaSeason.targetYear,
        fipeValue: carProfile.fipeValue,
        vehicleModel: carProfile.modelName,
        vehicleType: carProfile.vehicleType
      });

      const fipeVal = carProfile.fipeValue || 0;
      const autoIpva = !ipvaManualEdited && fipeVal > 0
        ? calculateIpvaFromFipe(fipeVal, rule.aliquotaPct)
        : (carProfile.ipvaValue || 0);

      setCarProfile(prev => ({
        ...prev,
        ipvaStateUf: rule.uf,
        ipvaCustomRules: rule,
        ...(!ipvaManualEdited && fipeVal > 0 ? { ipvaValue: autoIpva, ipvaYear: ipvaSeason.targetYear } : {})
      }));
      if (!ipvaManualEdited && fipeVal > 0) {
        setIpvaInputStr(formatMoneyValue(autoIpva));
      }
    } catch (err: any) {
      setIpvaErrorMsg(err?.message || 'Não foi possível buscar as regras atuais da SEFAZ.');
    } finally {
      setIsFetchingIpva(false);
    }
  };

  const handleAutoFetchFipe = async (overrideModel?: string, overrideYear?: string) => {
    const modelToSearch = overrideModel !== undefined ? overrideModel : carProfile.modelName;
    const yearToSearch = overrideYear !== undefined ? overrideYear : carProfile.manufactureYear;

    if (!modelToSearch || modelToSearch.trim().length < 2) {
      setFipeStatusMessage({ text: 'Preencha a Marca ou Modelo do veículo para consultar a FIPE.', type: 'info' });
      return;
    }

    setIsFetchingFipe(true);
    setFipeStatusMessage({ text: 'Consultando API oficial FIPE...', type: 'info' });
    try {
      const res = await fetchFipeValue(modelToSearch, yearToSearch);
      if (res && res.value > 0) {
        setCarProfile(prev => ({ ...prev, fipeValue: res.value }));
        setFipeInputStr(formatMoneyValue(res.value));
        if (res.referenceYear && res.referenceMonthNum) {
          const syncedRefs = getFipeReferences(res.referenceYear, res.referenceMonthNum);
          setFipeReferences(syncedRefs);
          setSelectedFipeRefId(`${res.referenceYear}-${String(res.referenceMonthNum).padStart(2, '0')}`);
        }
        setFipeDetails({
          brandCode: res.brandCode,
          modelFullName: res.modelFullName,
          refMonth: res.referenceMonth,
          fipeCode: res.fipeCode
        });
        if (res.alternativeModels && res.alternativeModels.length > 1) {
          setFipeAlternatives(res.alternativeModels);
        } else {
          setFipeAlternatives([]);
        }
        setFipeStatusMessage({ 
          text: `✓ Cotação: ${formatBRL(res.value)} (${res.modelFullName})${res.referenceMonth ? ` • Ref: ${res.referenceMonth}` : ''}`, 
          type: 'success' 
        });
      } else {
        setFipeStatusMessage({ 
          text: `O modelo "${modelToSearch}" não foi localizado na base FIPE. Digite o valor manualmente.`, 
          type: 'error' 
        });
        setFipeAlternatives([]);
      }
    } catch (e) {
      console.warn('Erro ao consultar FIPE:', e);
      setFipeStatusMessage({ text: 'Não foi possível consultar a API FIPE no momento. Digite o valor diretamente abaixo.', type: 'error' });
    } finally {
      setIsFetchingFipe(false);
    }
  };

  const handleSelectAlternativeModel = async (brandCode: string, modelCode: string | number) => {
    setIsFetchingFipe(true);
    setFipeStatusMessage({ text: 'Atualizando cotação para o modelo selecionado...', type: 'info' });
    try {
      const res = await fetchFipePriceByCode(brandCode, modelCode, carProfile.manufactureYear, undefined, selectedFipeRefId);
      if (res && res.value > 0) {
        setCarProfile(prev => ({ ...prev, fipeValue: res.value }));
        setFipeInputStr(formatMoneyValue(res.value));
        if (!res.isRetroactive && res.referenceYear && res.referenceMonthNum) {
          const syncedRefs = getFipeReferences(res.referenceYear, res.referenceMonthNum);
          setFipeReferences(syncedRefs);
          setSelectedFipeRefId(`${res.referenceYear}-${String(res.referenceMonthNum).padStart(2, '0')}`);
        }
        setFipeDetails({
          brandCode: res.brandCode,
          modelFullName: res.modelFullName,
          refMonth: res.referenceMonth,
          fipeCode: res.fipeCode
        });
        setFipeStatusMessage({ 
          text: `✓ Cotação: ${formatBRL(res.value)} (${res.modelFullName})${res.referenceMonth ? ` • Ref: ${res.referenceMonth}` : ''}`, 
          type: 'success' 
        });
      }
    } catch (err) {
      console.warn('Erro ao selecionar modelo FIPE alternativo:', err);
    } finally {
      setIsFetchingFipe(false);
    }
  };

  const [fipeReferences, setFipeReferences] = useState<FipeReferenceOption[]>(() => getFipeReferences());
  const [selectedFipeRefId, setSelectedFipeRefId] = useState<string>(() => getFipeReferences()[0]?.id || '');

  useEffect(() => {
    const refs = getFipeReferences();
    setFipeReferences(refs);
    if (!selectedFipeRefId && refs[0]?.id) {
      setSelectedFipeRefId(refs[0].id);
    }
  }, []);

  const handleHistoricalFipeFetch = async (targetId: string) => {
    setSelectedFipeRefId(targetId);
    if (!targetId) {
      handleAutoFetchFipe();
      return;
    }

    const modelToSearch = carProfile.modelName;
    const yearToSearch = carProfile.manufactureYear;

    if (!modelToSearch || modelToSearch.trim().length < 2) {
      setFipeStatusMessage({ text: 'Preencha a Marca ou Modelo do veículo antes de buscar por mês retroativo.', type: 'info' });
      return;
    }

    setIsFetchingFipe(true);
    const refItem = fipeReferences.find(r => r.id === targetId);
    setFipeStatusMessage({ text: `Consultando cotação FIPE para ${refItem ? refItem.label : targetId}...`, type: 'info' });

    try {
      const res = await fetchFipeValue(modelToSearch, yearToSearch, targetId);
      if (res && res.value > 0) {
        setCarProfile(prev => ({ ...prev, fipeValue: res.value }));
        setFipeInputStr(formatMoneyValue(res.value));
        if (!res.isRetroactive && res.referenceYear && res.referenceMonthNum) {
          const syncedRefs = getFipeReferences(res.referenceYear, res.referenceMonthNum);
          setFipeReferences(syncedRefs);
          setSelectedFipeRefId(`${res.referenceYear}-${String(res.referenceMonthNum).padStart(2, '0')}`);
        }
        setFipeDetails({
          brandCode: res.brandCode,
          modelFullName: res.modelFullName,
          refMonth: res.referenceMonth,
          fipeCode: res.fipeCode
        });
        if (res.alternativeModels && res.alternativeModels.length > 1) {
          setFipeAlternatives(res.alternativeModels);
        } else {
          setFipeAlternatives([]);
        }
        setFipeStatusMessage({ 
          text: `✓ Cotação (${res.referenceMonth}): ${formatBRL(res.value)} (${res.modelFullName})`, 
          type: 'success' 
        });
      } else {
        setFipeStatusMessage({ 
          text: `Não foi encontrada cotação para "${modelToSearch}" no mês ${refItem ? refItem.label : targetId}.`, 
          type: 'error' 
        });
      }
    } catch (e) {
      console.warn('Erro ao consultar FIPE retroativa:', e);
      setFipeStatusMessage({ text: 'Erro ao consultar cotação FIPE retroativa.', type: 'error' });
    } finally {
      setIsFetchingFipe(false);
    }
  };

  useEffect(() => {
    if (isCarModalOpen) {
      setFipeInputStr(carProfile.fipeValue && carProfile.fipeValue > 0 ? formatMoneyValue(carProfile.fipeValue) : '');
      setFinancingInputStr(carProfile.financingBalance && carProfile.financingBalance > 0 ? formatMoneyValue(carProfile.financingBalance) : '');
      setFipeStatusMessage(null);
      setFipeAlternatives([]);
      setIpvaErrorMsg(null);
      setIpvaManualEdited(false);

      if (ipvaSeason.visible) {
        if (carProfile.ipvaYear === ipvaSeason.targetYear && carProfile.ipvaValue && carProfile.ipvaValue > 0) {
          setIpvaInputStr(formatMoneyValue(carProfile.ipvaValue));
        } else if (carProfile.fipeValue && carProfile.fipeValue > 0) {
          const calc = calculateIpvaFromFipe(carProfile.fipeValue, activeIpvaRule.aliquotaPct);
          setIpvaInputStr(formatMoneyValue(calc));
          setCarProfile(prev => ({ ...prev, ipvaValue: calc, ipvaYear: ipvaSeason.targetYear }));
        } else {
          setIpvaInputStr('');
        }
      }
      
      // Busca automática se tiver nome do carro e valor ainda não definido
      if (carProfile.modelName && carProfile.modelName.trim().length >= 2 && (!carProfile.fipeValue || carProfile.fipeValue === 0)) {
        handleAutoFetchFipe(carProfile.modelName, carProfile.manufactureYear);
      }
    }
  }, [isCarModalOpen]);

  // Mantém o IPVA sincronizado com o valor FIPE quando em Dezembro/Janeiro (se usuário não digitou valor manual próprio)
  useEffect(() => {
    if (!isCarModalOpen || !ipvaSeason.visible || ipvaManualEdited) return;
    const fipeVal = carProfile.fipeValue || 0;
    if (fipeVal > 0) {
      const calc = calculateIpvaFromFipe(fipeVal, activeIpvaRule.aliquotaPct);
      setIpvaInputStr(formatMoneyValue(calc));
      if (carProfile.ipvaValue !== calc || carProfile.ipvaYear !== ipvaSeason.targetYear) {
        setCarProfile(prev => ({ ...prev, ipvaValue: calc, ipvaYear: ipvaSeason.targetYear }));
      }
    }
  }, [carProfile.fipeValue, activeIpvaRule.aliquotaPct, ipvaSeason.visible, ipvaSeason.targetYear, ipvaManualEdited, isCarModalOpen]);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [helpActiveTab, setHelpActiveTab] = useState<'geral' | 'guia' | 'energia' | 'diaria' | 'kpis' | 'ia' | 'faq'>('geral');
  const [helpSearchQuery, setHelpSearchQuery] = useState('');

  const [isAddingFixed, setIsAddingFixed] = useState(false);
  const [editingFixedId, setEditingFixedId] = useState<string | null>(null);
  const [newFixedName, setNewFixedName] = useState('');
  const [newFixedStartDate, setNewFixedStartDate] = useState('');
  const [newFixedValue, setNewFixedValue] = useState('');
  const [newFixedInstallments, setNewFixedInstallments] = useState('');
  const [confirmingDeleteFixedId, setConfirmingDeleteFixedId] = useState<string | null>(null);
  const [confirmingDeleteLogDate, setConfirmingDeleteLogDate] = useState<string | null>(null);
  const [modalDeleteStage, setModalDeleteStage] = useState<number>(0);
  const [tableDeleteStage, setTableDeleteStage] = useState<{ date: string; stage: number } | null>(null);
  const [fixedDeleteStage, setFixedDeleteStage] = useState<{ id: string; stage: number } | null>(null);
  const [isControlPanelRetracted, setIsControlPanelRetracted] = useState(true);
  const [isKpisSectionOpen, setIsKpisSectionOpen] = useState(false);
  const [isProjectionSectionOpen, setIsProjectionSectionOpen] = useState(false);
  const [isEfficiencySectionOpen, setIsEfficiencySectionOpen] = useState(false);
  const [isCalendarSectionOpen, setIsCalendarSectionOpen] = useState(false);
  const [isAppShareSectionOpen, setIsAppShareSectionOpen] = useState(false);
  const [isFixedExpensesSectionOpen, setIsFixedExpensesSectionOpen] = useState(false);
  const [isChartSectionOpen, setIsChartSectionOpen] = useState(false);
  const [isHistorySectionOpen, setIsHistorySectionOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<'visao-geral' | 'entradas' | 'contas' | 'relatorios'>('visao-geral');

  const [isKpisModalOpen, setIsKpisModalOpen] = useState(false);
  const [isEfficiencyModalOpen, setIsEfficiencyModalOpen] = useState(false);
  const [isAppShareModalOpen, setIsAppShareModalOpen] = useState(false);
  const [isPermissionsModalOpen, setIsPermissionsModalOpen] = useState(() => {
    try {
      return localStorage.getItem('gkd_permissions_prompted_v2') !== 'true';
    } catch {
      return false;
    }
  });

  // Date / Agenda Picker Modal States (Day, Month, Year selector)
  const [isDatePickerModalOpen, setIsDatePickerModalOpen] = useState(false);
  const [datePickerYear, setDatePickerYear] = useState<number>(selectedYear);
  const [datePickerMonth, setDatePickerMonth] = useState<number>(selectedMonth);
  const [datePickerDay, setDatePickerDay] = useState<number>(() => {
    const today = new Date();
    return today.getDate();
  });

  const fixedExpenseFormRef = React.useRef<HTMLFormElement | null>(null);
  const fixedExpenseInputRef = React.useRef<HTMLInputElement | null>(null);
  const internalFileInputRef = useRef<HTMLInputElement>(null);
  const [internalBackupMessage, setInternalBackupMessage] = useState<string | null>(null);
  const [exportScope, setExportScope] = useState<'all' | 'year' | 'month' | 'week'>('all');
  const [isExportingBackup, setIsExportingBackup] = useState(false);

  // Executa o backup nativo com seletor de pasta (Storage Access Framework no Android)
  const handleInternalExport = async (scopeOverride?: 'all' | 'year' | 'month' | 'week') => {
    setIsExportingBackup(true);
    try {
      const scope = scopeOverride || exportScope;
      const now = new Date();
      const day = String(now.getDate()).padStart(2, '0');
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const year = now.getFullYear();
      const dateStr = `${day}-${month}-${year}`;
      const jsonFileName = `Backup_Controle_Diario_${dateStr}.json`;

      let filteredLogs = logs;
      let filteredFixedExpenses = fixedExpensesByMonth;

      if (scope === 'year') {
        filteredLogs = logs.filter(l => l.date.startsWith(`${selectedYear}-`));
        const filteredFixed: Record<string, any> = {};
        Object.keys(fixedExpensesByMonth).forEach(k => {
          if (k.startsWith(`${selectedYear}-`)) {
            filteredFixed[k] = fixedExpensesByMonth[k];
          }
        });
        filteredFixedExpenses = filteredFixed;
      } else if (scope === 'month') {
        const mKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
        filteredLogs = logs.filter(l => l.date.startsWith(mKey));
        filteredFixedExpenses = {
          [mKey]: fixedExpensesByMonth[mKey] || []
        };
      } else if (scope === 'week') {
        const todayStr = new Date().toISOString().slice(0, 10);
        const targetDate = logs.find(l => l.date === todayStr) ? new Date() : new Date(selectedYear, selectedMonth - 1, 15);
        const firstDayOfWeek = new Date(targetDate);
        firstDayOfWeek.setDate(targetDate.getDate() - targetDate.getDay());
        const lastDayOfWeek = new Date(firstDayOfWeek);
        lastDayOfWeek.setDate(firstDayOfWeek.getDate() + 6);

        const startStr = firstDayOfWeek.toISOString().slice(0, 10);
        const endStr = lastDayOfWeek.toISOString().slice(0, 10);

        filteredLogs = logs.filter(l => l.date >= startStr && l.date <= endStr);
        const mKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
        filteredFixedExpenses = {
          [mKey]: fixedExpensesByMonth[mKey] || []
        };
      }

      const allLocalStorageData: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) {
          const val = localStorage.getItem(key);
          if (val !== null) {
            allLocalStorageData[key] = val;
          }
        }
      }

      const backupData = {
        versaoBackup: '2.0',
        appName: 'GKD Controle Diário',
        exportScope: scope,
        exportDate: now.toISOString(),
        dailyLogs: filteredLogs,
        fixedExpensesByMonth: filteredFixedExpenses,
        carProfile,
        localStorageSnapshot: allLocalStorageData
      };

      const content = JSON.stringify(backupData, null, 2);
      const isCapacitorNative = Boolean((window as any)?.Capacitor?.isNativePlatform?.());

      // 1. APLICATIVO ANDROID (APK): Capacitor Filesystem + Share Plugin
      if (isCapacitorNative) {
        try {
          const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
          const { Share } = await import('@capacitor/share');

          const path = `${jsonFileName}`;
          
          await Filesystem.writeFile({
            path: path,
            data: content,
            directory: Directory.Documents,
            encoding: Encoding.UTF8,
          });

          const uri = await Filesystem.getUri({
            directory: Directory.Documents,
            path: path
          });

          await Share.share({
            title: 'Backup GKD Controle Diário',
            text: 'Aqui está o seu arquivo de backup do GKD Controle Diário.',
            url: uri.uri,
            dialogTitle: 'Salvar ou Compartilhar Backup',
          });

          setInternalBackupMessage(`Sucesso! Backup preparado para salvar/compartilhar:\n${jsonFileName}`);
          setTimeout(() => setInternalBackupMessage(null), 6000);
          return;
        } catch (nativeErr: any) {
          console.warn('Capacitor Filesystem nativo falhou:', nativeErr);
        }
      }

      // 2. NAVEGADOR COM SELETOR NATIVO DE PASTA (File System Access API)
      if (typeof window !== 'undefined' && 'showDirectoryPicker' in window) {
        try {
          const dirHandle = await (window as any).showDirectoryPicker({
            mode: 'readwrite',
            startIn: 'documents'
          });
          const fileHandle = await dirHandle.getFileHandle(jsonFileName, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(content);
          await writable.close();
          setInternalBackupMessage(`Sucesso! Backup salvo na pasta escolhida:\n${jsonFileName}`);
          setTimeout(() => setInternalBackupMessage(null), 6000);
          return;
        } catch (pickerErr: any) {
          if (pickerErr?.name === 'AbortError') {
            setInternalBackupMessage('Backup cancelado');
            setTimeout(() => setInternalBackupMessage(null), 4000);
            return;
          }
          console.warn('showDirectoryPicker falhou:', pickerErr);
        }
      }

      // 3. SELETOR DE ARQUIVO DO SISTEMA (showSaveFilePicker)
      if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
        try {
          const handle = await (window as any).showSaveFilePicker({
            suggestedName: jsonFileName,
            types: [{
              description: 'Arquivo de Backup JSON',
              accept: { 'application/json': ['.json'] }
            }]
          });
          const writable = await handle.createWritable();
          await writable.write(content);
          await writable.close();
          setInternalBackupMessage(`Sucesso! Backup salvo na pasta escolhida:\n${jsonFileName}`);
          setTimeout(() => setInternalBackupMessage(null), 6000);
          return;
        } catch (saveErr: any) {
          if (saveErr?.name === 'AbortError') {
            setInternalBackupMessage('Backup cancelado');
            setTimeout(() => setInternalBackupMessage(null), 4000);
            return;
          }
        }
      }

      // 4. FALLBACK NAVEGADOR PADRÃO (Download tradicional)
      const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', jsonFileName);
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }, 500);

      setInternalBackupMessage(`Download do backup iniciado:\n${jsonFileName}`);
      setTimeout(() => setInternalBackupMessage(null), 6000);
    } catch (e: any) {
      console.error('Falha no backup:', e);
      setInternalBackupMessage('Falha ao realizar o backup.');
      setTimeout(() => setInternalBackupMessage(null), 6000);
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleInternalImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      let text = '';
      const isZip = file.name.endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed';

      if (isZip) {
        const zip = new JSZip();
        const zipContent = await zip.loadAsync(file);
        const jsonFileName = Object.keys(zipContent.files).find(filename => filename.endsWith('.json') || !zipContent.files[filename].dir);
        if (jsonFileName) {
          text = await zipContent.files[jsonFileName].async('text');
        } else {
          throw new Error('Nenhum arquivo JSON encontrado no arquivo ZIP.');
        }
      } else {
        text = await file.text();
      }

      if (text.startsWith('PK\x03\x04') || text.startsWith('PK\x05\x06')) {
        const zip = new JSZip();
        const zipContent = await zip.loadAsync(file);
        const jsonFileName = Object.keys(zipContent.files).find(filename => filename.endsWith('.json') || !zipContent.files[filename].dir);
        if (jsonFileName) {
          text = await zipContent.files[jsonFileName].async('text');
        }
      }

      const parsed = JSON.parse(text);

      if (parsed && (Array.isArray(parsed.dailyLogs) || typeof parsed.fixedExpensesByMonth === 'object' || parsed.localStorageSnapshot || Array.isArray(parsed))) {
        if (parsed.localStorageSnapshot && typeof parsed.localStorageSnapshot === 'object') {
          for (const [k, v] of Object.entries(parsed.localStorageSnapshot)) {
            if (typeof v === 'string') {
              localStorage.setItem(k, v);
            }
          }
        }

        const importedLogs = Array.isArray(parsed) ? parsed : (parsed.dailyLogs || null);
        const importedFixed = parsed.fixedExpensesByMonth || null;
        const importedProfile = parsed.carProfile || null;

        if (importedLogs && Array.isArray(importedLogs) && importedLogs.length > 0) {
          setLogs(importedLogs);
          localStorage.setItem('driver_daily_tracker_logs_v_clean', JSON.stringify(importedLogs));
        }

        if (importedFixed && typeof importedFixed === 'object') {
          setFixedExpensesByMonth(importedFixed);
          localStorage.setItem('driver_fixed_expenses_v6_by_month', JSON.stringify(importedFixed));
        }

        if (importedProfile && typeof importedProfile === 'object' && importedProfile.modelName) {
          setCarProfile(importedProfile);
          localStorage.setItem('driver_car_profile_v2', JSON.stringify(importedProfile));
        }

        setInternalBackupMessage('Backup completo importado e restaurado com sucesso! Atualizando sistema...');
        setTimeout(() => setInternalBackupMessage(null), 6000);
        setIsHelpModalOpen(false);

        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } else {
        setInternalBackupMessage('Arquivo de backup inválido ou formato incompatível.');
        setTimeout(() => setInternalBackupMessage(null), 6000);
      }
    } catch (err: any) {
      console.error('Erro ao importar backup interno:', err);
      setInternalBackupMessage('Erro ao ler o arquivo de backup (formato incompatível).');
      setTimeout(() => setInternalBackupMessage(null), 6000);
    }
    if (e.target) e.target.value = '';
  };

  // Auto-hide bottom navigation dock during inputs / editing / modal filling
  const [isInputActive, setIsInputActive] = useState(false);
  const [isBottomDockCollapsed, setIsBottomDockCollapsed] = useState(false);

  // Monitor all open modals for scroll locking
  const isAnyModalOpen = useMemo(() => {
    return !!(
      isModalOpen || 
      isCarModalOpen || 
      isKpisModalOpen || 
      isEfficiencyModalOpen || 
      isAppShareModalOpen || 
      isExcelImportOpen || 
      isMultimodalAiOpen || 
      isAssistantOpen || 
      isDatePickerModalOpen || 
      isHelpModalOpen || 
      isProjectionModalOpen || 
      isConflictModalOpen || 
      isConfirmClearAllModalOpen || 
      isDeepSweepModalOpen
    );
  }, [
    isModalOpen, 
    isCarModalOpen, 
    isKpisModalOpen, 
    isEfficiencyModalOpen, 
    isAppShareModalOpen, 
    isExcelImportOpen, 
    isMultimodalAiOpen, 
    isAssistantOpen, 
    isDatePickerModalOpen, 
    isHelpModalOpen, 
    isProjectionModalOpen, 
    isConflictModalOpen, 
    isConfirmClearAllModalOpen, 
    isDeepSweepModalOpen
  ]);

  useEffect(() => {
    if (isAnyModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isAnyModalOpen]);

  // Gerenciamento do botão voltar nativo do Android (@capacitor/app)
  // Nunca fecha o app: volta para a tela inicial se estiver em outra aba ou com modal aberto; se já estiver na tela inicial, não faz nada.
  const handleHardwareBackRef = useRef<() => void>(() => {});
  handleHardwareBackRef.current = () => {
    // 1. Se houver algum modal aberto, fecha os modais e volta à tela inicial se necessário
    if (isAnyModalOpen) {
      setIsModalOpen(false);
      setIsCarModalOpen(false);
      setIsKpisModalOpen(false);
      setIsEfficiencyModalOpen(false);
      setIsAppShareModalOpen(false);
      setIsExcelImportOpen(false);
      setIsMultimodalAiOpen(false);
      setIsAssistantOpen(false);
      setIsDatePickerModalOpen(false);
      setIsHelpModalOpen(false);
      setIsProjectionModalOpen(false);
      setIsConflictModalOpen(false);
      setIsConfirmClearAllModalOpen(false);
      setIsDeepSweepModalOpen(false);
      setIsPermissionsModalOpen(false);
      if (activeTab !== 'visao-geral') {
        setActiveTab('visao-geral');
      }
      return;
    }

    // 2. Se estiver no formulário de adicionar despesa fixa na aba de contas
    if (isAddingFixed) {
      setIsAddingFixed(false);
      return;
    }

    // 3. Se estiver na visualização do ano completo, voltar para o mês na tela inicial
    if (isAllYear) {
      setIsAllYear(false);
      return;
    }

    // 4. Se estiver em qualquer outra aba que não seja a tela inicial ('visao-geral'), voltar para a tela inicial
    if (activeTab !== 'visao-geral') {
      setActiveTab('visao-geral');
      return;
    }

    // 5. Se já estiver na tela inicial ('visao-geral' sem modais abertos), não faz nada (nunca fecha o app)
  };

  useEffect(() => {
    let backListenerHandle: any = null;

    const setupBackListener = async () => {
      try {
        backListenerHandle = await CapApp.addListener('backButton', () => {
          handleHardwareBackRef.current();
        });
      } catch (err) {
        console.warn('Erro ao configurar listener do backButton do Capacitor:', err);
      }
    };

    setupBackListener();

    return () => {
      if (backListenerHandle && typeof backListenerHandle.remove === 'function') {
        backListenerHandle.remove();
      }
    };
  }, []);

  // Notificações Locais & Push - Inicialização Contínua
  useEffect(() => {
    const initNotifications = async () => {
      try {
        if (Capacitor.isNativePlatform()) {
          const granted = await requestNotificationPermission();
          if (granted) {
            setNotificationPermission('granted');
            await ensureNotificationChannels();
          } else {
            const status = await getNotificationPermissionStatus();
            setNotificationPermission(status);
          }
          return;
        }

        // Web / PWA
        const status = await getNotificationPermissionStatus();
        setNotificationPermission(status);
        if (status === 'prompt') {
          const granted = await requestNotificationPermission();
          if (granted) setNotificationPermission('granted');
        }
      } catch (err) {
        console.error('Erro ao inicializar notificações:', err);
      }
    };

    initNotifications();
  }, []);

  useEffect(() => {
    const handleFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) {
        setIsInputActive(true);
      }
    };
    const handleBlur = () => {
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || (active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA' && active.tagName !== 'SELECT')) {
          setIsInputActive(false);
        }
      }, 150);
    };
    window.addEventListener('focus', handleFocus, true);
    window.addEventListener('blur', handleBlur, true);
    return () => {
      window.removeEventListener('focus', handleFocus, true);
      window.removeEventListener('blur', handleBlur, true);
    };
  }, []);

  useEffect(() => {
    if ((window as any).isClearingAll) return;
    if (logs) {
      localStorage.setItem('driver_daily_tracker_logs_v_clean', JSON.stringify(logs));
    }
  }, [logs]);

  // Auto-heal missing energy costs and missing ride counts for days with activity
  useEffect(() => {
    if (!logs || logs.length === 0) return;
    const isEletrico = carProfile.vehicleType === 'eletrico';
    const valKwh = carProfile.kwhCostRate || (isEletrico ? 1.05 : 5.80);
    const capBat = carProfile.batteryCapacityKwh || (isEletrico ? 53.6 : 50);
    const estAutonomy = carProfile.estimatedAutonomyKm || (isEletrico ? 300 : 450);

    const needsEnergyRepair = logs.some(l => (l.kmRodado || 0) > 0 && (!l.custoEnergia || l.custoEnergia <= 0));
    const needsRidesRepair = logs.some(l => 
      ((l.app99?.earnings || 0) > 0 && (!l.app99?.rides || l.app99.rides <= 0)) ||
      ((l.appUber?.earnings || 0) > 0 && (!l.appUber?.rides || l.appUber.rides <= 0)) ||
      ((l.appParticular?.earnings || 0) > 0 && (!l.appParticular?.rides || l.appParticular.rides <= 0))
    );
    const needsPhantomPartRepair = logs.some(l => 
      ((l.appParticular?.earnings || 0) <= 0 && (l.appParticular?.rides || 0) > 0)
    );

    if (!needsEnergyRepair && !needsRidesRepair && !needsPhantomPartRepair) return;

    setLogs(prev => prev.map(l => {
      let updated = { ...l };
      let changed = false;

      // 1. Calculate missing battery/fuel energy cost
      if ((updated.kmRodado || 0) > 0 && (!updated.custoEnergia || updated.custoEnergia <= 0)) {
        let consumedPercent = 0;
        if (updated.sobrouBateria !== null && updated.sobrouBateria !== undefined && updated.sobrouBateria >= 0 && updated.sobrouBateria <= 100) {
          consumedPercent = 100 - updated.sobrouBateria;
        } else {
          consumedPercent = Math.min(95, ((updated.kmRodado || 0) / estAutonomy) * 100);
        }
        const energyConsumed = (consumedPercent / 100) * capBat;
        const calculatedCusto = parseFloat((energyConsumed * valKwh).toFixed(2));
        if (calculatedCusto > 0) {
          updated.custoEnergia = calculatedCusto;
          changed = true;
        }
      }

      // 2. Clear phantom particular rides (when earnings is 0) and reassign to Uber/99 if they had no rides
      const ePart = updated.appParticular?.earnings || 0;
      const rPart = updated.appParticular?.rides || 0;
      if (ePart <= 0 && rPart > 0) {
        const orphanR = rPart;
        updated.appParticular = {
          ...updated.appParticular,
          rides: 0,
          earnings: 0
        };
        changed = true;

        const uR = updated.appUber?.rides || 0;
        const nR = updated.app99?.rides || 0;
        const uE = updated.appUber?.earnings || 0;
        const nE = updated.app99?.earnings || 0;
        if (uR <= 0 && nR <= 0) {
          if (uE > 0 && nE <= 0) {
            updated.appUber = { ...updated.appUber, rides: orphanR };
          } else if (nE > 0 && uE <= 0) {
            updated.app99 = { ...updated.app99, rides: orphanR };
          } else if (uE > 0 && nE > 0) {
            const totE = uE + nE;
            const uShare = Math.max(1, Math.round((uE / totE) * orphanR));
            updated.appUber = { ...updated.appUber, rides: uShare };
            updated.app99 = { ...updated.app99, rides: Math.max(1, orphanR - uShare) };
          }
        }
      }

      // 3. Calculate missing ride counts from earnings
      const e99 = updated.app99?.earnings || 0;
      const r99 = updated.app99?.rides || 0;
      if (e99 > 0 && r99 <= 0) {
        updated.app99 = {
          ...updated.app99,
          rides: Math.max(1, Math.round(e99 / 22))
        };
        changed = true;
      }

      const eUber = updated.appUber?.earnings || 0;
      const rUber = updated.appUber?.rides || 0;
      if (eUber > 0 && rUber <= 0) {
        updated.appUber = {
          ...updated.appUber,
          rides: Math.max(1, Math.round(eUber / 23))
        };
        changed = true;
      }

      if (ePart > 0 && rPart <= 0) {
        updated.appParticular = {
          ...updated.appParticular,
          rides: Math.max(1, Math.round(ePart / 35))
        };
        changed = true;
      }

      return changed ? updated : l;
    }));
  }, [carProfile.vehicleType, carProfile.kwhCostRate, carProfile.batteryCapacityKwh, carProfile.estimatedAutonomyKm, logs]);

  useEffect(() => {
    if ((window as any).isClearingAll) return;
    localStorage.setItem('driver_car_profile_v2', JSON.stringify(carProfile));
  }, [carProfile]);

  useEffect(() => {
    const currentKm = Math.round(carProfile.currentKm || 0);
    if (currentKm <= 0) return;

    let targetKm = 0;
    if (carProfile.nextMaintenanceKm) {
      const targetKmStr = String(carProfile.nextMaintenanceKm).replace(/\D/g, '');
      if (targetKmStr) targetKm = parseInt(targetKmStr, 10);
    }

    // Se Próxima Revisão não estiver preenchida mas houver Intervalo (KM), calcula o próximo marco preventivo
    if ((isNaN(targetKm) || targetKm <= 0) && (carProfile.maintenanceIntervalKm || 0) > 0) {
      const interval = carProfile.maintenanceIntervalKm!;
      targetKm = Math.ceil(currentKm / interval) * interval;
      if (targetKm === 0) targetKm = interval;
    }

    if (isNaN(targetKm) || targetKm <= 0) return;

    const kmRemaining = targetKm - currentKm;
    const threshold = (carProfile.maintenanceAlertThresholdKm && carProfile.maintenanceAlertThresholdKm > 0)
      ? carProfile.maintenanceAlertThresholdKm
      : 2000;

    if (kmRemaining <= threshold) {
      const criticalThreshold = Math.max(300, Math.round(threshold * 0.5));
      let type: '2k' | '1k' = '2k';
      if (kmRemaining <= criticalThreshold) type = '1k';

      const levelKey = kmRemaining <= 0 ? 'overdue' : type;
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const expectedKey = `${todayStr}_${targetKm}_${levelKey}`;

      // 1. Dispara Push Notification nativa / Web quando próximo da manutenção ou correções preventivas
      const lastPushKey = localStorage.getItem('gkd_maintenance_push_key');
      if (notificationsEnabled && lastPushKey !== expectedKey) {
        localStorage.setItem('gkd_maintenance_push_key', expectedKey);

        const vehicleLabel = carProfile.modelName ? `${carProfile.modelName}${carProfile.licensePlate ? ` (${carProfile.licensePlate})` : ''}` : 'Seu veículo';
        const isOverdue = kmRemaining <= 0;
        const absKm = Math.abs(kmRemaining).toLocaleString('pt-BR');
        const currentKmFmt = currentKm.toLocaleString('pt-BR');
        const targetKmFmt = targetKm.toLocaleString('pt-BR');

        const title = isOverdue
          ? `🚨 Revisão & Preventivas Atrasadas! (+${absKm} km)`
          : levelKey === '1k'
          ? `⚠️ Urgente: ${absKm} km p/ Manutenção & Preventivas!`
          : `🔧 Alerta Preventivo: ${absKm} km p/ Manutenção`;

        const shortBody = isOverdue
          ? `${vehicleLabel}: Passou ${absKm} km do alvo (${targetKmFmt} km). Faça revisão e correções preventivas.`
          : `${vehicleLabel}: Faltam ${absKm} km (Atual: ${currentKmFmt} km • Alvo: ${targetKmFmt} km).`;

        const preventiveLines = [
          title,
          `🚘 Veículo: ${vehicleLabel}`,
          `📍 Odômetro Atual: ${currentKmFmt} km | Alvo: ${targetKmFmt} km`,
          isOverdue
            ? `⏰ Status: ${absKm} km acima do prazo de revisão`
            : `📏 Distância restante: ${absKm} km`,
          `🛠️ Correções Preventivas: Freios, pneus, suspensão, fluidos, filtros e alinhamento.`
        ];

        sendAppNotification(title, {
          id: 9001,
          channelId: 'manutencao',
          tag: 'gkd-manutencao-preventiva',
          summaryText: 'Manutenção & Preventivas',
          body: shortBody,
          largeBody: preventiveLines.join('\n'),
          inboxList: preventiveLines
        });
      }

      // 2. Exibe modal de alerta no app se ainda não marcado como ciente neste nível hoje
      const lastAlertDate = localStorage.getItem('gkd_maintenance_alert_date');
      if (lastAlertDate !== expectedKey && lastAlertDate !== todayStr) {
        setMaintenanceAlert({ show: true, type, remaining: kmRemaining, currentKm, targetKm });
      }
    }
  }, [carProfile.currentKm, carProfile.nextMaintenanceKm, carProfile.maintenanceIntervalKm, carProfile.maintenanceAlertThresholdKm, carProfile.modelName, carProfile.licensePlate, notificationsEnabled]);

  // Monitoramento de Pneus: Push Ativo por Posição (4 rodas) + Rodízio
  useEffect(() => {
    const currentKm = Math.round(carProfile.currentKm || 0);
    if (currentKm <= 0) return;

    const tireClassKey: TireClassType = carProfile.tireClass || 'intermediario';
    const classMeta = TIRE_CLASS_INFO[tireClassKey];
    const installKm = Math.round(carProfile.tireInstallKm || 0);
    const changeAlertKm = (carProfile.tireChangeAlertKm && carProfile.tireChangeAlertKm > 0) ? carProfile.tireChangeAlertKm : 3000;

    const slots = resolveTireSlots(carProfile);
    const roadPositions: Exclude<TirePositionKey, 'spare'>[] = ['fl', 'fr', 'rl', 'rr'];
    const urgentSlots = roadPositions
      .map(pos => ({
        pos,
        slot: slots[pos],
        stats: computeTireStats(slots[pos], pos, currentKm, changeAlertKm)
      }))
      .filter(item => item.stats.isConfigured && item.stats.remainingKm <= changeAlertKm)
      .sort((a, b) => a.stats.remainingKm - b.stats.remainingKm);

    const lastRotationBase = Math.round(carProfile.tireLastRotationKm || installKm || 0);
    const rotationIntervalKm = Math.round(carProfile.tireRotationIntervalKm || 10000);
    const rotationAlertKm = (carProfile.tireRotationAlertKm && carProfile.tireRotationAlertKm > 0) ? carProfile.tireRotationAlertKm : 1000;

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const vehicleLabel = carProfile.modelName
      ? `${carProfile.modelName}${carProfile.licensePlate ? ` (${carProfile.licensePlate})` : ''}`
      : 'Seu veículo';

    let pendingModal: {
      show: boolean;
      kind: 'replacement' | 'rotation';
      remaining: number;
      currentKm: number;
      targetKm: number;
      tireClassLabel: string;
      affectedSlots?: TirePositionKey[];
      affectedLabel?: string;
    } | null = null;

    // 1. Lembrete & Push de Troca de Pneus (verifica cada um dos 4 pneus montados)
    if (urgentSlots.length > 0) {
      const worst = urgentSlots[0];
      const worstMeta = TIRE_CLASS_INFO[worst.slot.tireClass];
      const kmToChange = worst.stats.remainingKm;
      const targetChangeKm = worst.stats.targetKm;
      const affectedSlots = urgentSlots.map(u => u.pos);
      const affectedLabel =
        urgentSlots.length === 4
          ? 'Todos os 4 pneus'
          : urgentSlots.map(u => TIRE_POSITION_META[u.pos].short).join(', ');
      const brandNote = worst.slot.brand?.trim() ? ` • ${worst.slot.brand.trim()}` : '';

      const level = kmToChange <= 0 ? 'overdue' : kmToChange <= Math.round(changeAlertKm * 0.5) ? 'urgent' : 'warn';
      const pushKey = `${todayStr}_${targetChangeKm}_${affectedSlots.join('-')}_${level}`;
      const lastPush = localStorage.getItem('gkd_tire_change_push_key');

      if (notificationsEnabled && lastPush !== pushKey) {
        localStorage.setItem('gkd_tire_change_push_key', pushKey);
        const absKm = Math.abs(kmToChange).toLocaleString('pt-BR');
        const title = kmToChange <= 0
          ? `🚨 Troca de Pneu Vencida! (${affectedLabel})`
          : `🛞 Troca de Pneu em ${absKm} km! (${affectedLabel})`;
        const shortBody = kmToChange <= 0
          ? `${vehicleLabel}: ${affectedLabel} (${worstMeta.shortLabel}) passaram ${absKm} km da vida útil.`
          : `${vehicleLabel}: Faltam ${absKm} km para troca (${affectedLabel} • ${worstMeta.shortLabel}).`;
        const lines = [
          title,
          `🚘 Veículo: ${vehicleLabel}`,
          `📍 Pneu(s): ${affectedLabel}${brandNote}`,
          `🛞 Classe: ${worstMeta.label} (${worstMeta.rangeLabel})`,
          `⏱️ Odômetro: ${currentKm.toLocaleString('pt-BR')} km | Alvo Troca: ${targetChangeKm.toLocaleString('pt-BR')} km`,
          `🛠️ Verifique sulcos (TWI), calibragem, bolhas e alinhamento/balanceamento.`
        ];
        sendAppNotification(title, {
          id: 9003,
          channelId: 'manutencao',
          tag: 'gkd-pneu-troca',
          summaryText: 'Troca de Pneus',
          body: shortBody,
          largeBody: lines.join('\n'),
          inboxList: lines
        });
      }

      const lastAlert = localStorage.getItem('gkd_tire_change_alert_date');
      if (lastAlert !== pushKey) {
        pendingModal = {
          show: true,
          kind: 'replacement',
          remaining: kmToChange,
          currentKm,
          targetKm: targetChangeKm,
          tireClassLabel: `${worstMeta.label} (${worstMeta.rangeLabel})`,
          affectedSlots,
          affectedLabel
        };
      }
    }

    // 2. Lembrete & Push de Rodízio de Pneus
    if (lastRotationBase > 0 && rotationIntervalKm > 0) {
      const targetRotationKm = lastRotationBase + rotationIntervalKm;
      const kmToRotation = targetRotationKm - currentKm;
      if (kmToRotation <= rotationAlertKm) {
        const level = kmToRotation <= 0 ? 'overdue' : 'warn';
        const pushKey = `${todayStr}_${targetRotationKm}_${level}`;
        const lastPush = localStorage.getItem('gkd_tire_rotation_push_key');

        if (notificationsEnabled && lastPush !== pushKey) {
          localStorage.setItem('gkd_tire_rotation_push_key', pushKey);
          const absKm = Math.abs(kmToRotation).toLocaleString('pt-BR');
          const title = kmToRotation <= 0
            ? `🔄 Rodízio de Pneus Atrasado! (+${absKm} km)`
            : `🔄 Lembrete: Rodízio de Pneus em ${absKm} km!`;
          const shortBody = kmToRotation <= 0
            ? `${vehicleLabel}: Rodízio atrasado em ${absKm} km (Alvo: ${targetRotationKm.toLocaleString('pt-BR')} km).`
            : `${vehicleLabel}: Faltam ${absKm} km para realizar o rodízio (Alvo: ${targetRotationKm.toLocaleString('pt-BR')} km).`;
          const lines = [
            title,
            `🚘 Veículo: ${vehicleLabel}`,
            `📍 Odômetro: ${currentKm.toLocaleString('pt-BR')} km | Alvo Rodízio: ${targetRotationKm.toLocaleString('pt-BR')} km`,
            `🔁 Último rodízio: ${lastRotationBase.toLocaleString('pt-BR')} km (Intervalo: ${rotationIntervalKm.toLocaleString('pt-BR')} km)`,
            `🛠️ Faça rodízio + balanceamento/alinhamento para prolongar a vida útil.`
          ];
          sendAppNotification(title, {
            id: 9004,
            channelId: 'manutencao',
            tag: 'gkd-pneu-rodizio',
            summaryText: 'Rodízio de Pneus',
            body: shortBody,
            largeBody: lines.join('\n'),
            inboxList: lines
          });
        }

        const lastAlert = localStorage.getItem('gkd_tire_rotation_alert_date');
        if (!pendingModal && lastAlert !== pushKey) {
          pendingModal = {
            show: true,
            kind: 'rotation',
            remaining: kmToRotation,
            currentKm,
            targetKm: targetRotationKm,
            tireClassLabel: `${classMeta.label} (${classMeta.rangeLabel})`
          };
        }
      }
    }

    if (pendingModal) {
      setTireAlert(pendingModal);
    }
  }, [
    carProfile.currentKm,
    carProfile.tireClass,
    carProfile.tireModel,
    carProfile.tireInstallKm,
    carProfile.tireLifespanKm,
    carProfile.tireChangeAlertKm,
    carProfile.tireLastRotationKm,
    carProfile.tireRotationIntervalKm,
    carProfile.tireRotationAlertKm,
    carProfile.tires,
    carProfile.modelName,
    carProfile.licensePlate,
    notificationsEnabled
  ]);

  useEffect(() => {
    if ((window as any).isClearingAll) return;
    const sanitized = sanitizeFixedExpensesMap(fixedExpensesByMonth);
    localStorage.setItem('driver_fixed_expenses_v6_by_month', JSON.stringify(sanitized));
  }, [fixedExpensesByMonth]);

  useEffect(() => {
    if ((window as any).isClearingAll) return;
    if (logs && logs.length > 0) {
      try {
        localStorage.setItem('driver_daily_tracker_logs_v_clean', JSON.stringify(logs));
      } catch (e) {
        console.error('Erro ao salvar logs no localStorage:', e);
      }
    }
  }, [logs]);

  // Keep carProfile.monthlyCarExpense synchronized with fixedExpensesByMonth of the selected month
  useEffect(() => {
    if ((window as any).isClearingAll) return;
    const mKeyPadded = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
    const mKeyUnpadded = `${selectedYear}-${selectedMonth}`;
    const monthExpenses = (fixedExpensesByMonth[mKeyPadded] || fixedExpensesByMonth[mKeyUnpadded] || []).filter(exp => {
      const norm = normalizeExpenseName(exp.name);
      if (norm.includes('financiamento')) {
        if (selectedYear < 2024 || (selectedYear === 2024 && selectedMonth < 10)) return false;
      }
      return true;
    });
    const monthFixedSum = Math.round(monthExpenses.reduce((sum, item) => sum + (item.value || 0), 0) * 100) / 100;
    if (monthFixedSum > 0 && Math.abs((carProfile.monthlyCarExpense || 0) - monthFixedSum) > 0.01) {
      setCarProfile(prev => ({
        ...prev,
        monthlyCarExpense: monthFixedSum
      }));
    }
  }, [fixedExpensesByMonth, selectedYear, selectedMonth, carProfile.monthlyCarExpense]);

  // Auto-recalculate diariaCarro and isDayOff across all months automatically based on total monthly fixed expenses and working days
  useEffect(() => {
    if (!logs || logs.length === 0) return;
    if ((window as any).isClearingAll) return;

    const recalculated = recalculateAllMonthsRates(logs, fixedExpensesByMonth, carProfile);
    
    let changed = false;
    if (recalculated.length !== logs.length) {
      changed = true;
    } else {
      for (let i = 0; i < logs.length; i++) {
        if (
          Math.abs((recalculated[i].diariaCarro || 0) - (logs[i].diariaCarro || 0)) > 0.01 ||
          Boolean(recalculated[i].isDayOff) !== Boolean(logs[i].isDayOff)
        ) {
          changed = true;
          break;
        }
      }
    }

    if (changed) {
      setLogs(recalculated);
    }
  }, [fixedExpensesByMonth, carProfile.monthlyCarExpense, carProfile.customWorkDays, logs.map(l => `${l.date}:${l.isDayOff}`).join(',')]);

  // Auto-propagation of fixed expenses when a new month is visited
  useEffect(() => {
    const currentKeyPadded = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
    const currentKeyUnpadded = `${selectedYear}-${selectedMonth}`;
    const currentExpenses = fixedExpensesByMonth[currentKeyPadded] || fixedExpensesByMonth[currentKeyUnpadded];

    // Only auto-propagate if the month is strictly undefined (never visited/initialized)
    if (!currentExpenses || currentExpenses.length === 0) {
      let foundPrevExpenses: FixedExpense[] = [];
      let foundDistance = 0;
      
      for (let d = 1; d <= 12; d++) {
        // Check past month
        let pastMonth = selectedMonth - d;
        let pastYear = selectedYear;
        while (pastMonth <= 0) {
          pastMonth += 12;
          pastYear -= 1;
        }
        const checkKeyPadded = `${pastYear}-${String(pastMonth).padStart(2, '0')}`;
        const checkKeyUnpadded = `${pastYear}-${pastMonth}`;
        
        let exps = fixedExpensesByMonth[checkKeyPadded] || fixedExpensesByMonth[checkKeyUnpadded];
        if (exps && exps.length > 0) {
          foundPrevExpenses = exps;
          foundDistance = d;
          break;
        }

        // Check future month
        let futureMonth = selectedMonth + d;
        let futureYear = selectedYear;
        while (futureMonth > 12) {
          futureMonth -= 12;
          futureYear += 1;
        }
        const futureKeyPadded = `${futureYear}-${String(futureMonth).padStart(2, '0')}`;
        const futureKeyUnpadded = `${futureYear}-${futureMonth}`;
        
        exps = fixedExpensesByMonth[futureKeyPadded] || fixedExpensesByMonth[futureKeyUnpadded];
        if (exps && exps.length > 0) {
          foundPrevExpenses = exps;
          foundDistance = -d; // Negative distance to decrement installments
          break;
        }
      }
      
      if (foundPrevExpenses.length > 0) {
        const monthExpenses: FixedExpense[] = [];
        foundPrevExpenses.forEach(exp => {
          const norm = normalizeExpenseName(exp.name);
          // Financiamento iniciou estritamente em Outubro de 2024 (2024-10) com a parcela 01/60.
          // Em meses anteriores, ele não deve ser propagado!
          if (norm.includes('financiamento') && (selectedYear < 2024 || (selectedYear === 2024 && selectedMonth < 10))) {
            return;
          }

          const baseId = exp.id.replace(/^(auto-\d{4}-\d{1,2}-|rep-\d{1,2}-)+/, '');
          
          if (!exp.installments) {
            monthExpenses.push({ ...exp, id: `auto-${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${baseId}` });
          } else {
            const nextInstallmentStr = incrementInstallment(exp.installments, foundDistance);
            if (nextInstallmentStr) {
              monthExpenses.push({
                ...exp,
                id: `auto-${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${baseId}`,
                installments: nextInstallmentStr
              });
            }
          }
        });

        setFixedExpensesByMonth(prev => ({
          ...prev,
          [currentKeyPadded]: monthExpenses
        }));

        // Recalculate daily rates for the current month logs
        const totalCost = monthExpenses.reduce((acc, curr) => acc + (curr.value || 0), 0);
        const customDays = carProfile.customWorkDays?.[currentKeyPadded] || carProfile.customWorkDays?.[currentKeyUnpadded] || [];
        const { dailyRate } = getMonthWorkDaysAndRate(selectedYear, selectedMonth, totalCost, customDays);

        setLogs(prevLogs => prevLogs.map(log => {
          const [y, m, d] = log.date.split('-').map(Number);
          if (y === selectedYear && m === selectedMonth) {
            const dayOfWeek = new Date(y, m - 1, d).getDay();
            let resolvedDailyRate = dailyRate;
            let isOff = false;

            if (customDays && customDays.length > 0) {
              isOff = !customDays.includes(d);
              resolvedDailyRate = isOff ? 0 : dailyRate;
            } else {
              isOff = dayOfWeek === 0;
              resolvedDailyRate = isOff ? 0 : dailyRate;
            }

            return { 
              ...log, 
              diariaCarro: resolvedDailyRate,
              isDayOff: isOff
            };
          }
          return log;
        }));
      } else {
        // Mark as initialized with empty array if nothing found
        setFixedExpensesByMonth(prev => ({
          ...prev,
          [currentKeyPadded]: []
        }));
      }
    }
  }, [selectedMonth, selectedYear]); // Removed fixedExpensesByMonth from dependencies to prevent loop

  const handleApplyExtractedFixedExpenses = (
    month: number, 
    year: number, 
    expenses: { id: string; name: string; value: number; installments?: string }[],
    mode: 'replace' | 'append' = 'replace'
  ) => {
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const cleanExpenses = expenses.map((e, idx) => ({
      id: e.id || `fe-${Date.now()}-${idx}`,
      name: e.name,
      value: typeof e.value === 'number' ? e.value : parseFloat(String(e.value)) || 0,
      installments: e.installments
    }));

    let ignoredCount = 0;
    let addedCount = 0;

    setFixedExpensesByMonth(prev => {
      const existingForMonth = prev[monthKey] || [];
      let finalExpenses: FixedExpense[] = [];

      if (mode === 'replace') {
        const uniqueList: FixedExpense[] = [];
        cleanExpenses.forEach(item => {
          const norm = normalizeExpenseName(item.name);
          if (!uniqueList.some(e => normalizeExpenseName(e.name) === norm)) {
            uniqueList.push(item);
            addedCount++;
          } else {
            ignoredCount++;
          }
        });
        finalExpenses = uniqueList;
      } else {
        // Se já tiver no mês, desconsidere o novo lançamento
        finalExpenses = [...existingForMonth];
        cleanExpenses.forEach(item => {
          const norm = normalizeExpenseName(item.name);
          const alreadyExists = finalExpenses.some(e => normalizeExpenseName(e.name) === norm);
          if (alreadyExists) {
            ignoredCount++;
          } else {
            finalExpenses.push(item);
            addedCount++;
          }
        });
      }

      const total = finalExpenses.reduce((acc, curr) => acc + (curr.value || 0), 0);

      setTimeout(() => {
        if (month === selectedMonth && year === selectedYear) {
          setCarProfile(p => ({
            ...p,
            monthlyCarExpense: total
          }));

          const customDays = carProfile.customWorkDays?.[monthKey] || [];
          const { dailyRate } = getMonthWorkDaysAndRate(year, month, total, customDays);

          setLogs(prevLogs => prevLogs.map(log => {
            const [ly, lm, ld] = log.date.split('-').map(Number);
            if (ly === year && lm === month) {
              const dayOfWeek = new Date(ly, lm - 1, ld).getDay();
              let resolvedDailyRate = dailyRate;
              let isOff = false;

              if (customDays && customDays.length > 0) {
                isOff = !customDays.includes(ld);
                resolvedDailyRate = isOff ? 0 : dailyRate;
              } else {
                isOff = dayOfWeek === 0;
                resolvedDailyRate = isOff ? 0 : dailyRate;
              }

              return { 
                ...log, 
                diariaCarro: resolvedDailyRate,
                isDayOff: isOff
              };
            }
            return log;
          }));
        }

        let feedbackMsg = `${addedCount} despesa(s) fixa(s) salva(s) em ${MONTH_NAMES[month - 1]}.`;
        if (ignoredCount > 0) {
          feedbackMsg += ` ${ignoredCount} despesa(s) já existente(s) no mês foram desconsideradas.`;
        }
        setSweepNotification(feedbackMsg);
        setTimeout(() => setSweepNotification(null), 5000);
      }, 0);

      return {
        ...prev,
        [monthKey]: finalExpenses
      };
    });
  };

  const handleSaveFixedExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFixedName || !newFixedValue) return;
    const val = parseNum(newFixedValue);
    if (isNaN(val) || val <= 0) return;

    const oldExpense = editingFixedId ? fixedExpenses.find(i => i.id === editingFixedId) : null;
    const oldNameNorm = oldExpense ? normalizeExpenseName(oldExpense.name) : '';
    const newNameNorm = normalizeExpenseName(newFixedName);

    setFixedExpensesByMonth(prev => {
      const next = { ...prev };
      const allMonthKeys = new Set([...Object.keys(prev), currentMonthKey]);

      allMonthKeys.forEach(mKey => {
        const [yStr, mStr] = mKey.split('-');
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10);
        if (isNaN(y) || isNaN(m)) return;

        // Past months unchanged
        const isPast = y < selectedYear || (y === selectedYear && m < selectedMonth);
        if (isPast) return;

        let monthList = [...(next[mKey] || [])];
        const monthOffset = (y - selectedYear) * 12 + (m - selectedMonth);

        const calculatedInstallments = monthOffset === 0 
          ? (newFixedInstallments.trim() || undefined)
          : incrementInstallment(newFixedInstallments.trim(), monthOffset);

        if (editingFixedId) {
          const idx = monthList.findIndex(item => item.id === editingFixedId || normalizeExpenseName(item.name) === oldNameNorm);
          if (idx !== -1) {
            if (calculatedInstallments === undefined && newFixedInstallments.trim() !== '' && parseInstallmentInfo(newFixedInstallments)) {
              // Installment limit reached for this future month -> remove
              monthList.splice(idx, 1);
            } else {
              monthList[idx] = {
                ...monthList[idx],
                name: newFixedName,
                value: val,
                installments: calculatedInstallments,
                startDate: newFixedStartDate.trim() || undefined
              };
            }
          } else if (y > selectedYear || (y === selectedYear && m > selectedMonth)) {
            const alreadyExists = monthList.some(item => normalizeExpenseName(item.name) === newNameNorm);
            if (!alreadyExists) {
              if (calculatedInstallments !== undefined || !newFixedInstallments.trim() || !parseInstallmentInfo(newFixedInstallments)) {
                monthList.push({
                  id: `fe-${y}-${m}-${Date.now()}`,
                  name: newFixedName,
                  value: val,
                  installments: calculatedInstallments,
                  startDate: newFixedStartDate.trim() || undefined
                });
              }
            }
          }
        } else {
          const alreadyExists = monthList.some(item => normalizeExpenseName(item.name) === newNameNorm);
          if (!alreadyExists) {
            if (calculatedInstallments !== undefined || !newFixedInstallments.trim() || !parseInstallmentInfo(newFixedInstallments)) {
              monthList.push({
                id: `fe-${y}-${m}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
                name: newFixedName,
                value: val,
                installments: calculatedInstallments,
                startDate: newFixedStartDate.trim() || undefined
              });
            }
          }
        }

        next[mKey] = monthList;
      });

      return next;
    });

    setTimeout(() => {
      const currentList = fixedExpensesByMonth[currentMonthKey] || [];
      const total = currentList.reduce((acc, curr) => acc + (curr.value || 0), 0);
      setCarProfile(p => ({ ...p, monthlyCarExpense: total }));
      
      const customDays = carProfile.customWorkDays?.[currentMonthKey] || [];
      const { dailyRate } = getMonthWorkDaysAndRate(selectedYear, selectedMonth, total, customDays);
      setLogs(prevLogs => prevLogs.map(log => {
        const [ly, lm, ld] = log.date.split('-').map(Number);
        if (ly === selectedYear && lm === selectedMonth) {
          const dayOfWeek = new Date(ly, lm - 1, ld).getDay();
          const isOff = customDays.length > 0 ? !customDays.includes(ld) : dayOfWeek === 0;
          return {
            ...log,
            diariaCarro: isOff ? 0 : dailyRate,
            isDayOff: isOff
          };
        }
        return log;
      }));
    }, 0);

    setNewFixedName('');
    setNewFixedValue('');
    setNewFixedInstallments('');
    setNewFixedStartDate('');
    setEditingFixedId(null);
    setIsAddingFixed(false);
    setSweepNotification(editingFixedId ? `Despesa "${newFixedName}" atualizada para este e futuros meses!` : `Despesa "${newFixedName}" adicionada com sucesso!`);
    setTimeout(() => setSweepNotification(null), 4000);
  };

  const handleStartEditFixedExpense = (item: FixedExpense) => {
    setEditingFixedId(item.id);
    setNewFixedName(item.name);
    setNewFixedValue(item.value > 0 ? formatMoneyValue(item.value) : '');
    setNewFixedInstallments(item.installments || '');
    setNewFixedStartDate(item.startDate || '');
    setIsAddingFixed(true);
    setTimeout(() => {
      fixedExpenseFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      fixedExpenseInputRef.current?.focus();
    }, 80);
  };

  const handleCancelFixedExpenseForm = () => {
    setIsAddingFixed(false);
    setEditingFixedId(null);
    setNewFixedName('');
    setNewFixedValue('');
    setNewFixedInstallments('');
    setNewFixedStartDate('');
  };

  const handleDeleteFixedExpense = (id: string) => {
    const itemToDelete = fixedExpenses.find(i => i.id === id);
    const deleteNameNorm = itemToDelete ? normalizeExpenseName(itemToDelete.name) : '';

    setFixedExpensesByMonth(prev => {
      const next = { ...prev };
      const allMonthKeys = new Set([...Object.keys(prev), currentMonthKey]);

      allMonthKeys.forEach(mKey => {
        const [yStr, mStr] = mKey.split('-');
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10);
        if (isNaN(y) || isNaN(m)) return;

        // Past months unchanged
        const isPast = y < selectedYear || (y === selectedYear && m < selectedMonth);
        if (isPast) return;

        const monthList = next[mKey] || [];
        next[mKey] = monthList.filter(item => item.id !== id && normalizeExpenseName(item.name) !== deleteNameNorm);
      });

      return next;
    });

    if (editingFixedId === id) {
      handleCancelFixedExpenseForm();
    }
    setConfirmingDeleteFixedId(null);
    setSweepNotification(`Despesa "${itemToDelete?.name || 'fixa'}" excluída deste e futuros meses!`);
    setTimeout(() => setSweepNotification(null), 4000);
  };

  // Data Search Assistant Logic
  const speakAssistantAnswer = (textToSpeak: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    if (!textToSpeak) return;

    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.lang = 'pt-BR';
    utterance.rate = 1.05;
    utterance.pitch = 1.0;

    utterance.onstart = () => setIsAssistantSpeaking(true);
    utterance.onend = () => setIsAssistantSpeaking(false);
    utterance.onerror = () => setIsAssistantSpeaking(false);

    window.speechSynthesis.speak(utterance);
  };

  const stopAssistantSpeaking = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsAssistantSpeaking(false);
  };

  const handleAssistantSearch = async (queryText?: string) => {
    const q = (queryText !== undefined ? queryText : assistantQuery).trim();
    if (!q) return;

    setIsAssistantSearching(true);
    setAssistantError(null);
    stopAssistantSpeaking();

    try {
      const res = await fetchApi("/api/assistant-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: q,
          logs,
          selectedYear,
          selectedMonth,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Erro ao consultar o assistente de busca.");
      }

      const data = await res.json();
      setAssistantResult(data);

      if (data.matchingDates && Array.isArray(data.matchingDates) && data.matchingDates.length > 0) {
        setHighlightedAssistantDates(new Set(data.matchingDates));
      }

      if (data.speechText) {
        speakAssistantAnswer(data.speechText);
      }
    } catch (err: any) {
      console.error("Erro assistente:", err);
      setAssistantError(err.message || "Não foi possível conectar ao assistente de busca.");
    } finally {
      setIsAssistantSearching(false);
    }
  };

  const startAssistantListening = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setAssistantError("Reconhecimento de voz não suportado neste navegador. Digite sua busca no campo de texto.");
      return;
    }

    try {
      if (assistantRecognitionRef.current) {
        try { assistantRecognitionRef.current.stop(); } catch(e){}
      }

      stopAssistantSpeaking();
      const rec = new SpeechRecognition();
      assistantRecognitionRef.current = rec;
      rec.lang = 'pt-BR';
      rec.continuous = false;
      rec.interimResults = true;

      rec.onstart = () => {
        setIsAssistantListening(true);
        setAssistantError(null);
      };

      rec.onresult = (e: any) => {
        let transcript = '';
        for (let i = 0; i < e.results.length; ++i) {
          transcript += e.results[i][0].transcript + ' ';
        }
        const text = transcript.trim();
        setAssistantQuery(text);
        assistantLastQueryRef.current = text;
      };

      rec.onerror = (e: any) => {
        console.warn("Erro no microfone:", e.error);
        setIsAssistantListening(false);
        if (e.error !== 'no-speech' && e.error !== 'aborted') {
          setAssistantError(`Erro no microfone: ${e.error}`);
        }
      };

      rec.onend = () => {
        setIsAssistantListening(false);
        if (assistantLastQueryRef.current && assistantLastQueryRef.current.trim().length > 1) {
          handleAssistantSearch(assistantLastQueryRef.current);
        }
      };

      rec.start();
    } catch (err: any) {
      console.error("Erro ao iniciar microfone do assistente:", err);
      setIsAssistantListening(false);
      setAssistantError("Erro ao acessar o microfone.");
    }
  };

  const stopAssistantListening = () => {
    if (assistantRecognitionRef.current) {
      try { assistantRecognitionRef.current.stop(); } catch(e){}
    }
    setIsAssistantListening(false);
  };

  // Feedback Messages
  const [errorMessage, setErrorMessage] = useState('');

  // Persist to local storage
  // (Automatic override of monthlyCarExpense by fixed expenses removed per user request)

  const handleClearAllData = async () => {
    // Bloqueia qualquer auto-save assíncrono do React que tente reescrever os dados antigos de volta no localStorage
    (window as any).isClearingAll = true;

    // 1. Limpa absolutamente todo o localStorage do aplicativo
    localStorage.clear();

    // Set initialized to true so it stays clean and doesn't re-populate demo data
    localStorage.setItem('driver_app_initialized', 'true');

    // 2. Reset states to initial/clean values
    const cleanLogs = generateCleanEmptyYearLogs(selectedYear);
    setLogs(cleanLogs);
    setCarProfile(TRULY_BLANK_CAR_PROFILE);
    setFixedExpensesByMonth({});

    // Write empty states directly and synchronously to prevent race conditions or blank state issues
    localStorage.setItem('driver_daily_tracker_logs_v_clean', JSON.stringify(cleanLogs));
    localStorage.setItem('driver_car_profile_v2', JSON.stringify(TRULY_BLANK_CAR_PROFILE));
    localStorage.setItem('driver_fixed_expenses_v6_by_month', JSON.stringify({}));

    setIsConfirmClearAllModalOpen(false);
    setIsHelpModalOpen(false);
    setSweepNotification('Todos os dados foram apagados com sucesso! Veículo, contas fixas e lançamentos zerados.');
    
    // Força a sincronização do banco de dados do WebView no Android recarregando a página
    setTimeout(() => {
      window.location.reload();
    }, 150);
  };

  const handleDeepSweep = async () => {
    const totalBefore = logs.length;
    let sanitizedCount = 0;

    // 1. Audit existing logs for consistency and sanitize NaNs
    const auditedLogs = logs.map(l => {
      const sanitized = sanitizeDailyLog(l);
      if (
        isNaN(l.kmRodado) || 
        isNaN(l.custoEnergia) || 
        isNaN(l.diariaCarro) || 
        isNaN(l.appUber?.earnings) || 
        isNaN(l.app99?.earnings) || 
        isNaN(l.appParticular?.earnings) ||
        isNaN(l.foodExpenses?.lunch) ||
        isNaN(l.carExpenses?.wash)
      ) {
        sanitizedCount++;
      }
      return sanitized;
    });

    // 1b. Cleanup invalid fixed expenses and sanitize installments
    const cleanedFixed = sanitizeFixedExpensesMap(fixedExpensesByMonth);
    let fixedSanitizedCount = 0;
    const updatedFixed: Record<string, FixedExpense[]> = {};

    Object.keys(cleanedFixed).forEach(monthYear => {
      const originalList = cleanedFixed[monthYear];
      const filteredList = originalList.filter(exp => {
        const label = String(exp.name).toLowerCase().trim();
        const isInvalid = ['null', 'undefined', 'nan', ''].includes(label) || /^\d+([.,]\d+)?$/.test(label);
        if (isInvalid) fixedSanitizedCount++;
        return !isInvalid;
      });
      updatedFixed[monthYear] = filteredList;
    });
    setFixedExpensesByMonth(updatedFixed);
    localStorage.setItem('driver_fixed_expenses_v6_by_month', JSON.stringify(updatedFixed));

    // 2. Perform deep calendar sweep across the entire year
    const swept = performCalendarSweep(auditedLogs, selectedYear);
    const added = Math.max(0, swept.length - totalBefore);
    setLogs(swept);

    // 3. Compute detailed audit totals
    let totalGross = 0;
    let totalExpenses = 0;
    let totalKm = 0;
    let totalUber = 0;
    let total99 = 0;
    let totalParticular = 0;
    let totalExtras = 0;
    let totalEnergyCost = 0;
    let totalCarExpenses = 0;
    let totalFoodExpenses = 0;
    let totalDiaria = 0;
    let activeDays = 0;
    let offDays = 0;

    swept.forEach(l => {
      const uber = getUberTotal(l.appUber);
      const app99 = get99Total(l.app99);
      const part = l.appParticular?.earnings || 0;
      const extras = (l.recompensasExtra || 0) + (l.outrasFontes || 0);
      const dayGross = uber + app99 + part + extras;
      const km = l.kmRodado || 0;

      const carExp = (l.carExpenses?.wash || 0) + (l.carExpenses?.toll || 0) + (l.carExpenses?.maintenance || 0) + (l.carExpenses?.parking || 0) + (l.carExpenses?.publicCharging || 0) + (l.carExpenses?.other || 0);
      const foodExp = (l.foodExpenses?.lunch || 0) + (l.foodExpenses?.dinner || 0) + (l.foodExpenses?.snacks || 0) + (l.foodExpenses?.coffee || 0);
      const energy = l.custoEnergia || 0;
      const diaria = l.diariaCarro || 0;
      const dayExpenses = carExp + foodExp + energy + diaria;

      totalGross += dayGross;
      totalUber += uber;
      total99 += app99;
      totalParticular += part;
      totalExtras += extras;
      totalKm += km;
      totalCarExpenses += carExp;
      totalFoodExpenses += foodExp;
      totalEnergyCost += energy;
      totalDiaria += diaria;
      totalExpenses += dayExpenses;

      if (dayGross > 0 || km > 0) {
        activeDays++;
      }
      if (l.isDayOff) {
        offDays++;
      }
    });

    const totalNet = totalGross - totalExpenses;

    // 4. Update Local Storage
    localStorage.setItem('driver_daily_tracker_logs_v_clean', JSON.stringify(swept));

    const cloudResult = 'Armazenamento Local 100% íntegro (Offline)';

    const report: DeepSweepReport = {
      year: selectedYear,
      totalDays: swept.length,
      activeDays,
      offDays,
      totalGross,
      totalNet,
      totalExpenses,
      totalKm,
      totalUber,
      total99,
      totalParticular,
      totalExtras,
      totalEnergyCost,
      totalCarExpenses,
      totalFoodExpenses,
      totalDiaria,
      sanitizedCount,
      missingDaysAdded: added,
      cloudStatus: cloudResult,
      timestamp: new Date().toLocaleString('pt-BR')
    };

    setDeepSweepReport(report);
    setIsDeepSweepModalOpen(true);
    const fixedMsg = fixedSanitizedCount > 0 ? ` ${fixedSanitizedCount} itens de contas inválidos removidos.` : '';
    setSweepNotification(`Varredura Profunda concluída! Auditados ${swept.length} dias de ${selectedYear}.${fixedMsg} Integridade e consistência 100% verificadas.`);
    setTimeout(() => setSweepNotification(null), 8000);
  };

  const handleManualSweep = () => {
    handleDeepSweep();
  };

  const handleInsurancePolicyUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const result = uploadEvent.target?.result as string;
      if (result) {
        setCarProfile(prev => ({
          ...prev,
          insurancePolicyPdfUrl: result,
          insurancePolicyPdfName: file.name
        }));
        setSweepNotification(`Apólice "${file.name}" anexada com sucesso aos dados do veículo!`);
        setTimeout(() => setSweepNotification(null), 5000);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadPolicy = () => {
    if (!carProfile.insurancePolicyPdfUrl) return;
    const link = document.createElement('a');
    link.href = carProfile.insurancePolicyPdfUrl;
    link.download = carProfile.insurancePolicyPdfName || 'Apolice_Seguro_Carro.pdf';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleViewPolicy = () => {
    if (!carProfile.insurancePolicyPdfUrl) return;
    const win = window.open();
    if (win) {
      win.document.write(`
        <html>
          <head><title>${carProfile.insurancePolicyPdfName || 'Apólice de Seguro'}</title></head>
          <body style="margin:0; background:#111; display:flex; flex-direction:column; align-items:center; justify-content:center; height:100vh;">
            <iframe src="${carProfile.insurancePolicyPdfUrl}" style="width:100%; height:90vh; border:none;"></iframe>
            <div style="padding:12px; color:#fff; font-family:sans-serif; text-align:center;">
              <a href="${carProfile.insurancePolicyPdfUrl}" download="${carProfile.insurancePolicyPdfName || 'apolice.pdf'}" style="color:#10b981; font-weight:bold; font-size:16px; text-decoration:none; background:#065f46; padding:8px 16px; border-radius:8px;">Baixar Arquivo PDF/Foto</a>
            </div>
          </body>
        </html>
      `);
    }
  };

  const handleSharePolicyWhatsApp = async () => {
    const text = `📊 *GKD Controle Diário* - Apólice de Seguro do Veículo\nVeículo: ${carProfile.modelName || 'Carro'} (${carProfile.licensePlate || 'Placa'})\nSeguradora: ${carProfile.insurerName || 'Não informada'}\nApólice Nº: ${carProfile.insurancePolicyNumber || 'Não informado'}`;
    
    if (navigator.share && typeof File !== 'undefined' && carProfile.insurancePolicyPdfUrl) {
      try {
        const res = await fetch(carProfile.insurancePolicyPdfUrl);
        const blob = await res.blob();
        const file = new File([blob], carProfile.insurancePolicyPdfName || 'Apolice_Seguro.pdf', { type: blob.type || 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'Apólice de Seguro do Veículo',
            text: text,
            files: [file]
          });
          return;
        }
      } catch (err) {
        console.warn('Share file failed:', err);
      }
    }

    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text + '\n\n(Apólice armazenada com segurança no aplicativo GKD Controle Diário)')}`;
    window.open(waUrl, '_blank');
  };

  const handleRemovePolicy = () => {
    setCarProfile(prev => ({
      ...prev,
      insurancePolicyPdfUrl: '',
      insurancePolicyPdfName: ''
    }));
    setSweepNotification('Apólice de seguro removida do cadastro.');
    setTimeout(() => setSweepNotification(null), 4000);
  };

  const handleConsolidateData = () => {
    const auditedLogs = logs.map(sanitizeDailyLog);

    const swept = performCalendarSweep(auditedLogs, selectedYear);
    setLogs(swept);
    setIsAllYear(true);

    const activeDays = swept.filter(l => l.kmRodado > 0 || l.appUber.earnings > 0 || l.app99.earnings > 0 || l.appParticular.earnings > 0).length;

    setSweepNotification(`Dados consolidados com sucesso! Auditados ${swept.length} dias do ano ${selectedYear} (${activeDays} dias com atividade). Exibindo totais acumulados e consolidados no painel.`);
    setTimeout(() => setSweepNotification(null), 8000);
  };

  // Helper to compute home energy cost (leaving home every day at 100% battery)
  const computeHomeEnergyCost = (
    sobrouStr: string,
    kmStr: string,
    capNum: number,
    valKwhNum: number,
    preferredField: 'bateria' | 'km'
  ): { cost: number | null; source: 'bateria' | 'km' | 'none' } => {
    const sobrouClean = String(sobrouStr || '').trim();
    const kmClean = String(kmStr || '').trim();
    const sobrouNum = sobrouClean === '' ? NaN : parseFloat(sobrouClean.replace(',', '.'));
    const kmNum = kmClean === '' ? NaN : parseFloat(kmClean.replace(',', '.'));

    const calcByBattery = (): { cost: number; source: 'bateria' } | null => {
      if (!isNaN(sobrouNum) && sobrouNum >= 0 && sobrouNum <= 100 && !isNaN(capNum) && !isNaN(valKwhNum) && capNum > 0) {
        const consumedPercent = Math.max(0, 100 - sobrouNum);
        const energyConsumed = (consumedPercent / 100) * capNum;
        return { cost: Math.round(energyConsumed * valKwhNum * 100) / 100, source: 'bateria' };
      }
      return null;
    };

    const calcByKm = (): { cost: number; source: 'km' } | null => {
      if (!isNaN(kmNum) && kmNum > 0 && !isNaN(capNum) && !isNaN(valKwhNum) && capNum > 0) {
        const estimatedAutonomy = carProfile.estimatedAutonomyKm || (carProfile.vehicleType === 'eletrico' ? 300 : 500);
        const consumedPercent = Math.min(100, (kmNum / estimatedAutonomy) * 100);
        const energyConsumed = (consumedPercent / 100) * capNum;
        return { cost: Math.round(energyConsumed * valKwhNum * 100) / 100, source: 'km' };
      }
      return null;
    };

    const picked = preferredField === 'km'
      ? (calcByKm() || calcByBattery())
      : (calcByBattery() || calcByKm());

    return picked || { cost: null, source: 'none' };
  };

  const totalStreetCharge = useMemo(() => {
    const sum = streetCharges.reduce((acc, item) => acc + parseNum(item.value), 0);
    return Math.round(sum * 100) / 100;
  }, [streetCharges]);

  useEffect(() => {
    if (shouldFocusLastChargeRef.current && lastAddedChargeRef.current) {
      lastAddedChargeRef.current.focus();
      shouldFocusLastChargeRef.current = false;
    }
  }, [streetCharges.length]);

  // Handle auto-calculation of Energy Cost (Home 100% -> Sobrou% + Street Recharges)
  useEffect(() => {
    const capNum = parseFloat(String(capacidadeBateria).replace(',', '.')) || parseFloat(String(carProfile.batteryCapacityKwh)) || (carProfile.vehicleType === 'eletrico' ? 53.6 : 50);
    const valKwhNum = parseFloat(String(valorKwh).replace(',', '.')) || parseFloat(String(carProfile.kwhCostRate)) || (carProfile.vehicleType === 'eletrico' ? 1.05 : 5.80);

    if (!isEnergyCostOverridden) {
      const { cost: homeCost } = computeHomeEnergyCost(sobrouBateria, kmRodado, capNum, valKwhNum, lastEditedEnergyField);
      const streetVal = totalStreetCharge;
      const hasAnyInput = sobrouBateria !== '' || kmRodado !== '' || streetVal > 0;

      if (hasAnyInput) {
        const total = Math.round(((homeCost || 0) + streetVal) * 100) / 100;
        setCustoEnergia(total > 0 ? formatMoneyValue(total) : '');
      } else {
        setCustoEnergia('');
      }
    }
  }, [sobrouBateria, capacidadeBateria, valorKwh, kmRodado, totalStreetCharge, isEnergyCostOverridden, carProfile, lastEditedEnergyField]);

  // Form drop down sync helper when date changes
  const handleDateChange = (newDateStr: string) => {
    setFormDate(newDateStr);
    
    const [y, m, d] = newDateStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    const dayOfWeek = dateObj.getDay(); // 0 = Domingo
    const isSunday = dayOfWeek === 0;

    const monthKeyPadded = `${y}-${String(m).padStart(2, '0')}`;
    const monthKeyUnpadded = `${y}-${m}`;
    const customDays = carProfile.customWorkDays?.[monthKeyPadded] || carProfile.customWorkDays?.[monthKeyUnpadded] || [];
    const isCustomWorkingDay = (customDays && customDays.length > 0) ? customDays.includes(d) : (new Date(y, m - 1, d).getDay() !== 0);

    const effectiveCost = getEffectiveMonthlyCost(y, m);

    const { dailyRate } = getMonthWorkDaysAndRate(y, m, effectiveCost, customDays);
    const defaultValKwh = String(carProfile.kwhCostRate || (carProfile.vehicleType === 'eletrico' ? 1.05 : 5.50)).replace('.', ',');
    const defaultCap = String(carProfile.batteryCapacityKwh || (carProfile.vehicleType === 'eletrico' ? 53.6 : 50)).replace('.', ',');

    // Check if there is already a log for this date to edit
    const existing = logs.find(l => l.date === newDateStr);
    if (existing) {
      setEditingLogId(existing.id);
      setIsDayOff(existing.isDayOff);
      setSobrouBateria(existing.sobrouBateria !== undefined && existing.sobrouBateria !== null && existing.sobrouBateria > 0 ? String(existing.sobrouBateria).replace('.', ',') : '');
      // Load energy fields from existing log or fallback to profile
      setValorKwh(existing.valorKwh > 0 ? String(existing.valorKwh).replace('.', ',') : defaultValKwh);
      setCapacidadeBateria(existing.capacidadeBateria > 0 ? String(existing.capacidadeBateria).replace('.', ',') : defaultCap);
      setKmRodado(existing.kmRodado && existing.kmRodado > 0 ? String(existing.kmRodado).replace('.', ',') : '');
      setCustoEnergia(existing.custoEnergia && existing.custoEnergia > 0 ? formatMoneyValue(existing.custoEnergia) : '');

      // Load street recharges (prefer new recargasRua/recargaRua; seamlessly migrate legacy carExpenses.publicCharging without double-counting)
      const hasLegacyPublicCharge = (!existing.recargasRua || existing.recargasRua.length === 0)
        && !(existing.recargaRua && existing.recargaRua > 0)
        && Boolean(existing.carExpenses?.publicCharging && existing.carExpenses.publicCharging > 0);

      if (existing.recargasRua && existing.recargasRua.length > 0) {
        setStreetCharges(existing.recargasRua.map(r => ({ id: r.id, value: formatMoneyValue(r.value) })));
        setIsEnergyCostOverridden(false);
      } else if (existing.recargaRua && existing.recargaRua > 0) {
        setStreetCharges([{ id: 'recarga-1', value: formatMoneyValue(existing.recargaRua) }]);
        setIsEnergyCostOverridden(false);
      } else if (hasLegacyPublicCharge) {
        setStreetCharges([{ id: 'recarga-legacy', value: formatMoneyValue(existing.carExpenses.publicCharging) }]);
        setIsEnergyCostOverridden(false);
      } else {
        setStreetCharges([]);
        // If there is a saved energy cost, lock it so the auto-calc useEffect doesn't overwrite it
        setIsEnergyCostOverridden(existing.custoEnergia > 0);
      }
      
      // If we have custom days for this month, use them to decide daily rate
      let resolvedDailyRate = dailyRate;
      if (customDays.length > 0) {
        resolvedDailyRate = isCustomWorkingDay ? dailyRate : 0;
      } else {
        // Fallback to Sunday logic if no custom days defined
        resolvedDailyRate = isSunday ? 0 : dailyRate;
      }

      setDiariaCarro(existing.diariaCarro && existing.diariaCarro > 0 ? formatMoneyValue(existing.diariaCarro) : (resolvedDailyRate > 0 ? formatMoneyValue(resolvedDailyRate) : '0,00'));
      
      setWash(existing.carExpenses?.wash && existing.carExpenses.wash > 0 ? formatMoneyValue(existing.carExpenses.wash) : '');
      setToll(existing.carExpenses?.toll && existing.carExpenses.toll > 0 ? formatMoneyValue(existing.carExpenses.toll) : '');
      setMaintenance(existing.carExpenses?.maintenance && existing.carExpenses.maintenance > 0 ? formatMoneyValue(existing.carExpenses.maintenance) : '');
      setParking(existing.carExpenses?.parking && existing.carExpenses.parking > 0 ? formatMoneyValue(existing.carExpenses.parking) : '');
      setPublicCharging(hasLegacyPublicCharge ? '' : (existing.carExpenses?.publicCharging && existing.carExpenses.publicCharging > 0 ? formatMoneyValue(existing.carExpenses.publicCharging) : ''));
      setCarOther(existing.carExpenses?.other && existing.carExpenses.other > 0 ? formatMoneyValue(existing.carExpenses.other) : '');

      setLunch(existing.foodExpenses?.lunch && existing.foodExpenses.lunch > 0 ? formatMoneyValue(existing.foodExpenses.lunch) : '');
      setDinner(existing.foodExpenses?.dinner && existing.foodExpenses.dinner > 0 ? formatMoneyValue(existing.foodExpenses.dinner) : '');
      setSnacks(existing.foodExpenses?.snacks && existing.foodExpenses.snacks > 0 ? formatMoneyValue(existing.foodExpenses.snacks) : '');
      setCoffee(existing.foodExpenses?.coffee && existing.foodExpenses.coffee > 0 ? formatMoneyValue(existing.foodExpenses.coffee) : '');

      setURides(existing.appUber.rides && existing.appUber.rides > 0 ? String(existing.appUber.rides) : '');
      setUEarnings(existing.appUber.earnings && existing.appUber.earnings > 0 ? formatMoneyValue(existing.appUber.earnings) : '');
      setUBonus(existing.appUber.bonus && existing.appUber.bonus > 0 ? formatMoneyValue(existing.appUber.bonus) : '');

      setNRides(existing.app99.rides && existing.app99.rides > 0 ? String(existing.app99.rides) : '');
      setNEarnings(existing.app99.earnings && existing.app99.earnings > 0 ? formatMoneyValue(existing.app99.earnings) : '');
      setNBonus(existing.app99.bonus && existing.app99.bonus > 0 ? formatMoneyValue(existing.app99.bonus) : '');

      setPRides(existing.appParticular.rides && existing.appParticular.rides > 0 ? String(existing.appParticular.rides) : '');
      setPEarnings(existing.appParticular.earnings && existing.appParticular.earnings > 0 ? formatMoneyValue(existing.appParticular.earnings) : '');

      setRecompensasExtra(existing.recompensasExtra && existing.recompensasExtra > 0 ? formatMoneyValue(existing.recompensasExtra) : '');
      setOutrasFontes(existing.outrasFontes && existing.outrasFontes > 0 ? formatMoneyValue(existing.outrasFontes) : '');
      setExibirNoGeral(existing.exibirNoGeral);
    } else {
      // It's a new entry for this date - pre-fill based on work routine
      setEditingLogId(null);
      
      let resolvedDailyRate = dailyRate;
      let resolvedIsDayOff = isSunday;

      if (customDays.length > 0) {
        resolvedIsDayOff = !isCustomWorkingDay;
        resolvedDailyRate = isCustomWorkingDay ? dailyRate : 0;
      } else {
        resolvedDailyRate = isSunday ? 0 : dailyRate;
      }

      setIsDayOff(resolvedIsDayOff);
      setSobrouBateria('');
      setValorKwh(defaultValKwh);
      setCapacidadeBateria(defaultCap);
      setKmRodado('');
      setDiariaCarro(resolvedDailyRate > 0 ? formatMoneyValue(resolvedDailyRate) : '');
      setCustoEnergia('');
      setStreetCharges([]);
      
      setWash('');
      setToll('');
      setMaintenance('');
      setParking('');
      setPublicCharging('');
      setCarOther('');

      // Leave food expenses clean and empty (no zero pre-fills)
      setLunch('');
      setDinner('');
      setSnacks('');
      setCoffee('');

      setURides('');
      setUEarnings('');
      setUBonus('');
      setNRides('');
      setNEarnings('');
      setNBonus('');
      setPRides('');
      setPEarnings('');
      setRecompensasExtra('');
      setOutrasFontes('');
      setExibirNoGeral(true);
      setIsEnergyCostOverridden(false);
    }
  };

  // Explicitly load / reload vehicle profile data into the current entry form
  const handleLoadCarDataIntoEntry = () => {
    const defaultValKwh = String(carProfile.kwhCostRate || (carProfile.vehicleType === 'eletrico' ? 1.05 : 5.50)).replace('.', ',');
    const defaultCap = String(carProfile.batteryCapacityKwh || (carProfile.vehicleType === 'eletrico' ? 53.6 : 50)).replace('.', ',');
    
    if (!editingLogId) {
      setValorKwh(defaultValKwh);
      setCapacidadeBateria(defaultCap);
    }
    
    const [y, m, d] = (formDate || '').split('-').map(Number);
    if (y && m) {
      const monthKey = `${y}-${String(m).padStart(2, '0')}`;
      const customDays = carProfile.customWorkDays?.[monthKey] || [];
      
      const { dailyRate } = getMonthWorkDaysAndRate(y, m, getEffectiveMonthlyCost(y, m), customDays);
      
      const isCustomWorkingDay = customDays.length > 0 ? customDays.includes(d || 0) : true;
      const isSunday = new Date(y, m - 1, d || 1).getDay() === 0;

      if (!isDayOff && isCustomWorkingDay && (customDays.length > 0 || !isSunday)) {
        setDiariaCarro(String(dailyRate));
      } else {
        setDiariaCarro('0');
      }
    }

    const capNum = parseFloat(defaultCap.replace(',', '.'));
    const valKwhNum = parseFloat(defaultValKwh.replace(',', '.'));
    const sobrouNum = parseFloat(String(sobrouBateria).replace(',', '.'));
    const kmNum = parseFloat(String(kmRodado).replace(',', '.'));
    const streetSum = streetCharges.reduce((acc, item) => acc + parseNum(item.value), 0);

    if (!isNaN(sobrouNum) && sobrouNum >= 0 && sobrouNum <= 100 && capNum > 0) {
      const consumedPercent = Math.max(0, 100 - sobrouNum);
      const energyConsumed = (consumedPercent / 100) * capNum;
      const total = Math.round(((energyConsumed * valKwhNum) + streetSum) * 100) / 100;
      setCustoEnergia(total > 0 ? formatMoneyValue(total) : '');
      setIsEnergyCostOverridden(false);
    } else if (!isNaN(kmNum) && kmNum > 0 && capNum > 0) {
      const estimatedAutonomy = carProfile.estimatedAutonomyKm || (carProfile.vehicleType === 'eletrico' ? 300 : 500);
      const consumedPercent = Math.min(100, (kmNum / estimatedAutonomy) * 100);
      const energyConsumed = (consumedPercent / 100) * capNum;
      const total = Math.round(((energyConsumed * valKwhNum) + streetSum) * 100) / 100;
      setCustoEnergia(total > 0 ? formatMoneyValue(total) : '');
      setIsEnergyCostOverridden(false);
    } else if (streetSum > 0) {
      setCustoEnergia(formatMoneyValue(streetSum));
      setIsEnergyCostOverridden(false);
    }
  };



  // Batch clear car extra expenses for a specific month (e.g. phantom imported expenses)
  const handleClearMonthCarExpenses = (monthToClear: number, yearToClear: number) => {
    const confirm = window.confirm(`Deseja zerar todas as Despesas Extras de Carro (lava-jato, pedágios, aspiração, recarga externa e outros) do mês de ${MONTH_NAMES[monthToClear - 1]}/${yearToClear}?`);
    if (!confirm) return;

    setLogs(prevLogs => {
      const updated = prevLogs.map(log => {
        const [y, m] = log.date.split('-').map(Number);
        if (y === yearToClear && m === monthToClear) {
          return {
            ...log,
            carExpenses: {
              wash: 0,
              toll: 0,
              maintenance: 0,
              parking: 0,
              publicCharging: 0,
              other: 0
            }
          };
        }
        return log;
      });
      localStorage.setItem('driver_daily_tracker_logs_v_clean', JSON.stringify(updated));
      return updated;
    });

    setSweepNotification(`Despesas extras de carro de ${MONTH_NAMES[monthToClear - 1]}/${yearToClear} foram zeradas com sucesso!`);
    setTimeout(() => setSweepNotification(null), 5000);
  };

  // Open modal for a specific date
  const openModalForDate = (dateStr: string) => {
    handleDateChange(dateStr);
    setIsModalOpen(true);
    setModalDeleteStage(0);
    setConfirmPrevDayPrompt(false);
    setPrevDayPromptInfo(null);
    setConfirmBatteryEstimatePrompt(false);
    setBatteryEstimateInfo(null);
    batteryEstimateDismissedRef.current = false;
    setErrorMessage('');
    setTimeout(() => {
      handleLoadCarDataIntoEntry();
    }, 0);
  };

  // Open modal for today
  const handleOpenNewLog = () => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const realY = today.getFullYear();
    const realM = today.getMonth() + 1;
    const realD = today.getDate();
    setSelectedYear(realY);
    setSelectedMonth(realM);
    setIsAllYear(false);
    const todayStr = `${realY}-${pad(realM)}-${pad(realD)}`;
    openModalForDate(todayStr);
  };

  const handleDeleteLog = () => {
    if (!formDate) return;
    const logToDelete = logs.find(l => l.date === formDate);
    if (logToDelete && logToDelete.kmRodado > 0) {
      setCarProfile(prev => ({
        ...prev,
        currentKm: Math.max(0, Math.round((prev.currentKm || 0) - logToDelete.kmRodado))
      }));
    }
    const dateFormatted = formDate.split('-').reverse().join('/');
    
    const [y, m, d] = formDate.split('-').map(Number);
    const mK = `${y}-${String(m).padStart(2, '0')}`;
    const customDays = carProfile.customWorkDays?.[mK] || [];
    const { dailyRate } = getMonthWorkDaysAndRate(y, m, getEffectiveMonthlyCost(y, m), customDays);
    const isWorkingDay = customDays.length > 0 ? customDays.includes(d) : (new Date(formDate + 'T00:00:00').getDay() !== 0);
    const defValKwh = carProfile.vehicleType === 'eletrico' ? (carProfile.kwhCostRate || 1.05) : 5.80;
    const defCap = carProfile.vehicleType === 'eletrico' ? (carProfile.batteryCapacityKwh || 53.6) : 50;

    const zeroedLog: DailyLog = {
      id: formDate,
      date: formDate,
      isDayOff: !isWorkingDay,
      sobrouBateria: 0,
      valorKwh: defValKwh,
      capacidadeBateria: defCap,
      kmRodado: 0,
      custoEnergia: 0,
      diariaCarro: isWorkingDay ? (dailyRate || 0) : 0,
      carExpenses: { wash: 0, toll: 0, maintenance: 0, parking: 0, publicCharging: 0, other: 0 },
      foodExpenses: { lunch: 0, dinner: 0, snacks: 0, coffee: 0 },
      app99: { rides: 0, earnings: 0, bonus: 0 },
      appUber: { rides: 0, earnings: 0, bonus: 0 },
      appParticular: { rides: 0, earnings: 0 },
      recompensasExtra: 0,
      outrasFontes: 0,
      exibirNoGeral: true
    };

    setLogs(prev => {
      const filtered = prev.filter(l => l.date !== formDate);
      const nextLogs = [...filtered, zeroedLog].sort((a, b) => a.date.localeCompare(b.date));
      return nextLogs;
    });

    setIsModalOpen(false);
    setConfirmingDeleteLogDate(null);
    setSweepNotification(`Dados do dia ${dateFormatted} foram limpos com sucesso!`);
    setTimeout(() => setSweepNotification(null), 4000);
  };

  // Trigger Battery Estimate Pop-up Modal when KM is added without remaining battery
  const triggerBatteryEstimatePopup = (customKm?: number): boolean => {
    const num = customKm !== undefined ? customKm : (parseInt(String(kmRodado), 10) || 0);
    const sobrouVal = String(sobrouBateria || '').trim();
    const sobrouNum = parseFloat(sobrouVal.replace(',', '.'));
    
    // Only trigger if KM is valid and remaining battery is not provided or 0
    if (num > 0 && (!sobrouVal || isNaN(sobrouNum) || sobrouNum === 0)) {
      const capNum = parseFloat(String(capacidadeBateria).replace(',', '.')) || parseFloat(String(carProfile.batteryCapacityKwh)) || (carProfile.vehicleType === 'eletrico' ? 53.6 : 50);
      const valKwhNum = parseFloat(String(valorKwh).replace(',', '.')) || parseFloat(String(carProfile.kwhCostRate)) || (carProfile.vehicleType === 'eletrico' ? 1.05 : 5.80);
      const autonomy = carProfile.estimatedAutonomyKm || (carProfile.vehicleType === 'eletrico' ? 300 : 500);
      const consumedPercent = Math.min(100, Math.round((num / autonomy) * 100));
      const remainingPercent = Math.max(0, 100 - consumedPercent);
      const energyConsumedKwh = Math.round(((consumedPercent / 100) * capNum) * 100) / 100;
      const estimatedCost = (energyConsumedKwh * valKwhNum).toFixed(2);

      setBatteryEstimateInfo({
        km: num,
        autonomy,
        consumedPercent,
        remainingPercent,
        energyConsumedKwh,
        estimatedCost
      });
      setConfirmBatteryEstimatePrompt(true);
      return true;
    }
    return false;
  };

  // Form Submit / Save
  const handleSaveLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDate) {
      setErrorMessage('Por favor, defina a data do lançamento.');
      return;
    }

    if (!confirmPrevDayPrompt) {
      const [y, m, d] = formDate.split('-').map(Number);
      const dateObj = new Date(y, m - 1, d);
      dateObj.setDate(dateObj.getDate() - 1);
      const pad = (n: number) => String(n).padStart(2, '0');
      const prevDateStr = `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;

      const prevLog = logs.find(l => l.date === prevDateStr);
      const hasPrevData = prevLog && (
        prevLog.kmRodado > 0 ||
        prevLog.isDayOff ||
        prevLog.appUber.earnings > 0 ||
        prevLog.app99.earnings > 0 ||
        prevLog.appParticular.earnings > 0 ||
        (Object.values(prevLog.carExpenses) as number[]).some(v => v > 0) ||
        (Object.values(prevLog.foodExpenses) as number[]).some(v => v > 0) ||
        prevLog.diariaCarro > 0 ||
        prevLog.recompensasExtra > 0 ||
        prevLog.outrasFontes > 0
      );

      if (!hasPrevData && (!editingLogId || editingLogId === formDate)) {
        setPrevDayPromptInfo({ prevDateStr, formDate });
        setConfirmPrevDayPrompt(true);
        return;
      }
    }

    if (!confirmBatteryEstimatePrompt && !batteryEstimateDismissedRef.current) {
      if (triggerBatteryEstimatePopup()) {
        return;
      }
    }

    executeSaveLog(formDate);
  };

  const executeSaveLog = (targetDate: string, skipHighKmCheck: boolean = false, customKm?: number) => {
    setConfirmPrevDayPrompt(false);
    setPrevDayPromptInfo(null);

    const parsedKm = customKm !== undefined ? Math.round(customKm) : Math.round(parseNum(kmRodado));
    if (customKm !== undefined) {
      setKmRodado(String(Math.round(customKm)));
    }

    if (!skipHighKmCheck && parsedKm > 300) {
      setConfirmHighKmPrompt(true);
      setHighKmTargetDate(targetDate);
      return;
    }

    setConfirmHighKmPrompt(false);
    setHighKmTargetDate('');
    setCustomManualDeductKm('');

    const parsedSobrou = sobrouBateria === '' || sobrouBateria === null || sobrouBateria === undefined ? null : parseNum(sobrouBateria);
    let finalCustoEnergia = parseNum(custoEnergia);
    const parsedValKwh = parseNum(valorKwh) || parseFloat(String(carProfile.kwhCostRate)) || 1.05;
    const parsedCap = parseNum(capacidadeBateria) || parseFloat(String(carProfile.batteryCapacityKwh)) || 53.6;

    const cleanStreetCharges = streetCharges
      .map((r) => ({ id: r.id, value: parseNum(r.value) }))
      .filter((r) => r.value > 0);
    const finalRecargaRua = Math.round(cleanStreetCharges.reduce((acc, r) => acc + r.value, 0) * 100) / 100;

    // Recalculate energy cost (Home 100% -> Sobrou% + Street Recharges) if not manually overridden or customKm applied
    if (!isEnergyCostOverridden || customKm !== undefined) {
      const { cost: homeCost } = computeHomeEnergyCost(
        sobrouBateria,
        customKm !== undefined ? String(customKm) : kmRodado,
        parsedCap,
        parsedValKwh,
        lastEditedEnergyField
      );
      if (homeCost !== null || finalRecargaRua > 0) {
        finalCustoEnergia = Math.round(((homeCost || 0) + finalRecargaRua) * 100) / 100;
        setCustoEnergia(finalCustoEnergia > 0 ? formatMoneyValue(finalCustoEnergia) : '');
      }
    } else if (parsedKm > 0 && finalCustoEnergia <= 0) {
      const consumedPercent = (parsedSobrou !== null && parsedSobrou >= 0 && parsedSobrou <= 100) ? (100 - parsedSobrou) : Math.min(95, (parsedKm / (carProfile.estimatedAutonomyKm || 300)) * 100);
      const energyConsumed = (consumedPercent / 100) * parsedCap;
      finalCustoEnergia = Math.round(((energyConsumed * parsedValKwh) + finalRecargaRua) * 100) / 100;
      setCustoEnergia(finalCustoEnergia > 0 ? formatMoneyValue(finalCustoEnergia) : '');
    }

    const resolvedIsDayOff = parsedKm > 0 ? false : isDayOff;

    const newLog: DailyLog = {
      id: targetDate,
      date: targetDate,
      isDayOff: resolvedIsDayOff,
      sobrouBateria: parsedSobrou,
      valorKwh: parsedValKwh,
      capacidadeBateria: parsedCap,
      kmRodado: parsedKm,
      custoEnergia: finalCustoEnergia,
      recargaRua: finalRecargaRua,
      recargasRua: cleanStreetCharges,
      diariaCarro: resolvedIsDayOff ? 0 : parseNum(diariaCarro),
      carExpenses: {
        wash: parseNum(wash),
        toll: parseNum(toll),
        maintenance: parseNum(maintenance),
        parking: parseNum(parking),
        // Street recharges are already summed inside custoEnergia to prevent double-counting
        publicCharging: 0,
        other: parseNum(carOther),
      },
      foodExpenses: {
        lunch: parseNum(lunch),
        dinner: parseNum(dinner),
        snacks: parseNum(snacks),
        coffee: parseNum(coffee),
      },
      app99: {
        rides: parseI(nRides),
        earnings: parseNum(nEarnings),
        bonus: parseNum(nBonus),
        ajuste: parseNum(nAj)
      },
      appUber: {
        rides: parseI(uRides),
        earnings: parseNum(uEarnings),
        bonus: parseNum(uBonus),
        ajuste: parseNum(uAj)
      },
      appParticular: {
        rides: parseI(pRides),
        earnings: parseNum(pEarnings)
      },
      recompensasExtra: parseNum(recompensasExtra),
      outrasFontes: parseNum(outrasFontes),
      anjo: parseNum(outrasFontes),
      exibirNoGeral
    };

    // Automatically update car's current KM by the difference in kmRodado
    const previousLog = logs.find(l => l.date === targetDate);
    const previousKm = previousLog ? (previousLog.kmRodado || 0) : 0;
    const kmDiff = newLog.kmRodado - previousKm;

    if (kmDiff !== 0) {
      setCarProfile(prev => {
        const updated = {
          ...prev,
          currentKm: Math.max(0, Math.round((prev.currentKm || 0) + kmDiff))
        };
        try {
          localStorage.setItem('driver_car_profile_v2', JSON.stringify(updated));
        } catch (e) {
          console.error(e);
        }
        return updated;
      });
    }

    // Synchronize customWorkDays if the user toggled isDayOff for this date
    const [tY, tM, tD] = targetDate.split('-').map(Number);
    if (tY && tM && tD) {
      const tMonthKey = `${tY}-${String(tM).padStart(2, '0')}`;
      const existingCustomDays = carProfile.customWorkDays?.[tMonthKey];
      const isDefaultSunday = new Date(tY, tM - 1, tD).getDay() === 0;
      const shouldSyncCustom = (existingCustomDays && existingCustomDays.length > 0) || (newLog.isDayOff !== isDefaultSunday);

      if (shouldSyncCustom) {
        let baseDays = existingCustomDays && existingCustomDays.length > 0 ? [...existingCustomDays] : [];
        if (baseDays.length === 0) {
          const daysInTargetMonth = new Date(tY, tM, 0).getDate();
          for (let dNum = 1; dNum <= daysInTargetMonth; dNum++) {
            const dStr = `${tY}-${String(tM).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
            const existingDayLog = logs.find(l => l.date === dStr);
            const isOff = existingDayLog ? Boolean(existingDayLog.isDayOff) : (new Date(tY, tM - 1, dNum).getDay() === 0);
            if (!isOff) baseDays.push(dNum);
          }
        }
        const isInCustom = baseDays.includes(tD);
        const shouldBeInCustom = !newLog.isDayOff;
        if (isInCustom !== shouldBeInCustom) {
          const updatedCustomDays = shouldBeInCustom
            ? [...baseDays, tD].sort((a, b) => a - b)
            : baseDays.filter(dayNum => dayNum !== tD);
          setCarProfile(prev => ({
            ...prev,
            customWorkDays: {
              ...(prev.customWorkDays || {}),
              [tMonthKey]: updatedCustomDays
            }
          }));
        }
      }
    }

    setLogs(prev => {
      const filtered = prev.filter(l => l.date !== targetDate);
      const updated = [...filtered, newLog].sort((a, b) => a.date.localeCompare(b.date));
      try {
        localStorage.setItem('driver_daily_tracker_logs_v_clean', JSON.stringify(updated));
      } catch (e) {
        console.error('Erro ao persistir logs no localStorage:', e);
      }
      return updated;
    });

    setIsHistorySectionOpen(true);
    setHighlightedRowId(targetDate);
    const notifDetails = generateLogNotificationDetails(newLog);
    setSweepNotification(notifDetails.fullSummary);
    if (notificationsEnabled) {
      sendAppNotification(notifDetails.title, {
        body: notifDetails.shortBody,
        largeBody: notifDetails.fullSummary,
        inboxList: notifDetails.lines,
        tag: `log-${targetDate}`
      });
    }
    setTimeout(() => setSweepNotification(null), 8000);
    setIsModalOpen(false);
  };

  

  // Calculations for current selected month/year or whole year
  const filteredLogs = React.useMemo(() => {
    return logs.filter(log => {
      const [y, m] = log.date.split('-').map(Number);
      if (isAllYear) {
        return y === selectedYear;
      }
      return y === selectedYear && m === selectedMonth;
    });
  }, [logs, isAllYear, selectedYear, selectedMonth]);

  // Fast map lookup by date
  const logsByDate = React.useMemo(() => {
    const map = new Map<string, DailyLog>();
    filteredLogs.forEach(l => map.set(l.date, l));
    return map;
  }, [filteredLogs]);

  // Calculate totals memoized
  const totals = React.useMemo(() => {
    let totalGrossEarnings = 0;
    let totalEnergyCost = 0;
    let totalCarRental = 0;
    let totalCarExpenses = 0;
    let totalFoodExpenses = 0;
    let totalKM = 0;
    let totalRides = 0;

    // App specific totals
    let uberTotal = 0;
    let uberRides = 0;
    let app99Total = 0;
    let app99Rides = 0;
    let particularTotal = 0;
    let particularRides = 0;
    let totalRecompensas = 0;
    let totalAnjo = 0;
    let totalOperationalEarnings = 0;

    let totalWorkingDays = 0;
    let totalOffDays = 0;
    let elapsedWorkingDays = 0;

    const todayStr = new Date().toISOString().slice(0, 10);

    if (isAllYear) {
      let aggCosts = 0;
      let aggNet = 0;
      const activeMonthKeys = new Set<string>();

      for (let m = 1; m <= 12; m++) {
        const mLogs = logs.filter(l => {
          const [y, mNum] = l.date.split('-').map(Number);
          return y === selectedYear && mNum === m;
        });
        if (mLogs.length === 0) continue;

        // Pré-validação: verifica se o mês teve faturamento operacional ou corridas
        let monthOpGross = 0;
        let monthRides = 0;
        mLogs.forEach(l => {
          if (l.exibirNoGeral !== false) {
            const uTotal = getUberTotal(l.appUber);
            const nTotal = get99Total(l.app99);
            const pTotal = (l.appParticular?.earnings || 0);
            const recomp = l.recompensasExtra || 0;
            monthOpGross += (uTotal + nTotal + pTotal + recomp);
            monthRides += ((l.appUber?.rides || 0) + (l.app99?.rides || 0) + (l.appParticular?.rides || 0));
          }
        });

        // IGNORAR MESES FUTUROS OU SEM ATIVIDADE OPERACIONAL NO ACUMULADO ANUAL
        if (monthOpGross === 0 && monthRides === 0) {
          continue;
        }

        activeMonthKeys.add(`${selectedYear}-${String(m).padStart(2, '0')}`);

        let mOpGross = 0;
        let mCosts = 0;
        let mLogsDiariaSum = 0;

        mLogs.forEach(log => {
          const isOff = Boolean(log.isDayOff);
          if (isOff) totalOffDays++; else totalWorkingDays++;

          const dayCarExpenses = (Object.values(log.carExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
          const dayFoodExpenses = (Object.values(log.foodExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);

          const uTotal = getUberTotal(log.appUber);
          const nTotal = get99Total(log.app99);
          const pTotal = (log.appParticular?.earnings || 0);
          const recomp = log.recompensasExtra || 0;
          const anjo = (log.anjo !== undefined ? log.anjo : (log.outrasFontes || 0));

          const hasActivity = (log.kmRodado > 0) || ((uTotal + nTotal + pTotal + recomp) > 0) || (anjo > 0) || (dayFoodExpenses > 0) || (dayCarExpenses > 0);
          if (!isOff && (hasActivity || log.date <= todayStr)) {
            elapsedWorkingDays++;
          }

          if (log.exibirNoGeral !== false) {
            const dayUberRides = (log.appUber?.rides || 0) > 0 ? log.appUber.rides : (uTotal > 0 ? Math.max(1, Math.round(uTotal / 23)) : 0);
            const day99Rides = (log.app99?.rides || 0) > 0 ? log.app99.rides : (nTotal > 0 ? Math.max(1, Math.round(nTotal / 22)) : 0);
            const dayPartRides = pTotal > 0 ? ((log.appParticular?.rides || 0) > 0 ? log.appParticular.rides : Math.max(1, Math.round(pTotal / 35))) : 0;

            uberTotal += uTotal;
            uberRides += dayUberRides;
            app99Total += nTotal;
            app99Rides += day99Rides;
            particularTotal += pTotal;
            particularRides += dayPartRides;
            totalRecompensas += recomp;
            totalAnjo += anjo;

            const dayOp = uTotal + nTotal + pTotal + recomp;
            totalOperationalEarnings += dayOp;
            totalGrossEarnings += dayOp;
            totalRides += (dayUberRides + day99Rides + dayPartRides);
            mOpGross += dayOp;
          }

          totalEnergyCost += (log.custoEnergia || 0);
          totalCarRental += (log.diariaCarro || 0);
          mLogsDiariaSum += (log.diariaCarro || 0);
          totalCarExpenses += dayCarExpenses;
          totalFoodExpenses += dayFoodExpenses;
          totalKM += (log.kmRodado || 0);

          mCosts += (log.custoEnergia || 0) + (log.diariaCarro || 0) + dayCarExpenses + dayFoodExpenses;
        });

        const mKeyPadded = `${selectedYear}-${String(m).padStart(2, '0')}`;
        const mKeyUnpadded = `${selectedYear}-${m}`;
        const mFixedList = fixedExpensesByMonth[mKeyPadded] || fixedExpensesByMonth[mKeyUnpadded] || [];
        const mFixedSum = mFixedList.reduce((sum, item) => sum + item.value, 0);
        const mEffectiveFixed = mFixedSum > 0 ? mFixedSum : mLogsDiariaSum;
        const mTotalCosts = (mCosts - mLogsDiariaSum) + mEffectiveFixed;
        const mNet = mOpGross - mTotalCosts;

        aggCosts += mTotalCosts;
        aggNet += mNet;
      }

      const totalVariableCosts = totalEnergyCost + totalCarExpenses + totalFoodExpenses;
      const totalFixedExpenses: number = Array.from(activeMonthKeys).reduce((acc: number, monthKey: string) => {
        const [y, m] = monthKey.split('-').map(Number);
        const mKeyPadded = `${y}-${String(m).padStart(2, '0')}`;
        const mKeyUnpadded = `${y}-${m}`;
        const mList = fixedExpensesByMonth[mKeyPadded] || fixedExpensesByMonth[mKeyUnpadded] || [];
        return acc + mList.reduce((sum, item) => sum + item.value, 0);
      }, 0);

      const effectiveFixedCosts = totalFixedExpenses > 0 ? totalFixedExpenses : totalCarRental;
      const totalCosts = aggCosts;
      const totalDailyNet = totalGrossEarnings - totalVariableCosts - totalCarRental;
      const netOperational = totalGrossEarnings - totalVariableCosts;
      const realNetEarnings = aggNet;

      const profitMargin = totalGrossEarnings > 0 ? (netOperational / totalGrossEarnings) * 100 : 0;
      const realProfitMargin = totalGrossEarnings > 0 ? (realNetEarnings / totalGrossEarnings) * 100 : 0;
      const earningsPerKM = totalKM > 0 ? totalGrossEarnings / totalKM : 0;
      const energyCostPerKM = totalKM > 0 ? totalEnergyCost / totalKM : 0;
      const netEarningsPerKM = totalKM > 0 ? realNetEarnings / totalKM : 0;
      const dailyFoodAverage = elapsedWorkingDays > 0 ? totalFoodExpenses / elapsedWorkingDays : 0;

      return {
        totalGrossEarnings,
        totalEnergyCost,
        totalCarRental,
        totalCarExpenses,
        totalFoodExpenses,
        totalKM: Math.round(totalKM * 100) / 100,
        totalRides,
        uberTotal,
        uberRides,
        app99Total,
        app99Rides,
        particularTotal,
        particularRides,
        totalRecompensas,
        totalAnjo,
        totalOperationalEarnings,
        totalWorkingDays,
        totalOffDays,
        elapsedWorkingDays,
        dailyFoodAverage,
        totalVariableCosts,
        totalFixedExpenses,
        effectiveFixedCosts,
        totalCosts,
        totalDailyNet,
        netOperational,
        realNetEarnings,
        profitMargin,
        realProfitMargin,
        earningsPerKM,
        energyCostPerKM,
        netEarningsPerKM
      };
    } else {
      filteredLogs.forEach(log => {
        const isOff = Boolean(log.isDayOff);
        if (isOff) {
          totalOffDays++;
        } else {
          totalWorkingDays++;
        }

        const dayCarExpenses = (Object.values(log.carExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
        const dayFoodExpenses = (Object.values(log.foodExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);

        const uTotal = getUberTotal(log.appUber);
        const nTotal = get99Total(log.app99);
        const pTotal = (log.appParticular?.earnings || 0);
        const recomp = log.recompensasExtra || 0;
        const anjo = (log.anjo !== undefined ? log.anjo : (log.outrasFontes || 0));
        const dayGross = uTotal + nTotal + pTotal + recomp; // Anjo não soma no dia
        const otherCosts = log.diariaCarro + dayCarExpenses + dayFoodExpenses;
        const net = dayGross - (log.custoEnergia + otherCosts);

        const hasActivity = (log.kmRodado > 0) ||
          (dayGross > 0) ||
          (anjo > 0) ||
          (dayFoodExpenses > 0) ||
          (dayCarExpenses > 0);

        if (!isOff && (hasActivity || log.date <= todayStr)) {
          elapsedWorkingDays++;
        }

        if (log.exibirNoGeral !== false) {
          const dayUberRides = (log.appUber?.rides || 0) > 0 ? log.appUber.rides : (uTotal > 0 ? Math.max(1, Math.round(uTotal / 23)) : 0);
          const day99Rides = (log.app99?.rides || 0) > 0 ? log.app99.rides : (nTotal > 0 ? Math.max(1, Math.round(nTotal / 22)) : 0);
          const dayPartRides = pTotal > 0 ? ((log.appParticular?.rides || 0) > 0 ? log.appParticular.rides : Math.max(1, Math.round(pTotal / 35))) : 0;

          uberTotal += uTotal;
          uberRides += dayUberRides;

          app99Total += nTotal;
          app99Rides += day99Rides;

          particularTotal += pTotal;
          particularRides += dayPartRides;

          totalRecompensas += recomp;
          totalAnjo += anjo;

          const dayOp = uTotal + nTotal + pTotal + recomp;
          totalOperationalEarnings += dayOp;
          totalGrossEarnings += dayOp;
          totalRides += (dayUberRides + day99Rides + dayPartRides);
        }

        totalEnergyCost += (log.custoEnergia || 0);
        totalCarRental += (log.diariaCarro || 0);
        
        totalCarExpenses += dayCarExpenses;
        totalFoodExpenses += dayFoodExpenses;

        totalKM += (log.kmRodado || 0);
      });

      const totalVariableCosts = totalEnergyCost + totalCarExpenses + totalFoodExpenses;

      const totalFixedExpenses = fixedExpenses.reduce((sum, item) => sum + item.value, 0);

      const effectiveFixedCosts = totalFixedExpenses > 0 ? totalFixedExpenses : totalCarRental;
      const totalCosts = totalVariableCosts + effectiveFixedCosts;

      const totalDailyNet = totalGrossEarnings - totalVariableCosts - totalCarRental;
      const netOperational = totalGrossEarnings - totalVariableCosts;
      const realNetEarnings = totalGrossEarnings - totalCosts;

      const profitMargin = totalGrossEarnings > 0 ? (netOperational / totalGrossEarnings) * 100 : 0;
      const realProfitMargin = totalGrossEarnings > 0 ? (realNetEarnings / totalGrossEarnings) * 100 : 0;

      const earningsPerKM = totalKM > 0 ? totalGrossEarnings / totalKM : 0;
      const energyCostPerKM = totalKM > 0 ? totalEnergyCost / totalKM : 0;
      const netEarningsPerKM = totalKM > 0 ? realNetEarnings / totalKM : 0;
      const dailyFoodAverage = elapsedWorkingDays > 0 ? totalFoodExpenses / elapsedWorkingDays : (totalWorkingDays > 0 ? totalFoodExpenses / totalWorkingDays : 0);

      return {
        totalGrossEarnings,
        totalEnergyCost,
        totalCarRental,
        totalCarExpenses,
        totalFoodExpenses,
        totalKM: Math.round(totalKM * 100) / 100,
        totalRides,
        uberTotal,
        uberRides,
        app99Total,
        app99Rides,
        particularTotal,
        particularRides,
        totalRecompensas,
        totalAnjo,
        totalOperationalEarnings,
        totalWorkingDays,
        totalOffDays,
        elapsedWorkingDays,
        dailyFoodAverage,
        totalVariableCosts,
        totalFixedExpenses,
        effectiveFixedCosts,
        totalCosts,
        totalDailyNet,
        netOperational,
        realNetEarnings,
        profitMargin,
        realProfitMargin,
        earningsPerKM,
        energyCostPerKM,
        netEarningsPerKM
      };
    }
  }, [filteredLogs, isAllYear, selectedYear, fixedExpensesByMonth, fixedExpenses, logs]);

  const {
    totalGrossEarnings,
    totalEnergyCost,
    totalCarRental,
    totalCarExpenses,
    totalFoodExpenses,
    totalKM,
    totalRides,
    uberTotal,
    uberRides,
    app99Total,
    app99Rides,
    particularTotal,
    particularRides,
    totalRecompensas,
    totalAnjo,
    totalOperationalEarnings,
    totalWorkingDays,
    totalOffDays,
    elapsedWorkingDays,
    dailyFoodAverage,
    totalVariableCosts,
    totalFixedExpenses,
    effectiveFixedCosts,
    totalCosts,
    totalDailyNet,
    netOperational,
    realNetEarnings,
    profitMargin,
    realProfitMargin,
    earningsPerKM,
    energyCostPerKM,
    netEarningsPerKM
  } = totals;

  // Helper formatting BRL
  const formatBRL = React.useCallback((value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(value);
  }, []);

  const formatKM = React.useCallback((value: number | string | undefined | null) => {
    const num = typeof value === 'number' ? value : parseFloat(String(value || 0).replace(',', '.'));
    if (isNaN(num) || num === 0) return '0 KM';
    const rounded = Math.round(num);
    return `${rounded.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KM`;
  }, []);

  // Month navigation
  const handlePrevMonth = () => {
    if (isAllYear) {
      setIsAllYear(false);
      return;
    }
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear(y => y - 1);
    } else {
      setSelectedMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (isAllYear) {
      setIsAllYear(false);
      return;
    }
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear(y => y + 1);
    } else {
      setSelectedMonth(m => m + 1);
    }
  };

  // Swipe gesture handlers for sliding calendar months
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const handleCalendarTouchStart = (e: React.TouchEvent) => {
    if (e.touches && e.touches.length > 0) {
      touchStartXRef.current = e.touches[0].clientX;
      touchStartYRef.current = e.touches[0].clientY;
    }
  };

  const handleCalendarTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    if (!e.changedTouches || e.changedTouches.length === 0) return;

    const deltaX = e.changedTouches[0].clientX - touchStartXRef.current;
    const deltaY = e.changedTouches[0].clientY - touchStartYRef.current;

    // Trigger month swipe when horizontal movement is >= 40px and dominant over vertical movement
    if (Math.abs(deltaX) >= 40 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
      if (deltaX < 0) {
        // Deslizar para a esquerda -> Próximo Mês
        handleNextMonth();
      } else {
        // Deslizar para a direita -> Mês Anterior
        handlePrevMonth();
      }
    }

    touchStartXRef.current = null;
    touchStartYRef.current = null;
  };

  // Helper to construct dates for the monthly calendar view
  const daysInSelectedMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const firstDayIndex = new Date(selectedYear, selectedMonth - 1, 1).getDay(); // Day of week index 0-6

  // Generate complete days list memoized
  const calendarDays = React.useMemo(() => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const days = [];
    const monthKey = `${selectedYear}-${pad(selectedMonth)}`;
    const customDays = carProfile.customWorkDays?.[monthKey];

    for (let d = 1; d <= daysInSelectedMonth; d++) {
      const dateStr = `${selectedYear}-${pad(selectedMonth)}-${pad(d)}`;
      const log = logsByDate.get(dateStr);
      const isSunday = new Date(selectedYear, selectedMonth - 1, d).getDay() === 0;
      
      let isOff = false;
      if (customDays && customDays.length > 0) {
        isOff = !customDays.includes(d);
      } else if (log) {
        isOff = Boolean(log.isDayOff);
      } else {
        isOff = isSunday;
      }

      days.push({
        day: d,
        dateStr,
        log,
        isSunday,
        isOff
      });
    }
    return days;
  }, [selectedYear, selectedMonth, daysInSelectedMonth, logsByDate, carProfile.customWorkDays]);

  // Prep Chart Data memoized (Chronological daily or monthly profits)
  const chartData = React.useMemo(() => {
    if (isAllYear) {
      return Array.from({ length: 12 }, (_, i) => {
        const mNum = i + 1;
        const mLogs = logs.filter(l => {
          const [y, m] = l.date.split('-').map(Number);
          return y === selectedYear && m === mNum;
        });
        let gross = 0;
        let cost = 0;
        let mRides = 0;
        let mKm = 0;
        mLogs.forEach(log => {
          if (log.exibirNoGeral !== false) {
            const uTotal = getUberTotal(log.appUber);
            const nTotal = get99Total(log.app99);
            const pTotal = log.appParticular?.earnings || 0;
            gross += uTotal + nTotal + pTotal + (log.recompensasExtra || 0);
            mRides += (log.appUber?.rides || 0) + (log.app99?.rides || 0) + (log.appParticular?.rides || 0);
          }
          mKm += (log.kmRodado || 0);
          const carExpensesSum = (Object.values(log.carExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
          const foodExpensesSum = (Object.values(log.foodExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
          cost += (log.custoEnergia || 0) + (log.diariaCarro || 0) + carExpensesSum + foodExpensesSum;
        });
        const mKeyPadded = `${selectedYear}-${String(mNum).padStart(2, '0')}`;
        const mKeyUnpadded = `${selectedYear}-${mNum}`;
        const mFixedList = fixedExpensesByMonth[mKeyPadded] || fixedExpensesByMonth[mKeyUnpadded] || [];
        const mFixedSum = mFixedList.reduce((sum, item) => sum + item.value, 0);

        const hasActivity = gross > 0 || mRides > 0 || mKm > 0;
        const mTotalFixed = (hasActivity && mFixedSum > 0) ? mFixedSum : (hasActivity ? mLogs.reduce((acc, l) => acc + (l.diariaCarro || 0), 0) : 0);
        const mTotalCosts = hasActivity ? ((cost - mLogs.reduce((acc, l) => acc + (l.diariaCarro || 0), 0)) + mTotalFixed) : 0;
        const mNet = hasActivity ? (gross - mTotalCosts) : 0;

        return {
          name: MONTH_NAMES[i].slice(0, 3),
          Faturamento: gross,
          Custos: mTotalCosts,
          Lucro: mNet
        };
      });
    }

    return calendarDays.map(({ day, log }) => {
      if (!log) {
        return {
          name: `Dia ${day}`,
          Faturamento: 0,
          Custos: 0,
          Lucro: 0
        };
      }
      const uTotal = getUberTotal(log.appUber);
      const nTotal = get99Total(log.app99);
      const pTotal = log.appParticular?.earnings || 0;
      const gross = log.exibirNoGeral !== false ? (uTotal + nTotal + pTotal + (log.recompensasExtra || 0)) : 0;

      const carExpensesSum = (Object.values(log.carExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
      const foodExpensesSum = (Object.values(log.foodExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
      const cost = (log.custoEnergia || 0) + (log.diariaCarro || 0) + carExpensesSum + foodExpensesSum;

      return {
        name: `Dia ${day}`,
        Faturamento: gross,
        Custos: cost,
        Lucro: gross - cost
      };
    });
  }, [isAllYear, logs, selectedYear, calendarDays, fixedExpensesByMonth]);

  // Projection Calculations for 2026
  const projectionData = React.useMemo(() => {
    const monthsData = Array.from({ length: 12 }, (_, i) => {
      const monthNum = i + 1;
      const monthKey = `${selectedYear}-${String(monthNum).padStart(2, '0')}`;
      const monthLogs = logs.filter(l => l.date.startsWith(monthKey));
      const hasLogs = monthLogs.length > 0;
      
      const opGross = monthLogs.reduce((acc, l) => acc + getUberTotal(l.appUber) + get99Total(l.app99) + (l.appParticular?.earnings || 0) + (l.recompensasExtra || 0), 0);
      const anjoTotal = monthLogs.reduce((acc, l) => acc + (l.anjo !== undefined ? l.anjo : (l.outrasFontes || 0)), 0);
      const gross = opGross + anjoTotal;
      const mKeyPadded = `${selectedYear}-${String(monthNum).padStart(2, '0')}`;
      const mKeyUnpadded = `${selectedYear}-${monthNum}`;
      const mFixedList = fixedExpensesByMonth[mKeyPadded] || fixedExpensesByMonth[mKeyUnpadded] || [];
      const mFixedSum = mFixedList.reduce((sum, item) => sum + item.value, 0);
      
      const mLogsDiariaSum = monthLogs.reduce((acc, l) => acc + (l.diariaCarro || 0), 0);
      const mEffectiveFixed = mFixedSum > 0 ? mFixedSum : mLogsDiariaSum;

      const varCosts = monthLogs.reduce((acc, l) => acc + (l.custoEnergia || 0) + ((l.carExpenses?.wash || 0) + (l.carExpenses?.toll || 0) + (l.carExpenses?.maintenance || 0) + (l.carExpenses?.parking || 0) + (l.carExpenses?.publicCharging || 0) + (l.carExpenses?.other || 0)) + ((l.foodExpenses?.lunch || 0) + (l.foodExpenses?.dinner || 0) + (l.foodExpenses?.snacks || 0) + (l.foodExpenses?.coffee || 0)), 0);
      
      const km = monthLogs.reduce((acc, l) => acc + (l.kmRodado || 0), 0);
      const rides = monthLogs.reduce((acc, l) => acc + (l.appUber?.rides || 0) + (l.app99?.rides || 0) + (l.appParticular?.rides || 0), 0);
      const workDays = monthLogs.filter(l => !l.isDayOff && ((l.kmRodado || 0) > 0 || getUberTotal(l.appUber) > 0 || get99Total(l.app99) > 0 || (l.appParticular?.earnings || 0) > 0 || (l.recompensasExtra || 0) > 0)).length;

      return {
        monthNum,
        monthName: MONTH_NAMES[i],
        hasLogs,
        gross,
        opGross,
        anjoTotal,
        varCosts,
        fixedVal: mEffectiveFixed,
        net: gross - varCosts - mEffectiveFixed,
        km,
        rides,
        workDays
      };
    });

    // Fully completed months have at least 20 working days logged
    const fullyCompletedMonths = monthsData.filter(m => m.workDays >= 20);
    const benchmarkMonths = fullyCompletedMonths.length > 0 ? fullyCompletedMonths : monthsData.filter(m => m.hasLogs);
    const benchmarkCount = benchmarkMonths.length || 1;

    const avgMonthlyGrossAll = benchmarkMonths.reduce((a, b) => a + b.gross, 0) / benchmarkCount;
    const avgMonthlyVarCostsAll = benchmarkMonths.reduce((a, b) => a + b.varCosts, 0) / benchmarkCount;
    const avgMonthlyKmAll = benchmarkMonths.reduce((a, b) => a + b.km, 0) / benchmarkCount;
    const avgMonthlyRidesAll = benchmarkMonths.reduce((a, b) => a + b.rides, 0) / benchmarkCount;

    const selectedMonthData = monthsData[selectedMonth - 1];
    const selGross = selectedMonthData.hasLogs 
      ? (selectedMonthData.workDays >= 20 ? selectedMonthData.gross : (selectedMonthData.workDays > 0 ? Math.max(selectedMonthData.gross, (selectedMonthData.opGross / selectedMonthData.workDays) * 26 + selectedMonthData.anjoTotal) : avgMonthlyGrossAll)) 
      : avgMonthlyGrossAll;
    const selVarCosts = selectedMonthData.hasLogs ? (selectedMonthData.workDays >= 20 ? selectedMonthData.varCosts : (selectedMonthData.workDays > 0 ? (selectedMonthData.varCosts / selectedMonthData.workDays) * 26 : avgMonthlyVarCostsAll)) : avgMonthlyVarCostsAll;
    const selKm = selectedMonthData.hasLogs ? (selectedMonthData.workDays >= 20 ? selectedMonthData.km : (selectedMonthData.workDays > 0 ? (selectedMonthData.km / selectedMonthData.workDays) * 26 : avgMonthlyKmAll)) : avgMonthlyKmAll;
    const selRides = selectedMonthData.hasLogs ? (selectedMonthData.workDays >= 20 ? selectedMonthData.rides : (selectedMonthData.workDays > 0 ? (selectedMonthData.rides / selectedMonthData.workDays) * 26 : avgMonthlyRidesAll)) : avgMonthlyRidesAll;

    const baseGrossPace = projectionPaceMode === 'all_year' ? avgMonthlyGrossAll : selGross;
    const baseVarCostsPace = projectionPaceMode === 'all_year' ? avgMonthlyVarCostsAll : selVarCosts;
    const baseKmPace = projectionPaceMode === 'all_year' ? avgMonthlyKmAll : selKm;
    const baseRidesPace = projectionPaceMode === 'all_year' ? avgMonthlyRidesAll : selRides;

    let projectedGrossTotal = 0;
    let projectedVarCostsTotal = 0;
    let projectedFixedTotal = 0;
    let projectedKmTotal = 0;
    let projectedRidesTotal = 0;

    const fullYearBreakdown = monthsData.map(m => {
      if (m.hasLogs && m.workDays >= 20) {
        // Complete Month
        projectedGrossTotal += m.gross;
        projectedVarCostsTotal += m.varCosts;
        projectedFixedTotal += m.fixedVal;
        projectedKmTotal += m.km;
        projectedRidesTotal += m.rides;
        return {
          ...m,
          isProjected: false,
          projGross: m.gross,
          projVarCosts: m.varCosts,
          projFixed: m.fixedVal,
          projNet: m.net,
          projKm: m.km,
          projRides: m.rides
        };
      } else if (m.hasLogs && m.workDays > 0) {
        // Month in progress - extrapolate operational pace, add actual Anjo lump sum
        const estimatedOpGross = (m.opGross / m.workDays) * 26;
        const estimatedGross = Math.max(m.gross, estimatedOpGross + m.anjoTotal);
        const estimatedVarCosts = Math.max(m.varCosts, (m.varCosts / m.workDays) * 26);
        const estimatedKm = Math.max(m.km, (m.km / m.workDays) * 26);
        const estimatedRides = Math.max(m.rides, (m.rides / m.workDays) * 26);
        const estimatedNet = estimatedGross - estimatedVarCosts - m.fixedVal;

        projectedGrossTotal += estimatedGross;
        projectedVarCostsTotal += estimatedVarCosts;
        projectedFixedTotal += m.fixedVal;
        projectedKmTotal += estimatedKm;
        projectedRidesTotal += estimatedRides;

        return {
          ...m,
          isProjected: true,
          projGross: estimatedGross,
          projVarCosts: estimatedVarCosts,
          projFixed: m.fixedVal,
          projNet: estimatedNet,
          projKm: estimatedKm,
          projRides: estimatedRides
        };
      } else {
        // Unlogged future month
        const pGross = baseGrossPace;
        const pVarCosts = baseVarCostsPace;
        const pFixed = m.fixedVal;
        const pNet = pGross - pVarCosts - pFixed;
        const pKm = baseKmPace;
        const pRides = baseRidesPace;

        projectedGrossTotal += pGross;
        projectedVarCostsTotal += pVarCosts;
        projectedFixedTotal += pFixed;
        projectedKmTotal += pKm;
        projectedRidesTotal += pRides;

        return {
          ...m,
          isProjected: true,
          projGross: pGross,
          projVarCosts: pVarCosts,
          projFixed: pFixed,
          projNet: pNet,
          projKm: pKm,
          projRides: pRides
        };
      }
    });

    const projectedNetTotal = projectedGrossTotal - projectedVarCostsTotal - projectedFixedTotal;
    const monthlyNetAvg = projectedNetTotal / 12;
    const monthlyGrossAvg = projectedGrossTotal / 12;

    const loggedMonths = monthsData.filter(m => m.hasLogs);
    const completedMonthsCount = loggedMonths.length || 1;
    const totalRealizedNetSoFar = loggedMonths.reduce((acc, m) => acc + m.net, 0);
    const totalRealizedGrossSoFar = loggedMonths.reduce((acc, m) => acc + m.gross, 0);

    return {
      completedMonthsCount,
      remainingMonthsCount: 12 - completedMonthsCount,
      totalRealizedGrossSoFar,
      totalRealizedNetSoFar,
      projectedGrossTotal,
      projectedVarCostsTotal,
      projectedFixedTotal,
      projectedNetTotal,
      monthlyGrossAvg,
      monthlyNetAvg,
      projectedKmTotal,
      projectedRidesTotal,
      fullYearBreakdown,
      baseGrossPace,
      baseVarCostsPace
    };
  }, [logs, fixedExpensesByMonth, selectedMonth, selectedYear, projectionPaceMode]);

  const currentMonthProj = projectionData.fullYearBreakdown[selectedMonth - 1];

  const weekPassesMap = React.useMemo(() => {
    if (isAllYear) return new Map<string, boolean>();

    const map = new Map<string, boolean>();
    let currentWeekDays: typeof calendarDays = [];

    calendarDays.forEach((d) => {
      currentWeekDays.push(d);
      const dayOfWeek = new Date(selectedYear, selectedMonth - 1, d.day).getDay();

      if (dayOfWeek === 6 || d.day === daysInSelectedMonth) {
        let segSabGross = 0;
        let sundayGross = 0;
        let scheduledWorkDays = 0;
        let workedOffDays = 0;

        currentWeekDays.forEach(wd => {
          const g = wd.log ? (getUberTotal(wd.log.appUber) + get99Total(wd.log.app99) + (wd.log.appParticular?.earnings || 0) + (wd.log.recompensasExtra || 0)) : 0;
          if (wd.isSunday) {
            sundayGross += g;
          } else {
            segSabGross += g;
          }

          if (!wd.isOff) {
            scheduledWorkDays++;
          } else if (wd.log && ((wd.log.kmRodado || 0) > 0 || g > 0)) {
            workedOffDays++;
          }
        });

        const totalWeekGross = segSabGross + sundayGross;
        const weekWorkDays = scheduledWorkDays > 0 ? scheduledWorkDays : workedOffDays;
        const divisor = weekWorkDays > 0 ? weekWorkDays : 1;
        const weekAvg = totalWeekGross / divisor;
        const weekPasses = weekAvg >= 500 || segSabGross >= 3000;

        currentWeekDays.forEach(wd => {
          map.set(wd.dateStr, weekPasses);
        });

        currentWeekDays = [];
      }
    });

    return map;
  }, [calendarDays, isAllYear, selectedYear, selectedMonth, daysInSelectedMonth]);

  const weeklySummaryData = React.useMemo(() => {
    if (isAllYear) return [];

    const weeks: Array<{
      weekIndex: number;
      label: string;
      segSabGross: number;
      sundayGross: number;
      totalGross: number;
      weekWorkDays: number;
      weeklyAvg: number;
      passesAvg: boolean;
      status: 'hit' | 'recovered' | 'below';
      days: typeof calendarDays;
    }> = [];

    let currentWeekDays: typeof calendarDays = [];
    let wIdx = 1;

    calendarDays.forEach((d) => {
      currentWeekDays.push(d);
      const dayOfWeek = new Date(selectedYear, selectedMonth - 1, d.day).getDay();

      if (dayOfWeek === 6 || d.day === daysInSelectedMonth) {
        let segSabGross = 0;
        let sundayGross = 0;
        let scheduledWorkDays = 0;
        let workedOffDays = 0;

        currentWeekDays.forEach(wd => {
          const g = wd.log ? (getUberTotal(wd.log.appUber) + get99Total(wd.log.app99) + (wd.log.appParticular?.earnings || 0) + (wd.log.recompensasExtra || 0)) : 0;
          if (wd.isSunday) {
            sundayGross += g;
          } else {
            segSabGross += g;
          }

          // Dias marcados como Folga entram como bônus na soma sem aumentar o divisor de dias úteis programados
          if (!wd.isOff) {
            scheduledWorkDays++;
          } else if (wd.log && ((wd.log.kmRodado || 0) > 0 || g > 0)) {
            workedOffDays++;
          }
        });

        const totalGross = segSabGross + sundayGross;
        const weekWorkDays = scheduledWorkDays > 0 ? scheduledWorkDays : workedOffDays;
        const divisor = weekWorkDays > 0 ? weekWorkDays : 1;
        const weeklyAvg = totalGross / divisor;
        const passesAvg = weeklyAvg >= 500 || segSabGross >= 3000;

        let status: 'hit' | 'recovered' | 'below' = 'below';
        if (segSabGross >= 3000) {
          status = 'hit';
        } else if (passesAvg) {
          status = 'recovered';
        }

        weeks.push({
          weekIndex: wIdx,
          label: `Semana ${wIdx}`,
          segSabGross,
          sundayGross,
          totalGross,
          weekWorkDays,
          weeklyAvg,
          passesAvg,
          status,
          days: [...currentWeekDays],
        });

        wIdx++;
        currentWeekDays = [];
      }
    });

    return weeks;
  }, [calendarDays, isAllYear, selectedYear, selectedMonth, daysInSelectedMonth]);

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 selection:bg-emerald-500/20 selection:text-emerald-300 font-sans antialiased overscroll-auto">
      
      {/* Dynamic Header */}
      <header id="main-app-header" className="border-b border-zinc-800 bg-zinc-950/80 backdrop-blur-md relative z-20 px-3 sm:px-6 py-3 transition-all overflow-x-hidden">
        <div className="max-w-7xl mx-auto flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4">
          
          <div className="flex items-center justify-between w-full sm:w-auto gap-2">
            {/* GKD Mobility App Icon Button */}
            <button
              id="btn-gkd-app-logo"
              type="button"
              onClick={() => { setHelpActiveTab('geral'); setIsHelpModalOpen(true); }}
              className="p-0.5 bg-white border border-zinc-300 rounded-xl transition-all shadow-md hover:shadow-emerald-500/20 group cursor-pointer shrink-0 hover:scale-105"
              title="Clique para ver Detalhes e Versão do Aplicativo (GKD Mobility)"
            >
              <GkdMobilityLogo size="sm" />
            </button>
            {(() => {
              const effectiveCost = getEffectiveMonthlyCost(selectedYear, selectedMonth);
              const customDays = carProfile.customWorkDays?.[`${selectedYear}-${String(selectedMonth).padStart(2, '0')}`];
              const monthCarRate = getMonthWorkDaysAndRate(selectedYear, selectedMonth, effectiveCost, customDays);
              return (
                <React.Fragment>
                  <button
                    type="button"
                    onClick={() => setIsCarModalOpen(true)}
                    className="text-xs bg-emerald-950/50 hover:bg-emerald-900/60 border-2 border-emerald-500/40 hover:border-emerald-400 text-emerald-300 px-3.5 py-1.5 rounded-xl font-bold cursor-pointer transition-all flex items-center gap-2 shadow-md shadow-emerald-950/40 group flex-1 sm:flex-none"
                    title={`Veículo: ${carProfile.modelName} | Rateio ${formatBRL(monthCarRate.monthlyTotalCost)} / ${monthCarRate.workDaysCount} dias = ${formatBRL(monthCarRate.dailyRate)}/dia`}
                  >
                    <div className="p-1 bg-emerald-500/20 rounded-lg text-emerald-400 group-hover:scale-110 transition-transform">
                      <Car className="w-4 h-4 text-emerald-400 stroke-[2.5]" />
                    </div>
                    <div className="flex flex-col text-left">
                      <span className="font-extrabold text-xs text-zinc-100 group-hover:text-emerald-300 transition-colors">
                        {carProfile.modelName || 'Dados do Veículo'}
                      </span>
                      <span className="text-[10px] text-zinc-400 font-medium -mt-0.5">
                        {carProfile.vehicleType === 'eletrico' ? '⚡ Elétrico' : '⛽ Combustão'} {carProfile.licensePlate ? `• ${carProfile.licensePlate}` : ''}
                      </span>
                    </div>
                    <Pencil className="w-3 h-3 text-emerald-400/80 ml-0.5 opacity-70 group-hover:opacity-100" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCarModalOpen(true)}
                    className="text-xs bg-[#1f162c] hover:bg-[#281c3a] border-2 border-purple-500/40 hover:border-purple-400 text-purple-200 px-3 py-1 rounded-xl font-bold cursor-pointer transition-all flex flex-col items-center justify-center shadow-md shadow-purple-950/40 group shrink-0"
                    title="Rateio Diário"
                  >
                    <span className="text-[9px] text-purple-300 font-medium tracking-tight">Rateio Diário</span>
                    <span className="font-mono font-extrabold text-xs text-purple-100">{formatBRL(monthCarRate.dailyRate)} / dia</span>
                  </button>
                </React.Fragment>
              );
            })()}
          </div>

          <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-3">
            {/* Elegant Month Navigator */}
            <div 
              onTouchStart={handleCalendarTouchStart}
              onTouchEnd={handleCalendarTouchEnd}
              className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-xl touch-pan-y"
            >
              <button 
                onClick={handlePrevMonth}
                className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
                title="Mês Anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button 
                type="button"
                onClick={() => {
                  setDatePickerYear(selectedYear);
                  setDatePickerMonth(selectedMonth);
                  const daysInCurrentMonth = new Date(selectedYear, selectedMonth, 0).getDate();
                  setDatePickerDay(prev => Math.min(prev || 1, daysInCurrentMonth));
                  setIsDatePickerModalOpen(true);
                }}
                className="px-3 py-1 text-xs font-bold text-zinc-200 hover:text-emerald-300 hover:bg-zinc-800 rounded-lg select-none min-w-[125px] text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 group border border-transparent hover:border-zinc-700/60"
                title="Clique para abrir a Agenda e selecionar Dia, Mês ou Ano"
              >
                <CalendarIcon className="w-3.5 h-3.5 text-emerald-400 group-hover:scale-110 transition-transform" />
                <span>{isAllYear ? `Ano ${selectedYear} (Acumulado)` : `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`}</span>
              </button>
              <button 
                onClick={handleNextMonth}
                className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
                title="Próximo Mês"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              {(selectedMonth !== currentMonth || selectedYear !== currentYear || isAllYear) && (
                <button
                  onClick={() => {
                    setSelectedYear(currentYear);
                    setSelectedMonth(currentMonth);
                    setIsAllYear(false);
                  }}
                  className="px-2 py-1 text-[11px] font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded-lg transition-all cursor-pointer ml-1"
                  title="Ir para o Mês Atual"
                >
                  Mês Atual
                </button>
              )}
            </div>

            {/* Multimodal AI & Voice Assistant Button */}
            <button
              id="btn-header-voice-ai"
              type="button"
              onClick={() => handleOpenMultimodalAi('voice')}
              className="px-3 py-2 bg-gradient-to-r from-emerald-500/20 via-teal-500/20 to-emerald-500/10 hover:from-emerald-500/30 hover:to-teal-500/30 text-emerald-300 border border-emerald-500/40 hover:border-emerald-400 rounded-xl transition-all shadow-md shadow-emerald-950/40 cursor-pointer group flex items-center gap-1.5 font-bold text-xs"
              title="Comando de Voz com Inteligência Artificial e Reconhecimento Multimodal (Fotos, Câmera, Documentos)"
            >
              <Mic className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform animate-pulse" />
              <span className="hidden sm:inline">Voz & IA</span>
            </button>

            {/* Settings Gear Button */}
            <button
              id="btn-header-settings-gear"
              type="button"
              onClick={() => setIsHelpModalOpen(true)}
              className="p-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-emerald-400 border border-zinc-700/80 hover:border-emerald-500/50 rounded-xl transition-all shadow-md cursor-pointer group flex items-center justify-center"
              title="Menu de Ajuda, Configurações, IA, Suporte e Opções"
            >
              <Settings className="w-5 h-5 text-zinc-400 group-hover:text-emerald-400 group-hover:rotate-45 transition-all" />
            </button>
          </div>
        </div>
      </header>

      <ExcelImportModal
        isOpen={isExcelImportOpen}
        onClose={() => setIsExcelImportOpen(false)} onBack={() => { setIsExcelImportOpen(false); setIsHelpModalOpen(true); }}
        onImportData={handleExcelImport}
        carProfile={carProfile}
      />

      {isMultimodalAiOpen && (
        <MultimodalAiModal
          isOpen={isMultimodalAiOpen}
          onClose={() => setIsMultimodalAiOpen(false)}
          initialMode={multimodalInitialMode}
          logs={logs}
          selectedDate={formDate || `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`}
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          carProfile={carProfile}
          onApplyData={handleApplyMultimodalData}
          onConflictDetected={handleConflictDetected}
        />
      )}

      {isConflictModalOpen && conflictData && (
        <ConflictResolverModal
          isOpen={isConflictModalOpen}
          onClose={() => setIsConflictModalOpen(false)}
          conflictData={conflictData}
          onConfirmResolution={handleResolveConflict}
        />
      )}

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8 pb-32 sm:pb-36">

        {/* Sweep Notification Banner */}
        {sweepNotification && (
          <div className="bg-sky-950/80 border border-sky-500/50 p-4 rounded-2xl flex items-center justify-between text-sky-200 text-xs shadow-xl shadow-sky-500/10 animate-fade-in">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-sky-400 shrink-0" />
              <span className="font-semibold leading-relaxed">{sweepNotification}</span>
            </div>
            <button
              onClick={() => setSweepNotification(null)}
              className="p-1.5 hover:bg-sky-900/60 rounded-lg text-sky-400 hover:text-sky-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB: ENTRADAS (Histórico de Atividades e Lançamentos Dia a Dia) */}
        {activeTab === 'entradas' && (
          <section className="bg-zinc-900/80 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg transition-all">
            <button
              type="button"
              onClick={() => setIsHistorySectionOpen(!isHistorySectionOpen)}
              className="w-full flex items-center justify-between p-5 bg-zinc-900 hover:bg-zinc-850 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-zinc-100 flex items-center gap-2">
                    Histórico de Atividades & Entradas
                  </h3>
                  <p className="text-xs text-zinc-400 font-sans">
                    {isAllYear 
                      ? `Detalhamento de todos os ${filteredLogs.length} lançamentos do ano de ${selectedYear}.` 
                      : `Detalhamento dia a dia dos lançamentos de ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}.`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-mono font-bold text-zinc-400">
                  {filteredLogs.length} registros
                </span>
                <div className="p-1.5 bg-zinc-800 rounded-lg text-zinc-400">
                  {isHistorySectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </div>
              </div>
            </button>

          {isHistorySectionOpen && (
            <div className="p-6 border-t border-zinc-800/80 space-y-4">
              <div className="overflow-x-auto overflow-y-auto max-h-[550px] relative rounded-xl scrollbar-thin scrollbar-thumb-zinc-800 scrollbar-track-transparent outline-none focus:outline-none">
            <table className="w-full text-left border-collapse text-xs min-w-[1200px] outline-none">
              <thead>
                <tr className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider outline-none">
                  <th className="py-3 px-3 sticky top-0 left-0 z-30 bg-[#121215] border-b border-r border-zinc-800">Data</th>
                  <th className="py-3 px-3 text-center sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Status</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">KM Rodados</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Bateria Rest.</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">{carProfile.vehicleType === 'eletrico' ? 'Custo Bateria' : 'Custo Combustível'}</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Diária Carro</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">
                    <div className="flex items-center justify-end gap-1.5 group/th">
                      <span>Desp. Extras Carro</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClearMonthCarExpenses(selectedMonth, selectedYear);
                        }}
                        className="opacity-0 group-hover/th:opacity-100 p-1 text-zinc-500 hover:text-rose-400 hover:bg-zinc-800/80 rounded transition-all cursor-pointer"
                        title={`Zerar / Limpar Despesas Extras Fantasma de ${MONTH_NAMES[selectedMonth - 1]}/${selectedYear}`}
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    </div>
                  </th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Alimentação</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Qtd 99</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Lucro 99</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Qtd Uber</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Lucro Uber</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Qtd Part.</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Lucro Part.</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800 text-emerald-400">Recompensas</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800 text-amber-400" title="Recebidos Anjo: não soma no faturamento do dia, conta no consolidado do mês">
                    <div>Anjo</div>
                    <div className="text-[8px] font-normal text-amber-500/70 lowercase">recebidos</div>
                  </th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800 text-blue-400">Fat. Bruto</th>
                  <th className="py-3 px-3 text-right sticky top-0 z-20 bg-[#121215] border-b border-zinc-800 text-emerald-400">Resultado Líquido</th>
                  <th className="py-3 px-3 text-center sticky top-0 z-20 bg-[#121215] border-b border-zinc-800">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-850 text-zinc-300">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={19} className="py-12 text-center text-zinc-500">
                      Nenhum dia lançado neste mês. Clique em "Registrar Dia" para começar.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map(log => {
                    const uTotal = getUberTotal(log.appUber);
                    const nTotal = get99Total(log.app99);
                    const pTotal = log.appParticular?.earnings || 0;
                    const recomp = log.recompensasExtra || 0;
                    const anjo = (log.anjo !== undefined ? log.anjo : (log.outrasFontes || 0));
                    // Anjo conta como recebidos: não soma no dia, sim conta no consolidado do mês
                    const gross = uTotal + nTotal + pTotal + recomp;

                    const carExpensesSum = (Object.values(log.carExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
                    const foodExpensesSum = (Object.values(log.foodExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
                    const otherCosts = (log.diariaCarro || 0) + carExpensesSum + foodExpensesSum;

                    const net = gross - ((log.custoEnergia || 0) + otherCosts);
                    const isHighlighted = highlightedRowId === log.id;
                    const isOff = Boolean(log.isDayOff);
                    const workedOnOffDay = isOff && (gross > 0 || (log.kmRodado || 0) > 0);
                    
                    return (
                      <tr 
                        key={log.id} 
                        onClick={() => setHighlightedRowId(isHighlighted ? null : log.id)}
                        onDoubleClick={() => openModalForDate(log.date)}
                        className={`group transition-all duration-150 cursor-pointer select-none outline-none ${
                          isHighlighted 
                            ? 'bg-[#0d2c20] text-white font-semibold' 
                            : 'hover:bg-zinc-850/35 text-zinc-300'
                        }`}
                      >
                        <td className={`py-3 px-3 sticky left-0 z-10 border-r border-zinc-800 transition-all duration-150 ${
                          isHighlighted 
                            ? 'bg-[#0e3b2b] text-emerald-300 font-bold border-l-4 border-l-emerald-400' 
                            : 'bg-[#121215] group-hover:bg-zinc-850/40 text-zinc-300'
                        }`}>
                          <div className={`font-bold ${isHighlighted ? 'text-emerald-300' : 'text-zinc-100'}`}>
                            {log.date.split('-').reverse().slice(0, 2).join('/')}
                          </div>
                          <div className={`text-[10px] ${isHighlighted ? 'text-blue-400 font-semibold' : 'text-zinc-550'}`}>
                            {WEEK_DAYS[new Date(log.date + 'T00:00:00').getDay()]}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          {workedOnOffDay ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 uppercase">
                              Folga Trabalhada
                            </span>
                          ) : isOff ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30 uppercase">
                              Folga
                            </span>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/10 uppercase">
                              Trabalhado
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-300">
                          {formatKM(log.kmRodado)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-300">
                          {log.sobrouBateria !== null && log.sobrouBateria !== undefined && log.sobrouBateria >= 0 ? `${log.sobrouBateria}%` : '-'}
                        </td>
                        <td
                          className="py-3 px-3 text-right font-mono text-amber-500/90"
                          title={
                            (log.recargaRua || 0) > 0
                              ? `Casa (100% → ${log.sobrouBateria ?? '-'}%): ${formatBRL(Math.max(0, (log.custoEnergia || 0) - (log.recargaRua || 0)))} | Recarga na rua: ${formatBRL(log.recargaRua || 0)}`
                              : undefined
                          }
                        >
                          <div>{formatBRL(log.custoEnergia)}</div>
                          {(log.recargaRua || 0) > 0 && (
                            <div className="text-[9px] text-emerald-400/90 font-semibold leading-tight">
                              +{formatBRL(log.recargaRua || 0)} rua
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-400">
                          {formatBRL(log.diariaCarro)}
                        </td>
                        <td 
                          className="py-3 px-3 text-right font-mono text-zinc-400"
                          title={
                            carExpensesSum > 0 
                              ? `Detalhamento: Lava-jato: ${formatBRL(log.carExpenses?.wash || 0)} | Pedágio: ${formatBRL(log.carExpenses?.toll || 0)} | Aspiraç.: ${formatBRL(log.carExpenses?.parking || 0)} | Recarga Ext.: ${formatBRL(log.carExpenses?.publicCharging || 0)} | Manutenção: ${formatBRL(log.carExpenses?.maintenance || 0)} | Outros: ${formatBRL(log.carExpenses?.other || 0)}`
                              : 'Sem despesas extras de carro'
                          }
                        >
                          {formatBRL(carExpensesSum)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-400">
                          {formatBRL(foodExpensesSum)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-400">
                          {log.app99.rides > 0 ? log.app99.rides : (nTotal > 0 ? Math.max(1, Math.round(nTotal / 22)) : 0)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-400">
                          {formatBRL(nTotal)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-400">
                          {log.appUber.rides > 0 ? log.appUber.rides : (uTotal > 0 ? Math.max(1, Math.round(uTotal / 23)) : 0)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-400">
                          {formatBRL(uTotal)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-400">
                          {pTotal > 0 ? (log.appParticular.rides > 0 ? log.appParticular.rides : Math.max(1, Math.round(pTotal / 35))) : 0}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-zinc-400">
                          {formatBRL(pTotal)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-emerald-400/90 font-medium">
                          {recomp ? formatBRL(recomp) : '-'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-amber-400 font-medium" title="Recebido (não soma no dia, conta no consolidado do mês)">
                          {anjo ? formatBRL(anjo) : '-'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-blue-400 font-semibold">
                          {formatBRL(gross)}
                        </td>
                        <td className={`py-3 px-3 text-right font-mono font-bold ${net >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {formatBRL(net)}
                        </td>
                        <td className="py-3 px-3 text-center min-w-[130px]">
                          {tableDeleteStage?.date === log.date ? (
                            <div className="flex items-center justify-center gap-1 bg-red-950/90 border border-red-500/60 p-1 rounded-lg animate-fadeIn">
                              {tableDeleteStage.stage === 1 && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (log.kmRodado > 0) {
                                      setCarProfile(prev => ({
                                        ...prev,
                                        currentKm: Math.max(0, Math.round((prev.currentKm || 0) - log.kmRodado))
                                      }));
                                    }
                                    const [y, m, d] = log.date.split('-').map(Number);
                                    const monthKey = `${y}-${String(m).padStart(2, '0')}`;
                                    const customDays = carProfile.customWorkDays?.[monthKey] || [];
                                    const { dailyRate } = getMonthWorkDaysAndRate(y, m, getEffectiveMonthlyCost(y, m), customDays);
                                    const isWorkingDay = customDays.length > 0 ? customDays.includes(d) : (new Date(log.date + 'T00:00:00').getDay() !== 0);

                                    const defValKwh = carProfile.vehicleType === 'eletrico' ? (carProfile.kwhCostRate || 1.05) : 5.80;
                                    const defCap = carProfile.vehicleType === 'eletrico' ? (carProfile.batteryCapacityKwh || 53.6) : 50;

                                    const zeroedLog: DailyLog = {
                                      id: log.date,
                                      date: log.date,
                                      isDayOff: !isWorkingDay,
                                      sobrouBateria: 0,
                                      valorKwh: defValKwh,
                                      capacidadeBateria: defCap,
                                      kmRodado: 0,
                                      custoEnergia: 0,
                                      diariaCarro: isWorkingDay ? (dailyRate || 0) : 0,
                                      carExpenses: { wash: 0, toll: 0, maintenance: 0, parking: 0, publicCharging: 0, other: 0 },
                                      foodExpenses: { lunch: 0, dinner: 0, snacks: 0, coffee: 0 },
                                      app99: { rides: 0, earnings: 0, bonus: 0 },
                                      appUber: { rides: 0, earnings: 0, bonus: 0 },
                                      appParticular: { rides: 0, earnings: 0 },
                                      recompensasExtra: 0,
                                      outrasFontes: 0,
                                      exibirNoGeral: true
                                    };
                                    setLogs(prev => {
                                      const filtered = prev.filter(l => l.date !== log.date);
                                      return [...filtered, zeroedLog].sort((a, b) => a.date.localeCompare(b.date));
                                    });
                                    setTableDeleteStage(null);
                                    const dateFormatted = log.date.split('-').reverse().join('/');
                                    setSweepNotification(`Dados do dia ${dateFormatted} foram limpos com sucesso!`);
                                    setTimeout(() => setSweepNotification(null), 4000);
                                  }}
                                  className="px-2 py-0.5 bg-red-600 hover:bg-red-500 text-white text-[9px] font-black rounded cursor-pointer transition-all animate-pulse"
                                  title="Confirmar Exclusão"
                                >
                                  Tem certeza?
                                </button>
                              )}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTableDeleteStage(null);
                                }}
                                className="px-1.5 py-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[9px] font-bold rounded cursor-pointer transition-all"
                                title="Cancelar"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openModalForDate(log.date);
                                }}
                                className="px-2 py-1 text-[10px] font-bold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700/60 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                                title="Editar lançamento"
                              >
                                <Pencil className="w-3 h-3 text-emerald-400" />
                                <span>Editar</span>
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTableDeleteStage({ date: log.date, stage: 1 });
                                }}
                                className="p-1 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                title="Excluir Lançamento"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {filteredLogs.length > 0 && (
                <tfoot className="bg-[#101114] border-t-2 border-zinc-750 font-mono text-[11px] font-extrabold text-zinc-200">
                  <tr>
                    <td className="py-3 px-3 sticky left-0 z-10 bg-[#101114] border-r border-zinc-800 text-emerald-400 uppercase">
                      TOTAL MÊS
                    </td>
                    <td className="py-3 px-3 text-center text-zinc-400 font-sans text-[10px]">
                      {totalWorkingDays}d Trab / {totalOffDays}d Folga
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-200">
                      {formatKM(totalKM)}
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-500 font-sans text-[10px]">
                      -
                    </td>
                    <td className="py-3 px-3 text-right text-amber-400">
                      {formatBRL(totalEnergyCost)}
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-300">
                      {formatBRL(totalCarRental)}
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-300">
                      {formatBRL(totalCarExpenses)}
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-300">
                      {formatBRL(totalFoodExpenses)}
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-400">
                      {app99Rides}
                    </td>
                    <td className="py-3 px-3 text-right text-blue-400">
                      {formatBRL(app99Total)}
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-400">
                      {uberRides}
                    </td>
                    <td className="py-3 px-3 text-right text-emerald-400">
                      {formatBRL(uberTotal)}
                    </td>
                    <td className="py-3 px-3 text-right text-zinc-400">
                      {particularRides}
                    </td>
                    <td className="py-3 px-3 text-right text-purple-400">
                      {formatBRL(particularTotal)}
                    </td>
                    <td className="py-3 px-3 text-right text-emerald-300">
                      {formatBRL(totalRecompensas)}
                    </td>
                    <td className="py-3 px-3 text-right text-amber-400 font-bold" title="Total acumulado de Anjo recebidos no mês">
                      {formatBRL(totalAnjo)}
                    </td>
                    <td className="py-3 px-3 text-right text-emerald-400 font-black text-xs" title={`Consolidado do Mês: Trabalho (${formatBRL(totalOperationalEarnings)}) + Anjo (${formatBRL(totalAnjo)})`}>
                      <div>{formatBRL(totalGrossEarnings)}</div>
                      {totalAnjo > 0 && (
                        <div className="text-[8px] font-normal text-zinc-400 font-sans" title="Apenas corridas e bônus operacionais">
                          Op: {formatBRL(totalOperationalEarnings)}
                        </div>
                      )}
                    </td>
                    <td className={`py-3 px-3 text-right font-black text-xs ${totalDailyNet >= 0 ? 'text-emerald-400' : 'text-rose-500'}`}>
                      <div title="Soma exata das linhas da tabela">{formatBRL(totalDailyNet)}</div>
                      {totalFixedExpenses > 0 && (
                        <div className={`text-[9px] font-sans font-normal ${realNetEarnings >= 0 ? 'text-emerald-400/80' : 'text-rose-400'}`} title="Lucro líquido no bolso após deduzir despesas fixas do mês">
                          Líq. Real: {formatBRL(realNetEarnings)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center text-zinc-600">-</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </section>
  )}

  {/* TAB: VISÃO GERAL */}
  {activeTab === 'visao-geral' && (
    <>


        {/* Dashboard Analytics Section */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Calendar Heatmap/Overview Grid (Span 8/12) */}
          <div 
            onTouchStart={handleCalendarTouchStart}
            onTouchEnd={handleCalendarTouchEnd}
            className="lg:col-span-8 bg-zinc-900/80 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg transition-all touch-pan-y"
          >
            <div className="w-full flex items-center justify-between p-3 bg-zinc-900 border-b border-zinc-800/80">
                <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                  <CalendarIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                    {isAllYear ? `Resumo Mês a Mês (${selectedYear})` : 'Agenda e Ganhos Diários'}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {isAllYear 
                      ? 'Clique em qualquer mês para ver os detalhes diários ou alterar o período.' 
                      : ''}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAllYear(!isAllYear)}
                className="text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-3 py-1.5 rounded-lg transition-all"
              >
                {isAllYear ? 'Ver Mês Atual' : 'Ver Calendário Completo'}
              </button>
            </div>

            <div className="p-3 sm:p-4 space-y-2">
                <div className="flex justify-between items-center">
                  {!isAllYear && ( <></> )}
                </div>

                {isAllYear ? (
                  <div className="space-y-3 pt-2">
                    {/* Consolidated Annual Summary Bar */}
                    {(() => {
                      let yearOpGross = 0;
                      let yearGross = 0;
                      let yearAnjo = 0;
                      let yearTotalCosts = 0;
                      let yearNet = 0;
                      let activeMonthsCount = 0;

                      for (let m = 1; m <= 12; m++) {
                        const mLogs = logs.filter(l => {
                          const [y, mNum] = l.date.split('-').map(Number);
                          return y === selectedYear && mNum === m;
                        });
                        if (mLogs.length === 0) continue;

                        let mOpGross = 0;
                        let mGross = 0;
                        let mCosts = 0;
                        let mAnjo = 0;
                        let mRides = 0;
                        mLogs.forEach(l => {
                          if (l.exibirNoGeral !== false) {
                            const uTotal = getUberTotal(l.appUber);
                            const nTotal = get99Total(l.app99);
                            const pTotal = (l.appParticular?.earnings || 0);
                            const dayAnjo = l.anjo !== undefined ? l.anjo : (l.outrasFontes || 0);
                            const dayOp = uTotal + nTotal + pTotal + (l.recompensasExtra || 0);
                            mAnjo += dayAnjo;
                            mOpGross += dayOp;
                            mGross += dayOp + dayAnjo;
                            mRides += ((l.appUber?.rides || 0) + (l.app99?.rides || 0) + (l.appParticular?.rides || 0));
                          }
                          const dayCarExp = (Object.values(l.carExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
                          const dayFoodExp = (Object.values(l.foodExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
                          mCosts += (l.custoEnergia || 0) + (l.diariaCarro || 0) + dayCarExp + dayFoodExp;
                        });

                        // Se o mês não teve faturamento operacional e nem corridas (mês futuro/não trabalhado), NÃO entra no acumulado!
                        if (mOpGross === 0 && mRides === 0) {
                          continue;
                        }

                        activeMonthsCount++;

                        const mKeyPadded = `${selectedYear}-${String(m).padStart(2, '0')}`;
                        const mKeyUnpadded = `${selectedYear}-${m}`;
                        const mFixedList = fixedExpensesByMonth[mKeyPadded] || fixedExpensesByMonth[mKeyUnpadded] || [];
                        const mFixedSum = mFixedList.reduce((sum, item) => sum + item.value, 0);
                        const mLogsDiariaSum = mLogs.reduce((acc, l) => acc + (l.diariaCarro || 0), 0);
                        const mEffectiveFixed = mFixedSum > 0 ? mFixedSum : mLogsDiariaSum;
                        const mTotalCosts = (mCosts - mLogsDiariaSum) + mEffectiveFixed;
                        const mNet = mOpGross - mTotalCosts;

                        yearOpGross += mOpGross;
                        yearGross += mGross;
                        yearAnjo += mAnjo;
                        yearTotalCosts += mTotalCosts;
                        yearNet += mNet;
                      }

                      if (activeMonthsCount === 0) return null;

                      return (
                        <div className="bg-gradient-to-r from-emerald-950/40 via-zinc-900 to-zinc-900 border border-emerald-500/30 rounded-xl p-3 sm:p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-zinc-800/80">
                            <span className="text-xs font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                              <span>📊</span> Acumulado de {selectedYear} ({activeMonthsCount} {activeMonthsCount === 1 ? 'mês' : 'meses ativos'})
                            </span>
                            <span className="text-[11px] font-mono text-zinc-400">
                              Entradas Apps: <strong className="text-blue-400">{formatBRL(yearOpGross)}</strong>
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-center">
                            <div className="bg-zinc-950/70 p-2.5 rounded-lg border border-zinc-850">
                              <span className="text-[10px] text-zinc-400 block font-sans font-medium">Faturamento Apps</span>
                              <span className="text-xs sm:text-sm font-black text-blue-400">{formatBRL(yearOpGross)}</span>
                              <span className="text-[9px] text-zinc-500 block font-sans">Corridas + Bônus</span>
                            </div>
                            <div className="bg-zinc-950/70 p-2.5 rounded-lg border border-zinc-850">
                              <span className="text-[10px] text-zinc-400 block font-sans font-medium">Custos Operacionais</span>
                              <span className="text-xs sm:text-sm font-black text-amber-400">{formatBRL(yearTotalCosts)}</span>
                              <span className="text-[9px] text-zinc-500 block font-sans">Variáveis + Fixos</span>
                            </div>
                            <div className="bg-zinc-950/70 p-2.5 rounded-lg border border-emerald-500/40 col-span-2 sm:col-span-1">
                              <span className="text-[10px] text-emerald-400 block font-sans font-bold">Lucro Líquido Acumulado</span>
                              <span className={`text-xs sm:text-sm font-black ${yearNet >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                {formatBRL(yearNet)}
                              </span>
                              <span className="text-[9px] text-emerald-500/80 block font-sans">Apps - Custos</span>
                            </div>
                          </div>
                          {yearAnjo > 0 && (
                            <div className="mt-2.5 pt-2 border-t border-amber-500/30 bg-amber-950/20 p-2.5 rounded-lg flex items-center justify-between text-xs font-mono">
                              <span className="text-amber-400 font-bold flex items-center gap-1 font-sans">
                                <span>👼</span> Anjo Recebido:
                              </span>
                              <span className="font-black text-amber-300">{formatBRL(yearAnjo)}</span>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {Array.from({ length: 12 }, (_, i) => {
                        const mNum = i + 1;
                        const mLogs = logs.filter(l => {
                          const [y, m] = l.date.split('-').map(Number);
                          return y === selectedYear && m === mNum;
                        });
                        if (mLogs.length === 0) return null;

                        let mOpGross = 0;
                        let mGross = 0;
                        let mCosts = 0;
                        let mRides = 0;
                        let mAnjo = 0;
                        mLogs.forEach(l => {
                          if (l.exibirNoGeral !== false) {
                            const uTotal = getUberTotal(l.appUber);
                            const nTotal = get99Total(l.app99);
                            const pTotal = l.appParticular?.earnings || 0;
                            const dayAnjo = l.anjo !== undefined ? l.anjo : (l.outrasFontes || 0);
                            const dayOp = uTotal + nTotal + pTotal + (l.recompensasExtra || 0);
                            mAnjo += dayAnjo;
                            mOpGross += dayOp;
                            mGross += dayOp + dayAnjo;
                            mRides += (l.appUber?.rides || 0) + (l.app99?.rides || 0) + (l.appParticular?.rides || 0);
                          }
                          const dayCarExp = (Object.values(l.carExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
                          const dayFoodExp = (Object.values(l.foodExpenses || {}) as number[]).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
                          mCosts += (l.custoEnergia || 0) + (l.diariaCarro || 0) + dayCarExp + dayFoodExp;
                        });

                        const hasActivity = mOpGross > 0 || mRides > 0;
                        const mKeyPadded = `${selectedYear}-${String(mNum).padStart(2, '0')}`;
                        const mKeyUnpadded = `${selectedYear}-${mNum}`;
                        const mFixedList = fixedExpensesByMonth[mKeyPadded] || fixedExpensesByMonth[mKeyUnpadded] || [];
                        const mFixedSum = mFixedList.reduce((sum, item) => sum + item.value, 0);

                        const mLogsDiariaSum = mLogs.reduce((acc, l) => acc + (l.diariaCarro || 0), 0);
                        const mEffectiveFixed = mFixedSum > 0 ? mFixedSum : mLogsDiariaSum;
                        const mTotalCosts = hasActivity ? ((mCosts - mLogsDiariaSum) + mEffectiveFixed) : 0;
                        const mNet = hasActivity ? (mOpGross - mTotalCosts) : 0; // Lucro líquido = Faturamento Apps - Custos (Anjo não soma ao lucro)

                        return (
                          <div 
                            key={mNum}
                            onClick={() => {
                              setSelectedMonth(mNum);
                              setIsAllYear(false);
                            }}
                            className="bg-zinc-950/70 border border-zinc-800 hover:border-emerald-500/50 p-3 rounded-xl cursor-pointer transition-all hover:scale-[1.02] space-y-1.5 group"
                          >
                            <div className="flex justify-between items-center">
                              <span className="text-xs font-black text-emerald-400 group-hover:text-emerald-300">{MONTH_NAMES[i]}</span>
                              <span className="text-[10px] bg-zinc-850 px-2 py-0.5 rounded-md text-zinc-400 font-mono">{mLogs.length} dias</span>
                            </div>
                            <div className="space-y-0.5 font-mono text-[11px]">
                              <div className="flex justify-between text-zinc-300">
                                <span className="text-zinc-500 text-[10px] font-sans">Faturamento Apps:</span>
                                <span className={`font-bold ${hasActivity ? 'text-blue-400' : 'text-zinc-500'}`}>{formatBRL(mOpGross)}</span>
                              </div>
                              <div className="flex justify-between text-zinc-300">
                                <span className="text-zinc-500 text-[10px] font-sans">Custos Ops:</span>
                                <span className={hasActivity ? 'text-amber-400' : 'text-zinc-500'}>{formatBRL(mTotalCosts)}</span>
                              </div>
                              <div className="flex justify-between border-t border-zinc-850 pt-1 text-[11px] font-bold">
                                <span className="text-zinc-400 text-[10px] font-sans">Lucro Líquido:</span>
                                {hasActivity ? (
                                  <span className={mNet >= 0 ? 'text-emerald-400' : 'text-red-400'}>{formatBRL(mNet)}</span>
                                ) : (
                                  <span className="text-zinc-500 text-[10px] font-sans font-medium italic">Sem atividade</span>
                                )}
                              </div>
                              {mAnjo > 0 && (
                                <div className="flex justify-between text-amber-300 pt-1 border-t border-zinc-850/60 text-[10px]">
                                  <span className="text-amber-400 font-sans flex items-center gap-0.5 font-bold">
                                    <span>👼</span> Anjo:
                                  </span>
                                  <span className="font-bold text-amber-300">{formatBRL(mAnjo)}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* Calendar grid */
                  <div className="space-y-5">
                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2 font-mono text-xs text-center pt-2">
                      {/* Day names */}
                      {['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'].map((wd, i) => (
                        <div key={wd} className={`py-1.5 font-black text-[11px] sm:text-xs tracking-wider ${i === 0 ? 'text-amber-400 font-extrabold' : 'text-zinc-400'}`}>
                          {wd}
                        </div>
                      ))}

                      {/* Offset days */}
                      {Array.from({ length: firstDayIndex }).map((_, idx) => (
                        <div key={`empty-${idx}`} className="min-h-[64px] sm:min-h-[76px] bg-transparent rounded-xl" />
                      ))}

                      {/* Real Month days */}
                      {calendarDays.map((dayData) => {
                        const { day, dateStr, log, isSunday, isOff } = dayData;
                        let gross = log ? (getUberTotal(log.appUber) + get99Total(log.app99) + (log.appParticular?.earnings || 0) + (log.recompensasExtra || 0)) : 0;
                        const dayAnjo = log ? (log.anjo !== undefined ? log.anjo : (log.outrasFontes || 0)) : 0;
                        const carExpensesSum = log ? ((log.carExpenses?.wash || 0) + (log.carExpenses?.toll || 0) + (log.carExpenses?.maintenance || 0) + (log.carExpenses?.parking || 0) + (log.carExpenses?.publicCharging || 0) + (log.carExpenses?.other || 0)) : 0;
                        const foodExpensesSum = log ? ((log.foodExpenses?.lunch || 0) + (log.foodExpenses?.dinner || 0) + (log.foodExpenses?.snacks || 0) + (log.foodExpenses?.coffee || 0)) : 0;
                        const hasActivity = log ? (gross > 0 || dayAnjo > 0 || (log.kmRodado || 0) > 0 || (log.custoEnergia || 0) > 0 || carExpensesSum > 0 || foodExpensesSum > 0) : false;
                        const isTargetHit = gross >= 500;
                        const weekAvgPasses = weekPassesMap.get(dateStr) || false;

                        let dayCardStyle = "";
                        let dayDotColor = "";
                        let dayTextElement = null;
                        let dayNumColor = "text-zinc-400";

                        if (isOff) {
                          dayCardStyle = "bg-amber-950/25 border-amber-500/70 hover:bg-amber-900/35 hover:border-amber-400 shadow-sm shadow-amber-500/10";
                          dayDotColor = "bg-amber-400";
                          dayNumColor = "text-amber-300 font-bold";
                          if (gross > 0) {
                            dayTextElement = <span className="text-amber-400 font-black font-mono whitespace-nowrap">{formatBRL(gross).replace('R$', '').trim()}</span>;
                          } else {
                            dayTextElement = <span className="text-amber-400/90 font-medium text-[9px] sm:text-[10px] uppercase">Folga</span>;
                          }
                        } else if (!hasActivity) {
                          // Dia sem atividade / sem lançamento ainda (neutro e discreto)
                          dayCardStyle = "bg-zinc-950/50 border-zinc-850 hover:bg-zinc-900/60 hover:border-zinc-700/70 transition-all";
                          dayDotColor = "";
                          dayNumColor = "text-zinc-500 font-semibold";
                          dayTextElement = <span className="text-zinc-600 font-mono font-medium text-[10px] sm:text-[11px]">0,00</span>;
                        } else {
                          // Dia de Trabalho com atividade lançada (Independente se é domingo ou não)
                          if (gross >= 500 || weekAvgPasses) {
                            dayCardStyle = "bg-blue-950/40 border-blue-500/80 hover:bg-blue-900/50 hover:border-blue-400 shadow-sm shadow-blue-500/10";
                            dayDotColor = "bg-blue-400";
                            dayTextElement = <span className="text-blue-400 font-black font-mono whitespace-nowrap">{formatBRL(gross).replace('R$', '').trim()}</span>;
                            dayNumColor = "text-blue-300 font-bold";
                          } else {
                            dayCardStyle = "bg-rose-950/40 border-rose-500/80 hover:bg-rose-900/50 hover:border-rose-400 shadow-sm shadow-rose-500/10";
                            dayDotColor = "bg-rose-400";
                            dayTextElement = <span className="text-rose-400 font-black font-mono whitespace-nowrap">{gross > 0 ? formatBRL(gross).replace('R$', '').trim() : '0,00'}</span>;
                            dayNumColor = "text-rose-300 font-bold";
                          }
                        }
                        const isHighlightedByAssistant = highlightedAssistantDates.has(dateStr);
                        if (isHighlightedByAssistant) {
                          dayCardStyle += " ring-2 ring-indigo-400 ring-offset-2 ring-offset-zinc-950 shadow-lg shadow-indigo-500/40 border-indigo-400";
                        }

                        return (
                          <button
                            key={day}
                            onClick={() => openModalForDate(dateStr)}
                            className={`min-h-[64px] sm:min-h-[76px] p-1.5 sm:p-2.5 flex flex-col justify-between items-stretch rounded-xl border text-left transition-all relative overflow-hidden group cursor-pointer ${dayCardStyle}`}
                          >
                            <div className="flex justify-between items-center">
                              <span className={`text-[11px] sm:text-xs font-black ${dayNumColor}`}>{day}</span>
                              <div className="flex items-center gap-1">
                                {dayAnjo > 0 && (
                                  <span className="text-[8px] font-bold text-amber-400 bg-amber-500/10 px-1 rounded border border-amber-500/30" title={`Anjo recebido: ${formatBRL(dayAnjo)} (entra no consolidado do mês)`}>
                                    Anjo
                                  </span>
                                )}
                                {isHighlightedByAssistant ? (
                                  <span className="bg-indigo-500 text-white text-[8px] font-black px-1 rounded animate-bounce">
                                    IA
                                  </span>
                                ) : dayDotColor ? (
                                  <span className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${dayDotColor}`} />
                                ) : (
                                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-800/80" />
                                )}
                              </div>
                            </div>

                            <div className={`${gross >= 1000 ? 'text-[9px] sm:text-[11px]' : 'text-[10px] sm:text-[11px]'} font-black text-right tracking-tight leading-tight`}>
                              {dayTextElement}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Somatória das Semanas breakdown */}
                    {weeklySummaryData.length > 0 && (
                      <div className="pt-4 border-t border-zinc-800 space-y-3">
                        <button
                          type="button"
                          onClick={() => setIsWeeklySummaryOpen(prev => !prev)}
                          className="w-full flex items-center justify-between text-left p-3 rounded-xl bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-800 transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <Coins className="w-4 h-4 text-emerald-400" />
                            <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider">
                              Somatória das Semanas (Média por Dias Trabalhados)
                            </span>
                          </div>
                          {isWeeklySummaryOpen ? (
                            <ChevronUp className="w-4 h-4 text-zinc-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-zinc-400" />
                          )}
                        </button>

                        {isWeeklySummaryOpen && (
                          <div className="space-y-3 animate-in fade-in duration-200">
                            <p className="text-[11px] text-zinc-400 px-1">
                              Cálculo: <strong>Soma Total ÷ Dias Trabalhados</strong> (ou <strong>Seg–Sáb ≥ R$ 3.000</strong>). Dias de Folga entram como bônus na soma sem aumentar o divisor. Se atingir a meta, a semana inteira fica azul.
                            </p>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                              {weeklySummaryData.map((w) => {
                                return (
                                  <div 
                                    key={w.weekIndex}
                                    onClick={() => setSelectedWeekModalData(w)}
                                    className={`p-3.5 rounded-xl border text-xs space-y-2 transition-all cursor-pointer hover:scale-[1.01] hover:border-emerald-500/60 shadow-sm ${
                                      w.passesAvg
                                        ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-300'
                                        : 'bg-zinc-950/60 border-zinc-800 text-zinc-300'
                                    }`}
                                    title="Clique para ver os detalhes completos desta semana"
                                  >
                                    <div className="flex justify-between items-center font-bold">
                                      <span className="text-zinc-200">{w.label}</span>
                                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                                        w.passesAvg 
                                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                                          : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                      }`}>
                                        {w.passesAvg ? 'Média ≥ R$500/dia ✅' : 'Média < R$500/dia 🔴'}
                                      </span>
                                    </div>

                                    <div className="space-y-1 font-mono text-[11px]">
                                      <div className="flex justify-between text-zinc-400">
                                        <span>Seg - Sáb:</span>
                                        <span className="font-bold text-zinc-200">{formatBRL(w.segSabGross)}</span>
                                      </div>
                                      
                                      {w.sundayGross > 0 && (
                                        <div className="flex justify-between text-amber-400 font-bold">
                                          <span>+ Domingo:</span>
                                          <span>+{formatBRL(w.sundayGross)}</span>
                                        </div>
                                      )}

                                      <div className="flex justify-between text-zinc-300 border-t border-zinc-850 pt-1">
                                        <span>Soma Total:</span>
                                        <span className="font-bold">{formatBRL(w.totalGross)}</span>
                                      </div>

                                      <div className="flex justify-between border-t border-zinc-800/80 pt-1.5 font-bold">
                                        <span className="text-zinc-300">Média (÷ {w.weekWorkDays}):</span>
                                        <span className={w.passesAvg ? 'text-emerald-400 font-extrabold text-xs' : 'text-rose-400 font-bold'}>
                                          {formatBRL(w.weeklyAvg)} / dia
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
          </div>

          {/* Right Column Stack (lg:col-span-4) */}
          <div className="lg:col-span-4 space-y-6">
            
            {/* Recharts Analytics Trends */}
            <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg transition-all">
              <div
                onClick={() => setIsAppShareSectionOpen(!isAppShareSectionOpen)}
                className="w-full flex items-center justify-between p-5 bg-zinc-900 hover:bg-zinc-850 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                    <PieChart className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-zinc-100 flex items-center gap-2">
                      Distribuição de Receitas & Custos
                    </h3>
                    <p className="text-xs text-zinc-400 font-sans">Visualização acumulada da operação do mês selecionado.</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsAppShareModalOpen(true);
                    }}
                    className="text-xs font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 rounded-xl border border-emerald-500/30 transition-all cursor-pointer hidden sm:flex items-center gap-1"
                  >
                    <span>Ver em Modal</span>
                  </button>
                  <div className="p-1.5 bg-zinc-800 rounded-lg text-zinc-400">
                    {isAppShareSectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </div>
              </div>

              {isAppShareSectionOpen && (
                <div className="p-6 border-t border-zinc-800/80 space-y-4">
                  {/* Micro app revenue share */}
                  <div className="space-y-4 pt-2">
                    
                    {/* App Share Bars */}
                    <div className="space-y-3">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 block">Faturamento por Canal</span>
                      
                      {/* Uber Share */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-zinc-300 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-400" /> Uber
                          </span>
                          <span className="font-mono">{formatBRL(uberTotal)} <span className="text-zinc-500 font-normal">({uberRides} corr.)</span></span>
                        </div>
                        <div className="h-1.5 w-full bg-zinc-950 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-emerald-400 rounded-full" 
                            style={{ width: `${totalGrossEarnings > 0 ? (uberTotal / totalGrossEarnings) * 100 : 0}%` }} 
                          />
                        </div>
                      </div>

                      {/* 99 App Share */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-zinc-300 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-blue-400" /> 99 App
                          </span>
                          <span className="font-mono">{formatBRL(app99Total)} <span className="text-zinc-500 font-normal">({app99Rides} corr.)</span></span>
                        </div>
                        <div className="h-1.5 w-full bg-zinc-950 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-blue-400 rounded-full" 
                            style={{ width: `${totalGrossEarnings > 0 ? (app99Total / totalGrossEarnings) * 100 : 0}%` }} 
                          />
                        </div>
                      </div>

                      {/* Particular / InDrive Share */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-zinc-300 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-purple-400" /> InDrive / Outros
                          </span>
                          <span className="font-mono">{formatBRL(particularTotal)} <span className="text-zinc-500 font-normal">({particularRides} corr.)</span></span>
                        </div>
                        <div className="h-1.5 w-full bg-zinc-950 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-purple-400 rounded-full" 
                            style={{ width: `${totalGrossEarnings > 0 ? (particularTotal / totalGrossEarnings) * 100 : 0}%` }} 
                          />
                        </div>
                      </div>

                      {/* Recompensas Extras Share (Junto do Trabalho do Dia) */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-emerald-300 flex items-center gap-1.5 font-medium">
                            <span className="w-2 h-2 rounded-full bg-emerald-300" /> Recompensas / Bônus do Dia
                          </span>
                          <span className="font-mono text-emerald-300">{formatBRL(totalRecompensas)}</span>
                        </div>
                        <div className="h-1.5 w-full bg-zinc-950 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-emerald-300 rounded-full" 
                            style={{ width: `${totalGrossEarnings > 0 ? (totalRecompensas / totalGrossEarnings) * 100 : 0}%` }} 
                          />
                        </div>
                      </div>

                      {/* Anjo / Outras Fontes Share */}
                      <div className="space-y-1 pt-2 border-t border-zinc-800/80">
                        <div className="flex justify-between text-xs font-bold">
                          <span className="text-amber-400 flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-amber-400" /> Anjo (Aporte Externo)
                          </span>
                          <span className="font-mono text-amber-400">{formatBRL(totalAnjo)}</span>
                        </div>
                        <div className="h-1.5 w-full bg-zinc-950 rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-amber-400 rounded-full" 
                            style={{ width: `${totalGrossEarnings > 0 ? (totalAnjo / totalGrossEarnings) * 100 : 0}%` }} 
                          />
                        </div>
                      </div>

                    </div>

                    {/* Expense breakdown block */}
                    <div className="border-t border-zinc-800 pt-4 space-y-3">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 block">Composição de Gastos</span>
                      
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                        <div className="bg-zinc-950/60 border border-zinc-850 p-2.5 rounded-xl space-y-0.5">
                          <span className="text-[9px] text-zinc-500 block font-sans">{carProfile.vehicleType === 'eletrico' ? 'ENERGIA (EV)' : 'COMBUSTÍVEL'}</span>
                          <span className="text-zinc-200 font-bold">{formatBRL(totalEnergyCost)}</span>
                        </div>
                        <div className="bg-zinc-950/60 border border-zinc-850 p-2.5 rounded-xl space-y-0.5">
                          <span className="text-[9px] text-zinc-500 block font-sans">
                            {carProfile.tipoPropriedade === 'alugado' ? 'DIÁRIAS DO CARRO' : 'DIÁRIAS (VIRTUAL)'}
                          </span>
                          <span className="text-zinc-200 font-bold">{formatBRL(totalCarRental)}</span>
                        </div>
                        <div className="bg-zinc-950/60 border border-zinc-850 p-2.5 rounded-xl space-y-0.5">
                          <span className="text-[9px] text-zinc-500 block font-sans">DESP. EXTRAS CARRO</span>
                          <span className="text-zinc-200 font-bold">{formatBRL(totalCarExpenses)}</span>
                        </div>
                        <div className="bg-zinc-950/60 border border-zinc-850 p-2.5 rounded-xl space-y-0.5">
                          <span className="text-[9px] text-zinc-500 block font-sans">ALIMENTAÇÃO</span>
                          <span className="text-zinc-200 font-bold">{formatBRL(totalFoodExpenses)}</span>
                        </div>
                      </div>
                    </div>

                  </div>
                </div>
              )}
            </div>

            {/* NEW CARD: Despesas Fixas Mensais */}
            <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg transition-all">
              <button
                type="button"
                onClick={() => setIsFixedExpensesSectionOpen(!isFixedExpensesSectionOpen)}
                className="w-full flex items-center justify-between p-5 bg-zinc-900 hover:bg-zinc-850 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                    <Coins className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-zinc-100 flex items-center gap-2">
                      Despesas Fixas Mensais
                    </h3>
                    <p className="text-xs text-zinc-400 font-sans">Gastos recorrentes, parcelas e tributação do seu negócio.</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {!isFixedExpensesSectionOpen && (
                    <span className="text-xs font-mono font-bold text-zinc-300">
                      {formatBRL(totalFixedExpenses)}
                    </span>
                  )}
                  <div className="p-1.5 bg-zinc-800 rounded-lg text-zinc-400">
                    {isFixedExpensesSectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </div>
              </button>

              {isFixedExpensesSectionOpen && (
                <div className="p-6 border-t border-zinc-800/80 space-y-4">
                  <div className="flex justify-end">
                    {!isAddingFixed && (
                      <button
                        onClick={() => {
                          setEditingFixedId(null);
                          setNewFixedName('');
                          setNewFixedValue('');
                          setNewFixedInstallments('');
                          setIsAddingFixed(true);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/60 rounded-xl text-[11px] font-bold text-zinc-200 transition-all cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-emerald-400" /> Add
                      </button>
                    )}
                  </div>

                  {/* Add/Edit form */}
                  {isAddingFixed && (
                    <form 
                      ref={fixedExpenseFormRef}
                      onSubmit={handleSaveFixedExpense} 
                      className={`border p-3.5 rounded-xl space-y-3 transition-all ${
                        editingFixedId 
                          ? 'bg-emerald-950/20 border-emerald-500/60 shadow-lg shadow-emerald-500/10' 
                          : 'bg-zinc-950/60 border-zinc-850'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="text-[10px] font-extrabold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                          <Pencil className="w-3 h-3" />
                          {editingFixedId ? `Editando: ${newFixedName || 'Despesa'}` : 'Nova Despesa Fixa'}
                        </div>
                        {editingFixedId && (
                          <span className="text-[9px] bg-emerald-500/20 text-emerald-300 font-bold px-2 py-0.5 rounded-full border border-emerald-500/40">
                            Modo Edição Ativo
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[9px] text-zinc-500 block uppercase">Nome</label>
                          <input
                            ref={fixedExpenseInputRef}
                            type="text"
                            placeholder="Ex: IPVA"
                            value={newFixedName}
                            onChange={e => setNewFixedName(e.target.value)}
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:border-emerald-500 font-sans text-zinc-100"
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] text-zinc-500 block uppercase">Valor (R$)</label>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="0,00"
                            value={newFixedValue}
                            onChange={e => handleCurrencyChange(e.target.value, setNewFixedValue)}
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:border-emerald-500 font-mono text-zinc-100"
                            required
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] text-zinc-500 block uppercase">Parcelas / Info (Opcional)</label>
                        <input
                          type="text"
                          placeholder="Ex: 09/12 ou Mensal"
                          value={newFixedInstallments}
                          onChange={e => setNewFixedInstallments(e.target.value)}
                          className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-xs font-semibold focus:outline-none focus:border-emerald-500 font-sans text-zinc-100"
                        />
                      </div>
                      <div className="flex gap-2 pt-1 justify-end">
                        <button
                          type="button"
                          onClick={handleCancelFixedExpenseForm}
                          className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-850 text-zinc-400 text-[10px] font-bold rounded-lg cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-[10px] font-black rounded-lg cursor-pointer transition-all shadow-md"
                        >
                          {editingFixedId ? 'Salvar Alterações' : 'Adicionar Despesa'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Fixed Expenses List Table-like UI */}
                  <div className="space-y-2 max-h-[280px] overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-800 pr-1">
                    {fixedExpenses.length === 0 ? (
                      <p className="text-zinc-500 text-center py-6 text-xs">Nenhuma despesa cadastrada.</p>
                    ) : (
                      fixedExpenses.map(item => (
                        <div 
                          key={item.id} 
                          className={`flex items-center justify-between p-2.5 bg-zinc-950/40 hover:bg-zinc-950/80 border rounded-xl transition-all group ${
                            editingFixedId === item.id ? 'border-emerald-500/80 bg-emerald-950/20 shadow-md shadow-emerald-500/10' : 'border-zinc-850/60'
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-zinc-200">{item.name}</span>
                              {item.installments && (
                                <span className="bg-zinc-800/80 text-zinc-400 border border-zinc-700/30 text-[9px] px-1.5 py-0.5 rounded-md font-mono font-bold">
                                  {item.installments}
                                </span>
                              )}
                              {editingFixedId === item.id && (
                                <span className="text-[9px] font-extrabold text-emerald-400 uppercase bg-emerald-500/10 px-1.5 py-0.5 rounded">
                                  Em edição
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold font-mono text-zinc-200 mr-1">
                              {formatBRL(item.value)}
                            </span>
                            
                            {fixedDeleteStage?.id === item.id ? (
                              <div className="flex items-center gap-1 bg-red-950/90 border border-red-500/60 p-1 rounded-lg animate-fadeIn">
                                {fixedDeleteStage.stage === 1 && (
                                  <button
                                    onClick={() => {
                                      handleDeleteFixedExpense(item.id);
                                      setFixedDeleteStage(null);
                                    }}
                                    className="px-2 py-0.5 bg-red-600 hover:bg-red-500 text-white text-[10px] font-black rounded cursor-pointer animate-pulse"
                                    title="Confirmar Exclusão"
                                  >
                                    Tem certeza?
                                  </button>
                                )}
                                <button
                                  onClick={() => setFixedDeleteStage(null)}
                                  className="px-1.5 py-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-bold rounded cursor-pointer"
                                  title="Cancelar"
                                >
                                  ✕
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  onClick={() => handleStartEditFixedExpense(item)}
                                  className="text-zinc-400 hover:text-emerald-400 p-1.5 hover:bg-emerald-500/10 rounded-lg transition-colors cursor-pointer"
                                  title="Editar despesa"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setFixedDeleteStage({ id: item.id, stage: 1 })}
                                  className="text-zinc-500 hover:text-red-400 p-1.5 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                                  title="Excluir Despesa"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Total Block */}
                  <div className="border-t border-zinc-850 pt-4 space-y-3">
                    <div className="flex justify-between items-center bg-zinc-950/60 border border-zinc-850 p-3 rounded-xl">
                      <div className="space-y-0.5">
                        <span className="text-[10px] text-zinc-500 uppercase font-bold tracking-wider block">Total Despesas Fixas</span>
                        <span className="text-base font-extrabold text-zinc-100 font-mono">{formatBRL(totalFixedExpenses)}</span>
                      </div>
                      <div className="text-right space-y-0.5">
                        <span className="text-[10px] text-zinc-500 uppercase font-bold tracking-wider block">Comprometimento</span>
                        {(() => {
                          const denom = (currentMonthProj?.projGross && currentMonthProj.projGross > totalGrossEarnings) ? currentMonthProj.projGross : (totalGrossEarnings > 0 ? totalGrossEarnings : 1);
                          const pct = (totalFixedExpenses / denom) * 100;
                          return (
                            <span className={`text-xs font-extrabold font-mono ${pct > 50 ? 'text-amber-500' : 'text-zinc-300'}`}>
                              {pct.toFixed(1)}% do fat.
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                </div>
              )}
            </div>

          </div>

        </section>
      </>
    )}

    {/* TAB: CONTAS (Gestão Completa de Contas e Despesas Fixas) */}
    {activeTab === 'contas' && (
      <section id="contas-section" className="space-y-6">
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg transition-all p-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-zinc-800 pb-5">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                <Receipt className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                  Contas & Despesas Fixas
                  <span className="text-xs bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2 py-0.5 rounded-full font-mono font-bold">
                    {fixedExpenses.length} cadastradas
                  </span>
                </h2>
                <p className="text-xs text-zinc-400">
                  Gastos recorrentes, parcelas, IPVA, seguro, MEI e compromissos mensais
                </p>
              </div>
            </div>

            {!isAddingFixed && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    setEditingFixedId(null);
                    setNewFixedName('');
                    setNewFixedValue('');
                    setNewFixedInstallments('');
                    setIsAddingFixed(true);
                  }}
                  className="flex items-center gap-2 px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold rounded-xl text-xs transition-all shadow-md cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[3]" /> Nova Despesa
                </button>
              </div>
            )}
          </div>

          {/* Form & List */}
          <div className="pt-5 space-y-5">
            {/* Form if isAddingFixed */}
            {isAddingFixed && (
              <form 
                ref={fixedExpenseFormRef}
                onSubmit={handleSaveFixedExpense} 
                className={`border p-4 rounded-xl space-y-3 transition-all ${
                  editingFixedId 
                    ? 'bg-emerald-950/20 border-emerald-500/60 shadow-lg shadow-emerald-500/10' 
                    : 'bg-zinc-950/60 border-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="text-xs font-extrabold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Pencil className="w-3.5 h-3.5" />
                    {editingFixedId ? `Editando: ${newFixedName || 'Despesa'}` : 'Cadastrar Nova Despesa Fixa'}
                  </div>
                  {editingFixedId && (
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold px-2.5 py-0.5 rounded-full border border-emerald-500/40">
                      Modo Edição Ativo
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] text-zinc-400 block uppercase font-bold">Nome da Conta / Despesa</label>
                    <input
                      ref={fixedExpenseInputRef}
                      type="text"
                      placeholder="Ex: IPVA, Internet Claro, MEI, Seguro"
                      value={newFixedName}
                      onChange={e => setNewFixedName(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:border-emerald-500 font-sans text-zinc-100"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-zinc-400 block uppercase font-bold">Valor Mensal (R$)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="0,00"
                      value={newFixedValue}
                      onChange={e => handleCurrencyChange(e.target.value, setNewFixedValue)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:border-emerald-500 font-mono text-zinc-100"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-zinc-400 block uppercase font-bold">Parcelas (Ex: 09/12)</label>
                    <input
                      type="text"
                      placeholder="Ex: 09/12"
                      value={newFixedInstallments}
                      onChange={e => setNewFixedInstallments(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:border-emerald-500 font-sans text-zinc-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-zinc-400 block uppercase font-bold">Data Início</label>
                    <input
                      type="month"
                      value={newFixedStartDate}
                      onChange={e => setNewFixedStartDate(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:border-emerald-500 font-sans text-zinc-100"
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-2 justify-end">
                  <button
                    type="button"
                    onClick={handleCancelFixedExpenseForm}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 text-xs font-bold rounded-lg cursor-pointer transition-all"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black rounded-lg cursor-pointer transition-all shadow-md"
                  >
                    {editingFixedId ? 'Salvar Alterações' : 'Salvar Despesa'}
                  </button>
                </div>
              </form>
            )}

            {/* List of expenses */}
            <div className="space-y-2.5">
              {fixedExpenses.length === 0 ? (
                <div className="text-center py-12 bg-zinc-950/40 rounded-xl border border-zinc-800/60 space-y-3">
                  <Receipt className="w-10 h-10 text-zinc-600 mx-auto" />
                  <p className="text-zinc-400 text-sm font-medium">Nenhuma despesa fixa cadastrada no mês de {MONTH_NAMES[selectedMonth - 1]}.</p>
                  <button
                    onClick={() => {
                      setEditingFixedId(null);
                      setNewFixedName('');
                      setNewFixedValue('');
                      setNewFixedInstallments('');
                      setIsAddingFixed(true);
                    }}
                    className="text-xs text-emerald-400 font-bold bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-1.5 rounded-lg border border-emerald-500/30 transition-all cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar Primeira Conta
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {fixedExpenses.map(item => (
                    <div 
                      key={item.id} 
                      className={`flex items-center justify-between p-3.5 bg-zinc-950/60 hover:bg-zinc-950/90 border rounded-xl transition-all group ${
                        editingFixedId === item.id ? 'border-emerald-500/80 bg-emerald-950/20 shadow-md shadow-emerald-500/10' : 'border-zinc-800'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-zinc-100">{item.name}</span>
                          {item.installments && (
                            <span className="bg-zinc-800 text-zinc-400 border border-zinc-700/50 text-[10px] px-2 py-0.5 rounded-md font-mono font-bold">
                              {item.installments}
                            </span>
                          )}
                          {editingFixedId === item.id && (
                            <span className="text-[9px] font-extrabold text-emerald-400 uppercase bg-emerald-500/10 px-2 py-0.5 rounded">
                              Em edição
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-400">
                          {MONTH_NAMES[selectedMonth - 1]} / {selectedYear}
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-extrabold font-mono text-zinc-100">
                          {formatBRL(item.value)}
                        </span>
                        
                        {fixedDeleteStage?.id === item.id ? (
                          <div className="flex items-center gap-1 bg-red-950/90 border border-red-500/60 p-1 rounded-lg animate-fadeIn">
                            {fixedDeleteStage.stage === 1 && (
                              <button
                                onClick={() => {
                                  handleDeleteFixedExpense(item.id);
                                  setFixedDeleteStage(null);
                                }}
                                className="px-2 py-0.5 bg-red-600 hover:bg-red-500 text-white text-[10px] font-black rounded cursor-pointer animate-pulse"
                                title="Confirmar Exclusão"
                              >
                                Tem certeza?
                              </button>
                            )}
                            <button
                              onClick={() => setFixedDeleteStage(null)}
                              className="px-1.5 py-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-bold rounded cursor-pointer"
                              title="Cancelar"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleStartEditFixedExpense(item)}
                              className="text-zinc-400 hover:text-emerald-400 p-1.5 hover:bg-emerald-500/10 rounded-lg transition-colors cursor-pointer"
                              title="Editar despesa"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => setFixedDeleteStage({ id: item.id, stage: 1 })}
                              className="text-zinc-500 hover:text-red-400 p-1.5 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                              title="Excluir despesa"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Total Summary Banner */}
            <div className="border-t border-zinc-800 pt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-zinc-950/60 p-4 rounded-xl border border-zinc-850">
              <div className="space-y-0.5">
                <span className="text-xs text-zinc-400 font-bold uppercase tracking-wider block">Total de Despesas Fixas no Mês</span>
                <span className="text-xl font-black text-emerald-400 font-mono">{formatBRL(totalFixedExpenses)}</span>
              </div>
              <div className="text-left sm:text-right space-y-0.5">
                <span className="text-xs text-zinc-400 font-bold uppercase tracking-wider block">Comprometimento do Faturamento</span>
                {(() => {
                  const denom = (currentMonthProj?.projGross && currentMonthProj.projGross > totalGrossEarnings) ? currentMonthProj.projGross : (totalGrossEarnings > 0 ? totalGrossEarnings : 1);
                  const pct = (totalFixedExpenses / denom) * 100;
                  return (
                    <span className={`text-sm font-extrabold font-mono ${pct > 50 ? 'text-amber-400' : 'text-zinc-200'}`}>
                      {pct.toFixed(1)}% do faturamento projetado
                    </span>
                  );
                })()}
              </div>
            </div>



          </div>
        </div>
      </section>
    )}

    {/* TAB: RELATÓRIOS (Gráficos, Tendências e Análises) */}
    {activeTab === 'relatorios' && (
      <div className="space-y-6">
        {/* Header Summary for Reports */}
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 shadow-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
              <PieChart className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                Relatórios & Análises Financeiras
              </h2>
              <p className="text-xs text-zinc-400">
                {filterStartDate || filterEndDate 
                  ? `Período customizado: ${filterStartDate ? filterStartDate.split('-').reverse().join('/') : 'Início'} até ${filterEndDate ? filterEndDate.split('-').reverse().join('/') : 'Fim'}`
                  : (isAllYear ? `Consolidado anual de ${selectedYear}` : `Mês de ${MONTH_NAMES[selectedMonth - 1]} de ${selectedYear}`)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="bg-zinc-950/80 border border-zinc-800 px-4 py-2 rounded-xl flex items-center justify-between sm:justify-start gap-3 w-full sm:w-auto">
              <span className="text-[11px] text-zinc-400 font-bold uppercase">Margem Líquida</span>
              <span className="text-sm font-black font-mono text-emerald-400">
                {totalGrossEarnings > 0 ? `${((realNetEarnings / totalGrossEarnings) * 100).toFixed(1)}%` : '0.0%'}
              </span>
            </div>
          </div>
        </div>

        {/* Filtro de Despesas por Tópico & Data */}
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 shadow-lg space-y-4">
          
          {/* 1. Date Range Picker Header */}
          <div className="bg-zinc-950/70 border border-zinc-800 p-3.5 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-200 flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-emerald-400" />
                Filtrar por Período de Datas
              </span>
              {(filterStartDate || filterEndDate) && (
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-bold border border-emerald-500/30">
                  Filtro Ativo
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] text-zinc-400 uppercase font-bold">Data Inicial</label>
                <input
                  type="date"
                  value={filterStartDate}
                  onChange={(e) => setFilterStartDate(e.target.value)}
                  className="w-full bg-[#11141a] border border-zinc-800 rounded-lg text-xs py-2 px-2.5 text-zinc-100 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-zinc-400 uppercase font-bold">Data Final</label>
                <input
                  type="date"
                  value={filterEndDate}
                  onChange={(e) => setFilterEndDate(e.target.value)}
                  className="w-full bg-[#11141a] border border-zinc-800 rounded-lg text-xs py-2 px-2.5 text-zinc-100 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setFilterStartDate('');
                  setFilterEndDate('');
                }}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-750 text-zinc-300 text-[10px] font-bold rounded-lg transition-all cursor-pointer"
              >
                Mês Selecionado ({MONTH_NAMES[selectedMonth - 1]})
              </button>
              <button
                type="button"
                onClick={() => {
                  const today = new Date();
                  const pad = (n: number) => String(n).padStart(2, '0');
                  const endDate = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
                  const past = new Date();
                  past.setDate(today.getDate() - 30);
                  const startDate = `${past.getFullYear()}-${pad(past.getMonth() + 1)}-${pad(past.getDate())}`;
                  setFilterStartDate(startDate);
                  setFilterEndDate(endDate);
                }}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-750 text-zinc-300 text-[10px] font-bold rounded-lg transition-all cursor-pointer"
              >
                Últimos 30 Dias
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilterStartDate(`${selectedYear}-01-01`);
                  setFilterEndDate(`${selectedYear}-12-31`);
                }}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-750 text-zinc-300 text-[10px] font-bold rounded-lg transition-all cursor-pointer"
              >
                Ano Todo ({selectedYear})
              </button>
              {(filterStartDate || filterEndDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterStartDate('');
                    setFilterEndDate('');
                  }}
                  className="px-2.5 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold rounded-lg border border-rose-500/30 transition-all cursor-pointer ml-auto"
                >
                  Limpar Datas
                </button>
              )}
            </div>
          </div>

          {/* 2. Topic Selector Buttons */}
          <div className="space-y-2 border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-emerald-400" />
              <h4 className="text-xs font-bold text-zinc-200 uppercase tracking-wider">Tópicos de Despesas</h4>
            </div>

            <div className="space-y-2">
              {/* Geral */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: '🌐 Todos' },
                  { id: 'energia', label: carProfile.vehicleType === 'eletrico' ? '⚡ Energia' : '⛽ Combustível' },
                  { id: 'diaria', label: '🚘 Diária Carro' },
                  { id: 'fixas', label: '📄 Contas Fixas' }
                ].map(topic => (
                  <button
                    key={topic.id}
                    onClick={() => setSelectedExpenseTopicFilter(topic.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      selectedExpenseTopicFilter === topic.id
                        ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                        : 'bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 border border-zinc-700/60'
                    }`}
                  >
                    {topic.label}
                  </button>
                ))}
              </div>

              {/* Alimentação */}
              <div className="bg-zinc-950/40 p-2 rounded-xl border border-zinc-850 space-y-1">
                <span className="text-[10px] font-extrabold text-amber-400 uppercase block tracking-wider">🍴 Alimentação</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'alim_todos', label: 'Tudo de Alimentação' },
                    { id: 'alim_cafe', label: '☕ Café da Manhã' },
                    { id: 'alim_almoco', label: '🍲 Almoço' },
                    { id: 'alim_lanche', label: '🍰 Café da Tarde' },
                    { id: 'alim_jantar', label: '🍔 Jantar' }
                  ].map(topic => (
                    <button
                      key={topic.id}
                      onClick={() => setSelectedExpenseTopicFilter(topic.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        selectedExpenseTopicFilter === topic.id
                          ? 'bg-amber-500 text-zinc-950 font-bold shadow-md shadow-amber-500/20'
                          : 'bg-zinc-900 hover:bg-zinc-850 text-zinc-300 border border-zinc-800'
                      }`}
                    >
                      {topic.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Manutenção & Extras do Carro */}
              <div className="bg-zinc-950/40 p-2 rounded-xl border border-zinc-850 space-y-1">
                <span className="text-[10px] font-extrabold text-cyan-400 uppercase block tracking-wider">🚗 Manutenção & Extras</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'car_todos', label: 'Tudo do Carro' },
                    { id: 'car_aspiracao', label: '🧹 Aspiração' },
                    { id: 'car_pedagio', label: '📍 Pedágios' },
                    { id: 'car_lavajato', label: '🚿 Lava-jato' },
                    { id: 'car_recarga', label: '⚡ Recarga Ext.' },
                    { id: 'car_manutencao', label: '🛠️ Manutenção Extra' },
                    { id: 'car_outros', label: '⚙️ Outros Extra' }
                  ].map(topic => (
                    <button
                      key={topic.id}
                      onClick={() => setSelectedExpenseTopicFilter(topic.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        selectedExpenseTopicFilter === topic.id
                          ? 'bg-cyan-500 text-zinc-950 font-bold shadow-md shadow-cyan-500/20'
                          : 'bg-zinc-900 hover:bg-zinc-850 text-zinc-300 border border-zinc-800'
                      }`}
                    >
                      {topic.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 3. Filtered Results View */}
          {(() => {
            const activeLogs = (filterStartDate || filterEndDate)
              ? logs.filter(l => (!filterStartDate || l.date >= filterStartDate) && (!filterEndDate || l.date <= filterEndDate))
              : filteredLogs;

            const formatD = (dStr: string) => dStr.split('-').reverse().join('/');

            // Render subtopic content
            if (selectedExpenseTopicFilter === 'all') {
              let totEng = 0;
              let totDia = 0;
              let totFood = 0;
              let totCar = 0;
              activeLogs.forEach(l => {
                totEng += (l.custoEnergia || 0);
                totDia += (l.diariaCarro || 0);
                totFood += (l.foodExpenses?.lunch || 0) + (l.foodExpenses?.dinner || 0) + (l.foodExpenses?.snacks || 0) + (l.foodExpenses?.coffee || 0);
                totCar += (l.carExpenses?.wash || 0) + (l.carExpenses?.toll || 0) + (l.carExpenses?.maintenance || 0) + (l.carExpenses?.parking || 0) + (l.carExpenses?.publicCharging || 0) + (l.carExpenses?.other || 0);
              });
              const totalAll = totEng + totDia + totFood + totCar + totalFixedExpenses;

              return (
                <div className="space-y-3 pt-1">
                  <div className="flex justify-between items-center bg-zinc-950/80 p-3 rounded-xl border border-zinc-800">
                    <span className="text-xs font-bold text-zinc-200">Soma de Todas as Despesas Filtradas:</span>
                    <span className="font-mono text-sm font-black text-emerald-400">{formatBRL(totalAll)}</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                    <div className="bg-zinc-950/60 p-2.5 rounded-xl border border-zinc-850 space-y-1">
                      <span className="text-[10px] text-zinc-500 font-sans block">ENERGIA</span>
                      <span className="font-bold text-amber-400">{formatBRL(totEng)}</span>
                    </div>
                    <div className="bg-zinc-950/60 p-2.5 rounded-xl border border-zinc-850 space-y-1">
                      <span className="text-[10px] text-zinc-500 font-sans block">DIÁRIAS CARRO</span>
                      <span className="font-bold text-blue-400">{formatBRL(totDia)}</span>
                    </div>
                    <div className="bg-zinc-950/60 p-2.5 rounded-xl border border-zinc-850 space-y-1">
                      <span className="text-[10px] text-zinc-500 font-sans block">ALIMENTAÇÃO</span>
                      <span className="font-bold text-orange-400">{formatBRL(totFood)}</span>
                    </div>
                    <div className="bg-zinc-950/60 p-2.5 rounded-xl border border-zinc-850 space-y-1">
                      <span className="text-[10px] text-zinc-500 font-sans block">EXTRAS CARRO</span>
                      <span className="font-bold text-cyan-400">{formatBRL(totCar)}</span>
                    </div>
                  </div>
                </div>
              );
            }

            if (selectedExpenseTopicFilter === 'energia') {
              const list = activeLogs.filter(l => (l.custoEnergia || 0) > 0);
              const total = list.reduce((a, b) => a + (b.custoEnergia || 0), 0);
              return (
                <div className="space-y-3">
                  <div className="flex justify-between items-center bg-zinc-950/60 p-3 rounded-xl border border-zinc-850">
                    <span className="text-xs font-bold text-zinc-300">Total de {carProfile.vehicleType === 'eletrico' ? 'Energia / Recargas' : 'Combustível'}:</span>
                    <span className="font-mono text-sm font-black text-amber-400">{formatBRL(total)}</span>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {list.map(l => (
                      <div key={l.date} className="flex justify-between items-center text-xs p-2.5 bg-zinc-950/40 rounded-lg border border-zinc-850">
                        <span className="font-mono text-zinc-300 font-bold">{formatD(l.date)}</span>
                        <span className="font-mono font-bold text-amber-400">{formatBRL(l.custoEnergia)}</span>
                      </div>
                    ))}
                    {list.length === 0 && <p className="text-xs text-zinc-500 text-center py-4">Nenhum registro encontrado no período.</p>}
                  </div>
                </div>
              );
            }

            if (selectedExpenseTopicFilter === 'diaria') {
              const list = activeLogs.filter(l => (l.diariaCarro || 0) > 0);
              const total = list.reduce((a, b) => a + (b.diariaCarro || 0), 0);
              return (
                <div className="space-y-3">
                  <div className="flex justify-between items-center bg-zinc-950/60 p-3 rounded-xl border border-zinc-850">
                    <span className="text-xs font-bold text-zinc-300">Total de Diárias do Carro:</span>
                    <span className="font-mono text-sm font-black text-blue-400">{formatBRL(total)}</span>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {list.map(l => (
                      <div key={l.date} className="flex justify-between items-center text-xs p-2.5 bg-zinc-950/40 rounded-lg border border-zinc-850">
                        <span className="font-mono text-zinc-300 font-bold">{formatD(l.date)}</span>
                        <span className="font-mono font-bold text-blue-400">{formatBRL(l.diariaCarro)}</span>
                      </div>
                    ))}
                    {list.length === 0 && <p className="text-xs text-zinc-500 text-center py-4">Nenhum registro encontrado no período.</p>}
                  </div>
                </div>
              );
            }

            // Food Filters
            if (selectedExpenseTopicFilter.startsWith('alim_')) {
              const subKey = selectedExpenseTopicFilter.replace('alim_', '');
              const getVal = (l: DailyLog) => {
                const f = l.foodExpenses || { lunch: 0, dinner: 0, snacks: 0, coffee: 0 };
                if (subKey === 'cafe') return f.snacks || 0;
                if (subKey === 'almoco') return f.lunch || 0;
                if (subKey === 'lanche') return f.coffee || 0;
                if (subKey === 'jantar') return f.dinner || 0;
                return (f.lunch || 0) + (f.dinner || 0) + (f.snacks || 0) + (f.coffee || 0);
              };

              const list = activeLogs.filter(l => getVal(l) > 0);
              const total = list.reduce((a, b) => a + getVal(b), 0);
              const labels: Record<string, string> = {
                todos: 'Tudo de Alimentação',
                cafe: '☕ Café da Manhã',
                almoco: '🍲 Almoço',
                lanche: '🍰 Café da Tarde / Lanches',
                jantar: '🍔 Jantar'
              };

              return (
                <div className="space-y-3">
                  <div className="flex justify-between items-center bg-zinc-950/60 p-3 rounded-xl border border-zinc-850">
                    <span className="text-xs font-bold text-zinc-300">Total - {labels[subKey] || 'Alimentação'}:</span>
                    <span className="font-mono text-sm font-black text-orange-400">{formatBRL(total)}</span>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {list.map(l => (
                      <div key={l.date} className="flex justify-between items-center text-xs p-2.5 bg-zinc-950/40 rounded-lg border border-zinc-850">
                        <span className="font-mono text-zinc-300 font-bold">{formatD(l.date)}</span>
                        <span className="font-mono font-bold text-orange-400">{formatBRL(getVal(l))}</span>
                      </div>
                    ))}
                    {list.length === 0 && <p className="text-xs text-zinc-500 text-center py-4">Nenhum registro encontrado no período.</p>}
                  </div>
                </div>
              );
            }

            // Car Extras Filters
            if (selectedExpenseTopicFilter.startsWith('car_')) {
              const subKey = selectedExpenseTopicFilter.replace('car_', '');
              const getVal = (l: DailyLog) => {
                const c = l.carExpenses || { wash: 0, toll: 0, maintenance: 0, parking: 0, publicCharging: 0, other: 0 };
                if (subKey === 'aspiracao') return c.parking || 0;
                if (subKey === 'pedagio') return c.toll || 0;
                if (subKey === 'lavajato') return c.wash || 0;
                if (subKey === 'recarga') return (c.publicCharging || 0) + (l.recargaRua || 0);
                if (subKey === 'manutencao') return c.maintenance || 0;
                if (subKey === 'outros') return c.other || 0;
                return (c.wash || 0) + (c.toll || 0) + (c.maintenance || 0) + (c.parking || 0) + (c.publicCharging || 0) + (c.other || 0);
              };

              const list = activeLogs.filter(l => getVal(l) > 0);
              const total = list.reduce((a, b) => a + getVal(b), 0);
              const labels: Record<string, string> = {
                todos: 'Tudo de Extras do Carro',
                aspiracao: '🧹 Aspiração',
                pedagio: '📍 Pedágios',
                lavajato: '🚿 Lava-jato / Limpeza',
                recarga: '⚡ Recarga Externa',
                manutencao: '🛠️ Manutenção Extra',
                outros: '⚙️ Outros Extra'
              };

              return (
                <div className="space-y-3">
                  <div className="flex justify-between items-center bg-zinc-950/60 p-3 rounded-xl border border-zinc-850">
                    <span className="text-xs font-bold text-zinc-300">Total - {labels[subKey] || 'Extras do Carro'}:</span>
                    <span className="font-mono text-sm font-black text-cyan-400">{formatBRL(total)}</span>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {list.map(l => (
                      <div key={l.date} className="flex justify-between items-center text-xs p-2.5 bg-zinc-950/40 rounded-lg border border-zinc-850">
                        <span className="font-mono text-zinc-300 font-bold">{formatD(l.date)}</span>
                        <span className="font-mono font-bold text-cyan-400">{formatBRL(getVal(l))}</span>
                      </div>
                    ))}
                    {list.length === 0 && <p className="text-xs text-zinc-500 text-center py-4">Nenhum registro encontrado no período.</p>}
                  </div>
                </div>
              );
            }

            if (selectedExpenseTopicFilter === 'fixas') {
              return (
                <div className="space-y-3">
                  <div className="flex justify-between items-center bg-zinc-950/60 p-3 rounded-xl border border-zinc-850">
                    <span className="text-xs font-bold text-zinc-300">Total de Contas & Despesas Fixas no Mês:</span>
                    <span className="font-mono text-sm font-black text-rose-400">{formatBRL(totalFixedExpenses)}</span>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {fixedExpenses.map(item => (
                      <div key={item.id} className="flex justify-between items-center text-xs p-2.5 bg-zinc-950/40 rounded-lg border border-zinc-850">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-zinc-200">{item.name}</span>
                          {item.installments && (
                            <span className="bg-zinc-800 text-zinc-400 text-[9px] px-1.5 py-0.5 rounded font-mono">{item.installments}</span>
                          )}
                        </div>
                        <span className="font-mono font-bold text-rose-400">{formatBRL(item.value)}</span>
                      </div>
                    ))}
                    {fixedExpenses.length === 0 && (
                      <p className="text-xs text-zinc-500 text-center py-4">Nenhuma despesa fixa cadastrada neste mês.</p>
                    )}
                  </div>
                </div>
              );
            }

            return null;
          })()}
        </div>

        {/* Core KPIs Metrics Grid */}
        <section id="kpi-dashboard" className="bg-zinc-900/80 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg transition-all">
            <div
              onClick={() => setIsKpisSectionOpen(!isKpisSectionOpen)}
              className="w-full flex items-center justify-between p-4 sm:p-5 bg-zinc-900 hover:bg-zinc-850 transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                  <Coins className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-100 uppercase tracking-wider">
                    Indicadores Financeiros (KPIs)
                  </h3>
                  <p className="text-xs text-zinc-400">Faturamento Bruto, Custos Variáveis e Lucro Líquido</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsKpisModalOpen(true);
                  }}
                  className="text-xs font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 rounded-xl border border-emerald-500/30 transition-all cursor-pointer hidden sm:flex items-center gap-1"
                >
                  <span>Ver em Modal</span>
                </button>
                {!isKpisSectionOpen && (
                  <div className="hidden sm:flex items-center gap-2 text-xs font-mono font-bold">
                    <span className="text-blue-400">{formatBRL(totalGrossEarnings)}</span>
                    <span className="text-zinc-600">|</span>
                    <span className={realNetEarnings >= 0 ? 'text-emerald-400' : 'text-red-400'}>{formatBRL(realNetEarnings)}</span>
                  </div>
                )}
                <div className="p-1.5 bg-zinc-800 rounded-lg text-zinc-400">
                  {isKpisSectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </div>
              </div>
            </div>

            {isKpisSectionOpen && (
              <div className="p-4 sm:p-5 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-zinc-950/40">
                {/* Card 1: Gross Revenue */}
                <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl relative overflow-hidden flex flex-col justify-between shadow-md min-w-0">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/[0.02] rounded-full filter blur-2xl pointer-events-none" />
                  <div className="flex justify-between items-center text-zinc-400 mb-2">
                    <span className="text-xs font-semibold tracking-wider uppercase truncate">Faturamento Bruto</span>
                    <Coins className="w-5 h-5 text-emerald-400 shrink-0" />
                  </div>
                  <div>
                    <h3 className="text-xl sm:text-2xl font-black text-blue-400 tracking-tight font-mono truncate" title={formatBRL(totalGrossEarnings)}>
                      {formatBRL(totalGrossEarnings)}
                    </h3>
                    <div className="mt-2.5 pt-2 border-t border-zinc-850/60 space-y-1 text-[11px]">
                      <div className="flex justify-between items-center text-zinc-300 gap-2">
                        <span className="text-zinc-400 font-medium truncate">Trabalho + Recompensas:</span>
                        <span className="font-mono font-bold text-blue-400 shrink-0">{formatBRL(totalOperationalEarnings)}</span>
                      </div>
                      <div className="flex justify-between items-center text-zinc-300 gap-2">
                        <span className="text-amber-400 font-semibold flex items-center gap-1 truncate">
                          Anjo:
                        </span>
                        <span className="font-mono font-bold text-amber-400 shrink-0">{formatBRL(totalAnjo)}</span>
                      </div>
                      <div className="flex justify-between items-center text-[10px] text-zinc-500 pt-1 border-t border-zinc-850/40">
                        <span>{totalRides} Corridas</span>
                        <span className="text-blue-500 font-semibold">
                          {totalRides > 0 ? formatBRL(totalOperationalEarnings / totalRides) + '/corr' : 'R$ 0,00'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card 2: Total Operating Cost */}
                <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl relative overflow-hidden flex flex-col justify-between shadow-md min-w-0">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-red-500/[0.02] rounded-full filter blur-2xl pointer-events-none" />
                  <div className="flex justify-between items-center text-zinc-400 mb-2">
                    <span className="text-xs font-semibold tracking-wider uppercase truncate">Custos Variáveis</span>
                    <Zap className="w-5 h-5 text-amber-500 shrink-0" />
                  </div>
                  <div>
                    <h3 className="text-xl sm:text-2xl font-black text-amber-400 tracking-tight font-mono truncate" title={formatBRL(totalVariableCosts)}>
                      {formatBRL(totalVariableCosts)}
                    </h3>
                    <div className="mt-2.5 pt-2 border-t border-zinc-850/60 space-y-1 text-[11px] text-zinc-400">
                      <div className="flex justify-between items-center gap-2">
                        <span className="truncate">{carProfile.vehicleType === 'eletrico' ? 'Bateria:' : 'Combustível:'}</span>
                        <span className="font-mono font-medium text-zinc-300 shrink-0">{formatBRL(totalEnergyCost)}</span>
                      </div>
                      <div className="flex justify-between items-center gap-2">
                        <span className="truncate">Desp. Extras Carro:</span>
                        <span className="font-mono font-medium text-zinc-300 shrink-0">{formatBRL(totalCarExpenses)}</span>
                      </div>
                      <div className="flex justify-between items-center gap-2">
                        <span className="truncate">Alimentação:</span>
                        <span className="font-mono font-medium text-zinc-300 shrink-0">{formatBRL(totalFoodExpenses)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card 3: Net Income */}
                <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl relative overflow-hidden flex flex-col justify-between shadow-md min-w-0">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/[0.02] rounded-full filter blur-2xl pointer-events-none" />
                  <div className="flex justify-between items-center text-zinc-400 mb-3">
                    <span className="text-xs font-semibold tracking-wider uppercase truncate">Resultado Líquido</span>
                    <DollarSign className="w-5 h-5 text-blue-400 shrink-0" />
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between items-baseline gap-2">
                      <span className="text-[10px] text-zinc-500 font-bold uppercase shrink-0">Operacional:</span>
                      <span className={`text-xs sm:text-sm font-bold font-mono truncate ${netOperational >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {formatBRL(netOperational)}
                      </span>
                    </div>
                    <div className="flex justify-between items-baseline gap-2 pt-1.5 border-t border-zinc-800/60">
                      <span className="text-[10px] text-zinc-300 font-bold uppercase shrink-0">Real Líquido:</span>
                      <span className={`text-xl sm:text-2xl font-black font-mono truncate ${realNetEarnings >= 0 ? 'text-emerald-400' : 'text-rose-500'}`}>
                        {formatBRL(realNetEarnings)}
                      </span>
                    </div>
                    {totalAnjo > 0 && (
                      <div className="flex justify-between items-center pt-1.5 border-t border-amber-500/30 bg-amber-950/20 px-2 py-1 rounded text-amber-300">
                        <span className="text-[10px] text-amber-400 font-bold uppercase shrink-0 flex items-center gap-1 font-sans">
                          <span>👼</span> Anjo (Aporte):
                        </span>
                        <span className="text-xs sm:text-sm font-black font-mono text-amber-300 truncate">
                          {formatBRL(totalAnjo)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-center mt-2 pt-2 border-t border-zinc-850/60 text-[11px] text-zinc-400 gap-2">
                      <span className="truncate">Diárias Carro: {formatBRL(totalCarRental)}</span>
                      <span className="truncate">Fixo Mês: {formatBRL(totalFixedExpenses)}</span>
                    </div>
                  </div>
                </div>

                {/* Card 4: Profit Margin & Efficiency */}
                <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl relative overflow-hidden flex flex-col justify-between shadow-md min-w-0">
                  <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/[0.02] rounded-full filter blur-2xl pointer-events-none" />
                  <div className="flex justify-between items-center text-zinc-400 mb-3">
                    <span className="text-xs font-semibold tracking-wider uppercase truncate">Margem Operacional</span>
                    <TrendingUp className="w-5 h-5 text-purple-400 shrink-0" />
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between items-baseline gap-2">
                      <span className="text-[10px] text-zinc-500 font-bold uppercase shrink-0">Op. Margem:</span>
                      <span className="text-xs sm:text-sm font-bold text-purple-400 font-mono truncate">
                        {profitMargin.toFixed(1)}%
                      </span>
                    </div>
                    <div className="flex justify-between items-baseline gap-2 pt-1.5 border-t border-zinc-850/60">
                      <span className="text-[10px] text-zinc-300 font-bold uppercase shrink-0">Margem Real:</span>
                      <span className={`text-lg sm:text-xl font-extrabold font-mono truncate ${realProfitMargin >= 0 ? 'text-emerald-400' : 'text-rose-500'}`}>
                        {realProfitMargin.toFixed(1)}%
                      </span>
                    </div>
                    <div className="flex justify-between items-center mt-2 pt-2 border-t border-zinc-850/60 text-[11px] text-zinc-400 gap-2">
                      <span className="truncate">Distância: {formatKM(totalKM)}</span>
                      <span className="truncate">Líquido: {formatBRL(realNetEarnings / (totalKM || 1))}/KM</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
        </section>

        {/* Projeção de Fechamento do Mês Card */}
        <section className="bg-gradient-to-r from-emerald-950/30 via-zinc-900 to-zinc-900 border border-emerald-500/30 rounded-2xl overflow-hidden shadow-lg shadow-emerald-500/5 transition-all">
          <button
            type="button"
            onClick={() => setIsProjectionSectionOpen(!isProjectionSectionOpen)}
            className="w-full flex items-center justify-between p-4 sm:p-5 hover:bg-emerald-950/20 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                <TrendingUp className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-zinc-100 uppercase tracking-wider">
                    Projeção do Mês de {MONTH_NAMES[selectedMonth - 1]}
                  </h3>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    Ritmo de {currentMonthProj?.workDays || 0} dias
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Estimativa de fechamento mantendo a média diária até o fim do mês
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {!isProjectionSectionOpen && (
                <div className="hidden sm:flex items-center gap-2 text-xs font-mono font-bold">
                  <span className="text-emerald-300">Est: {formatBRL(currentMonthProj?.projNet || 0)}</span>
                </div>
              )}
              <div className="p-1.5 bg-zinc-800 rounded-lg text-zinc-400">
                {isProjectionSectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </div>
          </button>

          {isProjectionSectionOpen && (
            <div className="p-4 sm:p-5 border-t border-zinc-800/80 bg-zinc-950/50 space-y-4">
              <div className="flex justify-end">
                <button
                  onClick={() => setIsProjectionModalOpen(true)}
                  className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-2 rounded-xl border border-emerald-500/30 transition-all cursor-pointer shadow-sm"
                >
                  <span>Ver Detalhes</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-zinc-950/60 p-3 sm:p-3.5 rounded-xl border border-zinc-850 min-w-0 overflow-hidden flex flex-col justify-between">
                  <span className="text-[10px] font-bold uppercase text-zinc-400 block truncate" title="Faturamento Bruto Est.">Faturamento Bruto Est.</span>
                  <span className="text-sm xs:text-base sm:text-lg font-black font-mono text-blue-400 block truncate tracking-tight my-0.5" title={formatBRL(currentMonthProj?.projGross || 0)}>
                    {formatBRL(currentMonthProj?.projGross || 0)}
                  </span>
                  <span className="text-[10px] text-zinc-400 block truncate">
                    Faturado: <strong className="text-zinc-300 font-mono">{formatBRL(totalGrossEarnings)}</strong>
                  </span>
                </div>

                <div className="bg-zinc-950/60 p-3 sm:p-3.5 rounded-xl border border-zinc-850 min-w-0 overflow-hidden flex flex-col justify-between">
                  <span className="text-[10px] font-bold uppercase text-zinc-400 block truncate" title="Custos Variáveis Est.">Custos Variáveis Est.</span>
                  <span className="text-sm xs:text-base sm:text-lg font-black font-mono text-amber-400 block truncate tracking-tight my-0.5" title={formatBRL(currentMonthProj?.projVarCosts || 0)}>
                    {formatBRL(currentMonthProj?.projVarCosts || 0)}
                  </span>
                  <span className="text-[10px] text-zinc-400 block truncate">
                    Realizado: <strong className="text-zinc-300 font-mono">{formatBRL(totalVariableCosts)}</strong>
                  </span>
                </div>

                <div className="bg-zinc-950/60 p-3 sm:p-3.5 rounded-xl border border-zinc-850 min-w-0 overflow-hidden flex flex-col justify-between">
                  <span className="text-[10px] font-bold uppercase text-zinc-400 block truncate" title="Despesas Fixas Mês">Despesas Fixas Mês</span>
                  <span className="text-sm xs:text-base sm:text-lg font-black font-mono text-rose-400 block truncate tracking-tight my-0.5" title={formatBRL(currentMonthProj?.projFixed || 0)}>
                    {formatBRL(currentMonthProj?.projFixed || 0)}
                  </span>
                  <span className="text-[10px] text-zinc-400 block truncate">Total fixo lançado</span>
                </div>

                <div className="bg-emerald-950/40 p-3 sm:p-3.5 rounded-xl border border-emerald-500/30 min-w-0 overflow-hidden flex flex-col justify-between">
                  <span className="text-[10px] font-bold uppercase text-emerald-400 block truncate" title="Lucro Líquido Est. (Bolso)">Lucro Líquido Est. (Bolso)</span>
                  <span className="text-sm xs:text-base sm:text-lg font-black font-mono text-emerald-300 block truncate tracking-tight my-0.5" title={formatBRL(currentMonthProj?.projNet || 0)}>
                    {formatBRL(currentMonthProj?.projNet || 0)}
                  </span>
                  <span className="text-[10px] text-zinc-400 block truncate">Real no bolso ao fim do mês</span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Driver Productivity & Electric Car efficiency stats */}
        <section className="bg-zinc-900/80 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg transition-all">
          <div
            onClick={() => setIsEfficiencySectionOpen(!isEfficiencySectionOpen)}
            className="w-full flex items-center justify-between p-4 sm:p-5 bg-zinc-900 hover:bg-zinc-850 transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-zinc-100 uppercase tracking-wider">
                  Indicadores de Produtividade & Eficiência por KM
                </h3>
                <p className="text-xs text-zinc-400">Rendimento por KM rodado e custos operacionais por distância</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsEfficiencyModalOpen(true);
                }}
                className="text-xs font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 rounded-xl border border-emerald-500/30 transition-all cursor-pointer hidden sm:flex items-center gap-1"
              >
                <span>Ver em Modal</span>
              </button>
              {!isEfficiencySectionOpen && (
                <div className="hidden sm:flex items-center gap-2 text-xs font-mono font-bold text-zinc-300">
                  <span>{formatBRL(earningsPerKM)}/KM</span>
                </div>
              )}
              <div className="p-1.5 bg-zinc-800 rounded-lg text-zinc-400">
                {isEfficiencySectionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </div>
          </div>

          {isEfficiencySectionOpen && (
            <div className="p-4 sm:p-5 border-t border-zinc-800/80 grid grid-cols-1 md:grid-cols-3 gap-4 bg-zinc-950/40">
              <div className="bg-zinc-900/60 border border-zinc-850 p-4 rounded-xl flex items-center gap-4">
                <div className="bg-emerald-500/10 border border-emerald-500/20 p-2.5 rounded-xl text-emerald-400">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-zinc-500 tracking-wider">Faturamento por KM</span>
                  <p className="text-base font-extrabold text-zinc-200 font-mono">{formatBRL(earningsPerKM)} <span className="text-xs text-zinc-500 font-normal">/ KM</span></p>
                </div>
              </div>

              <div className="bg-zinc-900/60 border border-zinc-850 p-4 rounded-xl flex items-center gap-4">
                <div className="bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl text-amber-400">
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-zinc-500 tracking-wider">{carProfile.vehicleType === 'eletrico' ? 'Custo Energia' : 'Custo Combustível'} por KM</span>
                  <p className="text-base font-extrabold text-zinc-200 font-mono">{formatBRL(energyCostPerKM)} <span className="text-xs text-zinc-500 font-normal">/ KM</span></p>
                </div>
              </div>

              <div className="bg-zinc-900/60 border border-zinc-850 p-4 rounded-xl flex items-center gap-4">
                <div className="bg-blue-500/10 border border-blue-500/20 p-2.5 rounded-xl text-blue-400">
                  <Coffee className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-zinc-500 tracking-wider">Consumo de Alimentação Diário</span>
                  <p className="text-base font-extrabold text-zinc-200 font-mono">
                    {formatBRL(dailyFoodAverage)} 
                    <span className="text-xs text-zinc-500 font-normal"> / dia trabalhado ({elapsedWorkingDays} {elapsedWorkingDays === 1 ? 'dia' : 'dias'})</span>
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 1. Chart of daily trends */}
        <section className="bg-zinc-900/80 border border-zinc-800 rounded-2xl overflow-hidden shadow-lg transition-all">
          <div className="p-5 bg-zinc-900 border-b border-zinc-800/80 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-zinc-100">Tendência Financeira Diária</h3>
                <p className="text-xs text-zinc-400 font-sans">Faturamento Bruto (Verde) vs. Custos Operacionais (Laranja)</p>
              </div>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData.filter(d => d.Faturamento > 0 || d.Custos > 0)}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="colorFaturamento" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.25}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorCustos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" vertical={false} />
                  <XAxis dataKey="name" stroke="#6b7280" fontSize={10} tickLine={false} />
                  <YAxis stroke="#6b7280" fontSize={10} tickLine={false} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#18181b', borderColor: '#3f3f46', borderRadius: '12px', fontSize: '12px', color: '#f4f4f5' }}
                    formatter={(value: any) => [formatBRL(Number(value)), '']}
                  />
                  <Area type="monotone" dataKey="Faturamento" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorFaturamento)" name="Faturamento Bruto" />
                  <Area type="monotone" dataKey="Custos" stroke="#f59e0b" strokeWidth={2} fillOpacity={1} fill="url(#colorCustos)" name="Custos Totais" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 pt-2 border-t border-zinc-800/60 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-400 shadow-sm" />
                <span className="text-zinc-300 font-medium">Faturamento: <strong className="text-zinc-100 font-mono">{formatBRL(totalGrossEarnings)}</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-amber-400 shadow-sm" />
                <span className="text-zinc-300 font-medium">Custos: <strong className="text-zinc-100 font-mono">{formatBRL(totalCosts)}</strong></span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-cyan-400 shadow-sm" />
                <span className="text-zinc-300 font-medium">Lucro Líquido: <strong className="text-emerald-400 font-mono">{formatBRL(realNetEarnings)}</strong></span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Breakdown Cards: App Revenue vs Expense Categories */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* App Revenue Share */}
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 shadow-lg space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg">
                  <Car className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-zinc-100">Faturamento por Aplicativo</h4>
                  <p className="text-[11px] text-zinc-400">Origem das corridas e ganhos</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold text-zinc-300">{formatBRL(totalGrossEarnings)}</span>
            </div>

            <div className="space-y-3 pt-1">
              {/* Uber */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-zinc-300 flex items-center gap-1.5 font-bold">
                    <span className="w-2 h-2 rounded-full bg-zinc-100" /> Uber
                  </span>
                  <span className="font-mono text-zinc-200">
                    {formatBRL(uberTotal)} ({totalGrossEarnings > 0 ? `${((uberTotal / totalGrossEarnings) * 100).toFixed(1)}%` : '0%'})
                  </span>
                </div>
                <div className="w-full h-2 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                  <div 
                    className="h-full bg-zinc-200 rounded-full transition-all"
                    style={{ width: `${totalGrossEarnings > 0 ? (uberTotal / totalGrossEarnings) * 100 : 0}%` }}
                  />
                </div>
              </div>

              {/* 99 Pop */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-zinc-300 flex items-center gap-1.5 font-bold">
                    <span className="w-2 h-2 rounded-full bg-amber-400" /> 99 Pop / Comfort
                  </span>
                  <span className="font-mono text-zinc-200">
                    {formatBRL(app99Total)} ({totalGrossEarnings > 0 ? `${((app99Total / totalGrossEarnings) * 100).toFixed(1)}%` : '0%'})
                  </span>
                </div>
                <div className="w-full h-2 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                  <div 
                    className="h-full bg-amber-400 rounded-full transition-all"
                    style={{ width: `${totalGrossEarnings > 0 ? (app99Total / totalGrossEarnings) * 100 : 0}%` }}
                  />
                </div>
              </div>

              {/* Particular */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-zinc-300 flex items-center gap-1.5 font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" /> Particular / Outros
                  </span>
                  <span className="font-mono text-zinc-200">
                    {formatBRL(particularTotal)} ({totalGrossEarnings > 0 ? `${((particularTotal / totalGrossEarnings) * 100).toFixed(1)}%` : '0%'})
                  </span>
                </div>
                <div className="w-full h-2 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                  <div 
                    className="h-full bg-emerald-400 rounded-full transition-all"
                    style={{ width: `${totalGrossEarnings > 0 ? (particularTotal / totalGrossEarnings) * 100 : 0}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Expense Categories Share */}
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 shadow-lg space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-rose-500/10 text-rose-400 rounded-lg">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-zinc-100">Distribuição de Despesas</h4>
                  <p className="text-[11px] text-zinc-400">Custos operacionais e fixos do mês</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold text-rose-400">
                {formatBRL(totalCosts)}
              </span>
            </div>

            <div className="space-y-2.5 pt-1 text-xs">
              <div className="flex items-center justify-between p-2 bg-zinc-950/60 rounded-xl border border-zinc-850">
                <span className="text-zinc-300 flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5 text-amber-400" /> {carProfile.vehicleType === 'eletrico' ? 'Energia / Recargas' : 'Combustível'}
                </span>
                <span className="font-mono font-bold text-zinc-200">{formatBRL(totalEnergyCost)}</span>
              </div>

              {carProfile.tipoPropriedade === 'alugado' ? (
                <div className="flex items-center justify-between p-2 bg-zinc-950/60 rounded-xl border border-zinc-850">
                  <span className="text-zinc-300 flex items-center gap-2">
                    <Car className="w-3.5 h-3.5 text-blue-400" /> Diária / Aluguel do Carro
                  </span>
                  <span className="font-mono font-bold text-zinc-200">{formatBRL(totalCarRental)}</span>
                </div>
              ) : (
                <div className="flex items-center justify-between p-2 bg-zinc-950/40 rounded-xl border border-zinc-900 opacity-60">
                  <span className="text-zinc-400 flex items-center gap-2">
                    <Car className="w-3.5 h-3.5 text-zinc-500" /> Diária do Carro (Virtual)
                  </span>
                  <span className="font-mono font-medium text-zinc-500 text-[10px]" title="Já incluso no total de Despesas Fixas abaixo">Incluso nas Contas</span>
                </div>
              )}

              <div className="flex items-center justify-between p-2 bg-zinc-950/60 rounded-xl border border-zinc-850">
                <span className="text-zinc-300 flex items-center gap-2">
                  <Coffee className="w-3.5 h-3.5 text-orange-400" /> Alimentação & Café
                </span>
                <span className="font-mono font-bold text-zinc-200">{formatBRL(totalFoodExpenses)}</span>
              </div>

              <div className="flex items-center justify-between p-2 bg-zinc-950/60 rounded-xl border border-zinc-850">
                <span className="text-zinc-300 flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" /> Manutenção & Lavagem
                </span>
                <span className="font-mono font-bold text-zinc-200">{formatBRL(totalCarExpenses)}</span>
              </div>

              <div className="flex items-center justify-between p-2 bg-zinc-950/60 rounded-xl border border-zinc-850">
                <span className="text-zinc-300 flex items-center gap-2">
                  <Receipt className="w-3.5 h-3.5 text-rose-400" /> Contas & Despesas Fixas
                </span>
                <span className="font-mono font-bold text-zinc-200">{formatBRL(totalFixedExpenses)}</span>
              </div>
            </div>
          </div>

        </div>

        {/* 3. Driver Performance Indicators */}
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 shadow-lg space-y-4">
          <div className="flex items-center gap-3 border-b border-zinc-800 pb-3">
            <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg">
              <Gauge className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-zinc-100">Indicadores de Eficiência do Motorista</h4>
              <p className="text-[11px] text-zinc-400">Rendimento por KM rodado e por corrida realizada</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-zinc-950/60 rounded-xl border border-zinc-850 space-y-1">
              <span className="text-[10px] text-zinc-400 font-bold uppercase block">Rendimento R$/KM</span>
              <span className="text-base font-black font-mono text-emerald-400">
                {formatBRL(earningsPerKM)}
                <span className="text-[10px] text-zinc-500 font-normal"> /km</span>
              </span>
            </div>

            <div className="p-3 bg-zinc-950/60 rounded-xl border border-zinc-850 space-y-1">
              <span className="text-[10px] text-zinc-400 font-bold uppercase block">Lucro Líquido R$/KM</span>
              <span className="text-base font-black font-mono text-cyan-400">
                {formatBRL(netEarningsPerKM)}
                <span className="text-[10px] text-zinc-500 font-normal"> /km</span>
              </span>
            </div>

            <div className="p-3 bg-zinc-950/60 rounded-xl border border-zinc-850 space-y-1">
              <span className="text-[10px] text-zinc-400 font-bold uppercase block">Custo de Energia/KM</span>
              <span className="text-base font-black font-mono text-amber-400">
                {formatBRL(energyCostPerKM)}
                <span className="text-[10px] text-zinc-500 font-normal"> /km</span>
              </span>
            </div>

            <div className="p-3 bg-zinc-950/60 rounded-xl border border-zinc-850 space-y-1">
              <span className="text-[10px] text-zinc-400 font-bold uppercase block">KM Total Rodado</span>
              <span className="text-base font-black font-mono text-zinc-200">
                {totalKM.toLocaleString('pt-BR')}
                <span className="text-[10px] text-zinc-500 font-normal"> km</span>
              </span>
            </div>
          </div>
        </div>

      </div>
    )}

      </main>

      {/* BOTÃO FLUTUANTE COMPACTO PARA REEXIBIR O RODAPÉ SE ELE FOI RECOLHIDO */}
      {isBottomDockCollapsed && !isAddingFixed && !isInputActive && !isAnyModalOpen && (
        <button
          type="button"
          onClick={() => setIsBottomDockCollapsed(false)}
          className="fixed bottom-4 right-4 z-40 bg-zinc-900/95 hover:bg-zinc-800 border border-emerald-500/50 text-zinc-200 hover:text-emerald-300 px-3.5 py-2 rounded-full text-xs font-bold shadow-2xl shadow-black flex items-center gap-2 backdrop-blur-md transition-all cursor-pointer animate-fadeIn"
          title="Exibir barra de navegação"
        >
          <LayoutGrid className="w-3.5 h-3.5 text-emerald-400" />
          <span>Menu</span>
          <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
        </button>
      )}

      {/* MODERN BOTTOM NAVIGATION BAR DOCK */}
      <nav 
        id="bottom-dock-nav" 
        className={`fixed bottom-0 left-0 right-0 z-40 bg-[#090b10]/95 backdrop-blur-xl border-t border-zinc-800/90 shadow-[0_-15px_40px_rgba(0,0,0,0.9)] pb-[calc(env(safe-area-inset-bottom)+14px)] pt-3 px-2 transition-all duration-300 ease-in-out ${
          (isInputActive || isAddingFixed || isAnyModalOpen || isBottomDockCollapsed)
            ? 'translate-y-full opacity-0 pointer-events-none invisible hidden' 
            : 'translate-y-0 opacity-100 visible'
        }`}
      >
        <div className="max-w-lg mx-auto px-3 sm:px-4 py-2 flex items-center justify-between relative">
          
          {/* Botão discreto para recolher/esconder o rodapé */}
          <button
            type="button"
            onClick={() => setIsBottomDockCollapsed(true)}
            className="absolute -top-3.5 right-3 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-400 hover:text-zinc-200 px-2 py-0.5 rounded-full text-[10px] font-semibold flex items-center gap-1 shadow-lg shadow-black/60 transition-all cursor-pointer"
            title="Esconder rodapé com botões"
          >
            <ChevronDown className="w-3 h-3 text-zinc-400" />
            <span>Esconder</span>
          </button>
          
          {/* 1. Contas */}
          <button
            id="btn-nav-contas"
            type="button"
            onClick={() => {
              setActiveTab('contas');
              setIsFixedExpensesSectionOpen(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex-1 flex flex-col items-center justify-center py-1 transition-all cursor-pointer group ${
              activeTab === 'contas' ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <div className="relative">
              <Receipt className={`w-5 h-5 transition-transform group-hover:scale-110 ${activeTab === 'contas' ? 'text-emerald-400 stroke-[2.5]' : 'text-zinc-400'}`} />
              {fixedExpenses.length > 0 && (
                <span className="absolute -top-1.5 -right-3 bg-rose-500 text-white text-[9px] font-black px-1.5 py-0.2 rounded-full shadow-md shadow-rose-500/40 border border-rose-400/50 min-w-[16px] text-center">
                  {fixedExpenses.length}
                </span>
              )}
            </div>
            <span className={`text-[11px] font-bold mt-1 tracking-tight ${activeTab === 'contas' ? 'text-emerald-400 font-extrabold' : 'text-zinc-400'}`}>
              Contas
            </span>
            {activeTab === 'contas' ? (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] mt-0.5 animate-pulse" />
            ) : (
              <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
            )}
          </button>

          {/* 2. Entradas */}
          <button
            id="btn-nav-entradas"
            type="button"
            onClick={() => {
              setActiveTab('entradas');
              setIsHistorySectionOpen(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex-1 flex flex-col items-center justify-center py-1 transition-all cursor-pointer group ${
              activeTab === 'entradas' ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <TrendingUp className={`w-5 h-5 transition-transform group-hover:scale-110 ${activeTab === 'entradas' ? 'text-emerald-400 stroke-[2.5]' : 'text-zinc-400'}`} />
            <span className={`text-[11px] font-bold mt-1 tracking-tight ${activeTab === 'entradas' ? 'text-emerald-400 font-extrabold' : 'text-zinc-400'}`}>
              Entradas
            </span>
            {activeTab === 'entradas' ? (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] mt-0.5 animate-pulse" />
            ) : (
              <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
            )}
          </button>

          {/* 3. Botão Central (+) */}
          <div className="flex-1 flex justify-center -mt-6 sm:-mt-7 z-20">
            <button
              id="btn-nav-add"
              type="button"
              onClick={() => {
                const today = new Date();
                const pad = (n: number) => String(n).padStart(2, '0');
                const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
                openModalForDate(todayStr);
              }}
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-gradient-to-tr from-emerald-400 via-teal-400 to-cyan-300 text-zinc-950 flex items-center justify-center shadow-lg shadow-teal-500/40 hover:shadow-teal-500/70 hover:scale-110 active:scale-95 transition-all border-4 border-[#090b10] cursor-pointer"
              title="Novo Lançamento Diário (Hoje)"
            >
              <Plus className="w-7 h-7 sm:w-8 sm:h-8 stroke-[3] text-zinc-950" />
            </button>
          </div>

          {/* 4. Visão Geral */}
          <button
            id="btn-nav-visao-geral"
            type="button"
            onClick={() => {
              setActiveTab('visao-geral');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex-1 flex flex-col items-center justify-center py-1 transition-all cursor-pointer group ${
              activeTab === 'visao-geral' ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LayoutGrid className={`w-5 h-5 transition-transform group-hover:scale-110 ${activeTab === 'visao-geral' ? 'text-emerald-400 stroke-[2.5]' : 'text-zinc-400'}`} />
            <span className={`text-[11px] font-bold mt-1 tracking-tight ${activeTab === 'visao-geral' ? 'text-emerald-400 font-extrabold' : 'text-zinc-400'}`}>
              Visão Geral
            </span>
            {activeTab === 'visao-geral' ? (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] mt-0.5 animate-pulse" />
            ) : (
              <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
            )}
          </button>

          {/* 5. Relatórios */}
          <button
            id="btn-nav-relatorios"
            type="button"
            onClick={() => {
              setActiveTab('relatorios');
              setIsChartSectionOpen(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex-1 flex flex-col items-center justify-center py-1 transition-all cursor-pointer group ${
              activeTab === 'relatorios' ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <PieChart className={`w-5 h-5 transition-transform group-hover:scale-110 ${activeTab === 'relatorios' ? 'text-emerald-400 stroke-[2.5]' : 'text-zinc-400'}`} />
            <span className={`text-[11px] font-bold mt-1 tracking-tight ${activeTab === 'relatorios' ? 'text-emerald-400 font-extrabold' : 'text-zinc-400'}`}>
              Relatórios
            </span>
            {activeTab === 'relatorios' ? (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] mt-0.5 animate-pulse" />
            ) : (
              <span className="w-1.5 h-1.5 mt-0.5 opacity-0" />
            )}
          </button>

        </div>
      </nav>


      {/* HIGH-FIDELITY "EDITAR LANÇAMENTO DIÁRIO" MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center z-50 p-4 pb-[calc(env(safe-area-inset-bottom)+24px)] overflow-y-auto">
          <div className="bg-[#0f1115] border border-zinc-800/90 w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col my-8">
            
            {/* Modal Header */}
            <div className="border-b border-zinc-850 px-5 py-4 flex justify-between items-center bg-[#13171e]">
              <div className="flex items-center gap-3">
                <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 p-2 rounded-lg">
                  <span className="text-lg">📄</span>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-100">
                    Editar Lançamento Diário
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Registre rodagem, {carProfile.vehicleType === 'eletrico' ? 'energia' : 'combustível'}, custos e ganhos por aplicativo
                  </p>
                </div>
              </div>
              
              <button 
                onClick={() => setIsModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-100 p-1 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleSaveLog} className="p-5 space-y-6 overflow-y-auto max-h-[75vh] scrollbar-thin scrollbar-thumb-zinc-800">
              
              {/* Dia Anterior Sem Dados - Modal Pop-up Moderno e Elegante */}
              {confirmPrevDayPrompt && prevDayPromptInfo && (
                <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-[110] p-4 pb-[calc(env(safe-area-inset-bottom)+24px)] animate-fadeIn">
                  <div className="bg-[#0f131a] border border-amber-500/40 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col p-5 sm:p-6 space-y-4 animate-scaleUp">
                    
                    {/* Header */}
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-3.5">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-amber-500/15 border border-amber-500/30 text-amber-400 rounded-xl shrink-0">
                          <CalendarIcon className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-zinc-100">
                            Confirmar Data do Registro
                          </h3>
                          <p className="text-xs text-amber-400 font-medium">Dia anterior sem lançamento</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmPrevDayPrompt(false);
                          setPrevDayPromptInfo(null);
                        }}
                        className="p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                        title="Fechar"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Content Explanation */}
                    <div className="bg-zinc-900/70 border border-zinc-800/80 p-3.5 rounded-xl text-xs sm:text-sm text-zinc-300 leading-relaxed space-y-2">
                      <p>
                        Identificamos que o dia <span className="font-bold text-amber-400">{prevDayPromptInfo.prevDateStr.split('-').reverse().join('/')}</span> ainda não possui lançamentos.
                      </p>
                      <p className="text-zinc-400 text-xs">
                        Para qual data você gostaria de salvar estas informações?
                      </p>
                    </div>

                    {/* Option Cards */}
                    <div className="grid grid-cols-1 gap-2.5 pt-1">
                      {/* Opção 1: Salvar para a data atual */}
                      <button
                        type="button"
                        onClick={() => executeSaveLog(prevDayPromptInfo.formDate)}
                        className="p-3.5 bg-zinc-900 hover:bg-zinc-850 border-2 border-emerald-500/40 hover:border-emerald-400 rounded-xl transition-all flex items-center justify-between text-left group cursor-pointer shadow-md"
                      >
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg group-hover:scale-105 transition-transform">
                            <CheckCircle2 className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-xs sm:text-sm font-bold text-zinc-100 block">
                              Salvar em {prevDayPromptInfo.formDate.split('-').reverse().join('/')}
                            </span>
                            <span className="text-[11px] text-emerald-400 font-medium">
                              Data selecionada atualmente
                            </span>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                      </button>

                      {/* Opção 2: Salvar para o dia anterior */}
                      <button
                        type="button"
                        onClick={() => {
                          setFormDate(prevDayPromptInfo.prevDateStr);
                          executeSaveLog(prevDayPromptInfo.prevDateStr);
                        }}
                        className="p-3.5 bg-amber-500/10 hover:bg-amber-500/20 border-2 border-amber-500/40 hover:border-amber-400 rounded-xl transition-all flex items-center justify-between text-left group cursor-pointer shadow-md"
                      >
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-amber-500/20 text-amber-400 rounded-lg group-hover:scale-105 transition-transform">
                            <Clock className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-xs sm:text-sm font-bold text-zinc-100 block">
                              Salvar em {prevDayPromptInfo.prevDateStr.split('-').reverse().join('/')}
                            </span>
                            <span className="text-[11px] text-amber-400 font-medium">
                              Preencher o dia anterior pendente
                            </span>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all" />
                      </button>
                    </div>

                    {/* Footer Cancel */}
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmPrevDayPrompt(false);
                          setPrevDayPromptInfo(null);
                        }}
                        className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors py-1 cursor-pointer"
                      >
                        Voltar para editar formulário
                      </button>
                    </div>

                  </div>
                </div>
              )}

              {/* High KM Confirmation Pop-up Modal */}
              {confirmHighKmPrompt && (() => {
                const targetD = highKmTargetDate || formDate;
                let prevKmLog: DailyLog | null = null;
                let isImmediatePrev = false;
                if (targetD) {
                  const [y, m, d] = targetD.split('-').map(Number);
                  const targetObj = new Date(y, m - 1, d);
                  const prevDateObj = new Date(targetObj);
                  prevDateObj.setDate(prevDateObj.getDate() - 1);
                  const pad = (n: number) => String(n).padStart(2, '0');
                  const prevDateStr = `${prevDateObj.getFullYear()}-${pad(prevDateObj.getMonth() + 1)}-${pad(prevDateObj.getDate())}`;
                  
                  // Procura primeiro pelo dia anterior exato se tiver KM rodado > 0
                  const exactPrev = logs.find(l => l.date === prevDateStr && (l.kmRodado || 0) > 0);
                  if (exactPrev) {
                    prevKmLog = exactPrev;
                    isImmediatePrev = true;
                  } else {
                    // Busca o dia anterior mais recente com rodagem registrada (> 0 KM)
                    const older = logs.filter(l => l.date < targetD && (l.kmRodado || 0) > 0).sort((a, b) => b.date.localeCompare(a.date));
                    if (older.length > 0) {
                      prevKmLog = older[0];
                      isImmediatePrev = false;
                    } else {
                      // Fallback: dia calendário anterior
                      const anyPrev = logs.find(l => l.date === prevDateStr);
                      if (anyPrev) prevKmLog = anyPrev;
                    }
                  }
                }

                const currentKm = parseNum(kmRodado);
                const prevKm = prevKmLog ? parseNum(prevKmLog.kmRodado) : 0;
                const deductedKm = Math.round(Math.max(0, currentKm - prevKm) * 100) / 100;

                return (
                  <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-[100] p-4 pb-[calc(env(safe-area-inset-bottom)+24px)] animate-fadeIn">
                    <div className="bg-[#12161f] border border-red-500/40 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col p-6 space-y-5 animate-scaleUp">
                      
                      {/* Header Icon + Title */}
                      <div className="flex items-center gap-3 border-b border-red-500/20 pb-4">
                        <div className="p-3 bg-red-500/15 border border-red-500/30 text-red-400 rounded-xl shrink-0">
                          <AlertTriangle className="w-6 h-6" />
                        </div>
                        <div>
                          <h3 className="text-base sm:text-lg font-bold text-red-400">
                            Quilometragem Acima de 300 KM
                          </h3>
                          <p className="text-xs text-zinc-400">Verifique o valor do odômetro</p>
                        </div>
                      </div>

                      {/* Body Message */}
                      <div className="text-sm text-zinc-200 leading-relaxed space-y-3 bg-zinc-900/60 p-4 rounded-xl border border-zinc-800">
                        <p>
                          Você informou <span className="font-bold text-red-400 text-base">{currentKm} KM</span> para hoje.
                        </p>

                        {prevKmLog && prevKm > 0 ? (
                          <p className="text-xs sm:text-sm text-zinc-300">
                            {isImmediatePrev ? (
                              <>No registro anterior ({prevKmLog.date.split('-').reverse().join('/')}), constavam <span className="font-bold text-emerald-400">{prevKm} KM</span>.</>
                            ) : (
                              <>No último dia registrado com rodagem ({prevKmLog.date.split('-').reverse().join('/')}), constavam <span className="font-bold text-emerald-400">{prevKm} KM</span>.</>
                            )}
                            <br /><br />
                            Você pode <span className="font-bold text-emerald-400">abater os {prevKm} KM</span> (salvando <span className="font-bold text-emerald-300">{deductedKm} KM</span> hoje), ou confirmar se <span className="font-bold text-red-400">zerou o odômetro</span>.
                          </p>
                        ) : (
                          <p className="text-xs sm:text-sm text-zinc-300">
                            No registro anterior ({prevKmLog ? prevKmLog.date.split('-').reverse().join('/') : 'não localizado'}), constavam <span className="font-bold text-zinc-400">0 KM</span>.
                            <br /><br />
                            Você pode confirmar se <span className="font-bold text-red-400">zerou o odômetro</span> ou informar abaixo um valor anterior para abater.
                          </p>
                        )}

                        {/* Abatimento manual / personalizado de KM */}
                        <div className="bg-zinc-950/70 p-3 rounded-xl border border-zinc-800 space-y-2 mt-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-zinc-400">Abater valor anterior manualmente:</span>
                            {customManualDeductKm && parseNum(customManualDeductKm) > 0 && parseNum(customManualDeductKm) < currentKm && (
                              <span className="text-emerald-400 font-mono text-xs font-bold">
                                Restará: {Math.round(currentKm - parseNum(customManualDeductKm))} KM
                              </span>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="number"
                              placeholder="KM a abater (ex: 300)"
                              value={customManualDeductKm}
                              onChange={(e) => setCustomManualDeductKm(e.target.value)}
                              className="flex-1 bg-[#11141a] border border-zinc-800 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-100 focus:outline-none focus:border-emerald-500"
                            />
                            {parseNum(customManualDeductKm) > 0 && parseNum(customManualDeductKm) < currentKm && (
                              <button
                                type="button"
                                onClick={() => {
                                  const val = Math.round(currentKm - parseNum(customManualDeductKm));
                                  executeSaveLog(targetD, true, val);
                                }}
                                className="px-3 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs rounded-lg transition-all shrink-0 cursor-pointer shadow-md shadow-emerald-500/20"
                              >
                                Salvar {Math.round(currentKm - parseNum(customManualDeductKm))} KM
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                        {prevKmLog && prevKm > 0 && (
                          <button
                            type="button"
                            onClick={() => executeSaveLog(targetD, true, deductedKm)}
                            className="py-3 px-4 bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-extrabold text-xs sm:text-sm rounded-xl transition-all cursor-pointer shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Abater {prevKm} KM (Salvar {deductedKm} KM)</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => executeSaveLog(targetD, true)}
                          className="py-3 px-4 bg-red-500 hover:bg-red-600 text-zinc-950 font-extrabold text-xs sm:text-sm rounded-xl transition-all cursor-pointer shadow-lg shadow-red-500/20 text-center"
                        >
                          Sim, Zerei ({currentKm} KM)
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setConfirmHighKmPrompt(false);
                            setCustomManualDeductKm('');
                          }}
                          className={`py-3 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer text-center ${(!prevKmLog || prevKm <= 0) ? '' : 'sm:col-span-2'}`}
                        >
                          Corrigir Manualmente
                        </button>
                      </div>

                    </div>
                  </div>
                );
              })()}

              {/* Pop-up Modal de Estimativa de Bateria a partir do KM */}
              {confirmBatteryEstimatePrompt && batteryEstimateInfo && (
                <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center z-[110] p-4 pb-[calc(env(safe-area-inset-bottom)+24px)] animate-fadeIn">
                  <div className="bg-[#0f131a] border border-emerald-500/40 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden flex flex-col p-5 sm:p-6 space-y-4 animate-scaleUp">
                    
                    {/* Header */}
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-3.5">
                      <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 rounded-xl shrink-0">
                          <Zap className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-base font-bold text-zinc-100">
                            Estimativa de Bateria
                          </h3>
                          <p className="text-xs text-emerald-400 font-medium">Reencaixe automático pela rodagem</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmBatteryEstimatePrompt(false);
                          batteryEstimateDismissedRef.current = true;
                        }}
                        className="p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                        title="Fechar"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Description & Calculation Metrics */}
                    <div className="bg-zinc-900/80 border border-zinc-800 p-4 rounded-xl space-y-3">
                      <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                        Como o campo <span className="font-bold text-zinc-100">Sobrou de Bateria (%)</span> não foi preenchido, a bateria restante e o custo foram reencaixados com base nos <span className="font-bold text-emerald-400">{batteryEstimateInfo.km} KM</span> rodados:
                      </p>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="bg-zinc-950/70 p-2.5 rounded-lg border border-zinc-800/80">
                          <span className="text-[10px] text-zinc-500 block uppercase font-bold">Consumo Estimado</span>
                          <span className="text-sm font-bold text-amber-400">
                            {batteryEstimateInfo.consumedPercent}% <span className="text-[10px] text-zinc-400 font-normal">({batteryEstimateInfo.energyConsumedKwh} kWh)</span>
                          </span>
                        </div>

                        <div className="bg-zinc-950/70 p-2.5 rounded-lg border border-zinc-800/80">
                          <span className="text-[10px] text-zinc-500 block uppercase font-bold">Bateria Restante</span>
                          <span className="text-sm font-bold text-emerald-400">
                            {batteryEstimateInfo.remainingPercent}%
                          </span>
                        </div>

                        <div className="bg-zinc-950/70 p-2.5 rounded-lg border border-zinc-800/80">
                          <span className="text-[10px] text-zinc-500 block uppercase font-bold">Autonomia Média</span>
                          <span className="text-sm font-bold text-zinc-200">
                            {batteryEstimateInfo.autonomy} km
                          </span>
                        </div>

                        <div className="bg-zinc-950/70 p-2.5 rounded-lg border border-zinc-800/80">
                          <span className="text-[10px] text-zinc-500 block uppercase font-bold">Custo Estimado</span>
                          <span className="text-sm font-bold text-emerald-300 font-mono">
                            R$ {batteryEstimateInfo.estimatedCost}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSobrouBateria(String(batteryEstimateInfo.remainingPercent));
                          setCustoEnergia(batteryEstimateInfo.estimatedCost);
                          setIsEnergyCostOverridden(false);
                          setConfirmBatteryEstimatePrompt(false);
                          batteryEstimateDismissedRef.current = true;
                          setSweepNotification(`🔋 Bateria restante estimada em ${batteryEstimateInfo.remainingPercent}% aplicada!`);
                          setTimeout(() => setSweepNotification(null), 4000);
                        }}
                        className="py-3 px-4 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-xs sm:text-sm rounded-xl transition-all cursor-pointer shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Aplicar {batteryEstimateInfo.remainingPercent}% Bateria</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setConfirmBatteryEstimatePrompt(false);
                          batteryEstimateDismissedRef.current = true;
                        }}
                        className="py-3 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer text-center"
                      >
                        Digitar Manualmente
                      </button>
                    </div>

                  </div>
                </div>
              )}

              {errorMessage && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-xl text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* AI Quick Intake Bar */}
              <div className="bg-gradient-to-r from-emerald-950/40 via-zinc-900 to-zinc-900 border border-emerald-500/30 rounded-2xl p-3.5 space-y-2.5">
                <div 
                  className="flex items-center justify-between cursor-pointer"
                  onClick={() => setIsAiIntakeSectionOpen(!isAiIntakeSectionOpen)}
                >
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <span className="text-xs font-bold text-zinc-100">Preenchimento com IA & Voz</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-emerald-300 font-bold bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                      99, Uber, Painel & Faturas
                    </span>
                    {isAiIntakeSectionOpen ? <ChevronUp className="w-3.5 h-3.5 text-zinc-500" /> : <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />}
                  </div>
                </div>

                {isAiIntakeSectionOpen && (
                  <motion.div 
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    className="space-y-2.5 overflow-hidden"
                  >
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Fale por comando de voz, tire fotos do painel/aplicativo ou envie múltiplos comprovantes para preencher automaticamente:
                    </p>
                    <div className="grid grid-cols-3 gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleOpenMultimodalAi('voice')}
                        className="py-2 px-2 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Mic className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Comando de Voz</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenMultimodalAi('camera')}
                        className="py-2 px-2 bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5 text-zinc-300" />
                        <span>Câmera Nativa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenMultimodalAi('files')}
                        className="py-2 px-2 bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-zinc-300" />
                        <span>Fotos & Docs</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </div>

              {/* SECTION 1: DIA DO LANÇAMENTO */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-emerald-400/90 text-xs font-bold uppercase tracking-wider">
                  <CalendarIcon className="w-4 h-4 text-emerald-400" />
                  <span>Dia do Lançamento</span>
                </div>

                {/* Tags row */}
                <div className="flex items-center gap-2 pt-1">
                  <div className="bg-[#152a22] text-emerald-400 border border-emerald-500/20 text-xs px-3 py-1.5 rounded-lg font-bold">
                    {(() => {
                      const dObj = new Date(formDate + 'T00:00:00');
                      const wDay = WEEK_DAYS[dObj.getDay()];
                      const formatedD = formDate.split('-').reverse().join('/');
                      return `${wDay} • ${formatedD}`;
                    })()}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const realY = today.getFullYear();
                      const realM = today.getMonth() + 1;
                      const realD = today.getDate();
                      setSelectedYear(realY);
                      setSelectedMonth(realM);
                      const todayStr = `${realY}-${String(realM).padStart(2, '0')}-${String(realD).padStart(2, '0')}`;
                      handleDateChange(todayStr);
                    }}
                    className="bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs px-3 py-1.5 rounded-lg border border-zinc-800 font-semibold cursor-pointer"
                  >
                    Hoje
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const yesterday = new Date();
                      yesterday.setDate(today.getDate() - 1);
                      const realY = yesterday.getFullYear();
                      const realM = yesterday.getMonth() + 1;
                      const realD = yesterday.getDate();
                      setSelectedYear(realY);
                      setSelectedMonth(realM);
                      const yStr = `${realY}-${String(realM).padStart(2, '0')}-${String(realD).padStart(2, '0')}`;
                      handleDateChange(yStr);
                    }}
                    className="bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs px-3 py-1.5 rounded-lg border border-zinc-800 font-semibold cursor-pointer"
                  >
                    Ontem
                  </button>
                </div>

                {/* Month selectors */}
                <div className="space-y-1">
                  <label className="text-[10px] text-zinc-450 block uppercase font-bold tracking-wider">Data Completa</label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="w-full bg-[#11141a] border border-zinc-800 rounded-lg text-xs py-2 px-2.5 text-zinc-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

              </div>

              {/* SECTION 2: RODAGEM, BATERIA & CUSTOS OPERACIONAIS */}
              <div className="space-y-4">
                <div className="flex items-center justify-between pt-2 border-t border-zinc-850">
                  <div className="flex items-center gap-2 text-emerald-450 text-xs font-bold uppercase tracking-wider">
                    {carProfile.vehicleType === 'eletrico' ? <Zap className="w-4 h-4 text-emerald-400" /> : <Coffee className="w-4 h-4 text-emerald-400" />}
                    <span>Rodagem, {carProfile.vehicleType === 'eletrico' ? 'Bateria' : 'Combustível'} & Custos Operacionais</span>
                  </div>
                </div>

                {/* Electric/Combustion Car calculator block */}
                <div className="bg-[#12161f] border border-emerald-950/40 p-4 rounded-xl space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-amber-450 text-[11px] font-bold uppercase tracking-wider">
                      {carProfile.vehicleType === 'eletrico' ? <Zap className="w-3.5 h-3.5 text-amber-500" /> : <Coffee className="w-3.5 h-3.5 text-amber-500" />}
                      <span>{carProfile.vehicleType === 'eletrico' ? 'Cálculo de Energia (Carro Elétrico)' : 'Cálculo de Abastecimento (Carro a Combustão)'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleLoadCarDataIntoEntry}
                        className={`text-[10px] px-2 py-0.5 rounded border font-mono transition-all flex items-center gap-1 group ${
                          (Math.abs((parseFloat(String(valorKwh).replace(',', '.')) || 0) - (carProfile.kwhCostRate || 1.05)) > 0.01 ||
                           Math.abs((parseFloat(String(capacidadeBateria).replace(',', '.')) || 0) - (carProfile.batteryCapacityKwh || 53.6)) > 0.1)
                            ? 'bg-amber-900/30 text-amber-400 border-amber-800/50 hover:bg-amber-800/40 animate-pulse'
                            : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:bg-zinc-900 hover:text-emerald-400'
                        }`}
                        title="Sincronizar dados do lançamento com o perfil atual do veículo (Tarifa e Bateria)"
                      >
                        <Sparkles className={`w-2.5 h-2.5 ${(Math.abs((parseFloat(String(valorKwh).replace(',', '.')) || 0) - (carProfile.kwhCostRate || 1.05)) > 0.01) ? 'text-amber-400' : 'text-zinc-500 group-hover:text-emerald-400'}`} />
                        {carProfile.modelName || (carProfile.vehicleType === 'eletrico' ? 'EV' : 'Combustão')}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] text-zinc-500 block font-bold uppercase tracking-wider">{carProfile.vehicleType === 'eletrico' ? 'Sobrou de Bateria (%)' : 'Sobrou no Tanque (%)'}</label>
                        {parseInt(String(kmRodado), 10) > 0 && (!sobrouBateria || String(sobrouBateria).trim() === '') && (
                          <button
                            type="button"
                            onClick={() => triggerBatteryEstimatePopup()}
                            className="text-[9px] text-emerald-400 font-bold bg-emerald-500/10 hover:bg-emerald-500/20 px-1.5 py-0.5 rounded border border-emerald-500/30 transition-all inline-flex items-center gap-1 cursor-pointer"
                            title="Calcular estimativa pelos KM rodados"
                          >
                            <Zap className="w-2.5 h-2.5" /> Estimar
                          </button>
                        )}
                      </div>
                      <input
                        ref={sobrouBateriaInputRef}
                        tabIndex={1}
                        enterKeyHint="next"
                        type="text"
                        inputMode="decimal"
                        placeholder="Ex: 20"
                        value={sobrouBateria}
                        onChange={(e) => {
                          // Allow numbers and comma/dot
                          const val = e.target.value.replace(/[^\d.,]/g, '');
                          setSobrouBateria(val);
                          setLastEditedEnergyField('bateria');
                          setIsEnergyCostOverridden(false);
                        }}
                        onKeyDown={(e) => handleModalInputNext(e, kmRodadoInputRef)}
                        className="w-full bg-[#0d0d0f] border border-zinc-800/50 rounded-xl text-sm py-3 px-4 font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-emerald-500/30 transition-all"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-[11px] text-zinc-500 block font-bold uppercase tracking-wider">{carProfile.vehicleType === 'eletrico' ? 'Kilowatt (R$/kWh)' : 'Preço (R$/Litro)'}</label>
                        {Math.abs((parseFloat(String(valorKwh).replace(',', '.')) || 0) - (carProfile.kwhCostRate || (carProfile.vehicleType === 'eletrico' ? 1.05 : 5.50))) > 0.01 && (
                          <span className="text-[9px] text-amber-500 font-bold flex items-center gap-0.5" title="Diferente do perfil">
                            <AlertCircle className="w-2 h-2" /> Perfil: {String(carProfile.kwhCostRate || (carProfile.vehicleType === 'eletrico' ? 1.05 : 5.50)).replace('.', ',')}
                          </span>
                        )}
                      </div>
                      <input
                        tabIndex={20}
                        type="text"
                        inputMode="decimal"
                        value={valorKwh}
                        onChange={(e) => {
                          // Allow numbers and a single comma
                          let val = e.target.value.replace(/[^0-9,]/g, '');
                          const parts = val.split(',');
                          if (parts.length > 2) {
                            val = parts[0] + ',' + parts.slice(1).join('');
                          }
                          setValorKwh(val);
                          setIsEnergyCostOverridden(false);
                        }}
                        className={`w-full bg-[#0d0d0f] border rounded-xl text-sm py-3 px-4 font-mono focus:outline-none focus:ring-1 transition-all ${
                          Math.abs((parseFloat(String(valorKwh).replace(',', '.')) || 0) - (carProfile.kwhCostRate || (carProfile.vehicleType === 'eletrico' ? 1.05 : 5.50))) > 0.01
                            ? 'border-amber-500/30 text-amber-200 focus:ring-amber-500/30'
                            : 'border-zinc-800/50 text-zinc-100 focus:ring-emerald-500/30'
                        }`}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-[11px] text-zinc-500 block font-bold uppercase tracking-wider">{carProfile.vehicleType === 'eletrico' ? 'Bateria (kWh)' : 'Tanque (Litros)'}</label>
                        {Math.abs((parseFloat(String(capacidadeBateria).replace(',', '.')) || 0) - (carProfile.batteryCapacityKwh || (carProfile.vehicleType === 'eletrico' ? 53.6 : 50))) > 0.1 && (
                          <span className="text-[9px] text-amber-500 font-bold flex items-center gap-0.5" title="Diferente do perfil">
                            <AlertCircle className="w-2 h-2" /> Perfil: {String(carProfile.batteryCapacityKwh || (carProfile.vehicleType === 'eletrico' ? 53.6 : 50)).replace('.', ',')}
                          </span>
                        )}
                      </div>
                      <input
                        tabIndex={21}
                        type="text"
                        inputMode="decimal"
                        value={capacidadeBateria}
                        onChange={(e) => {
                          const val = e.target.value.replace(/[^\d.,]/g, '');
                          setCapacidadeBateria(val);
                          setIsEnergyCostOverridden(false);
                        }}
                        className={`w-full bg-[#0d0d0f] border rounded-xl text-sm py-3 px-4 font-mono focus:outline-none focus:ring-1 transition-all ${
                          Math.abs((parseFloat(String(capacidadeBateria).replace(',', '.')) || 0) - (carProfile.batteryCapacityKwh || (carProfile.vehicleType === 'eletrico' ? 53.6 : 50))) > 0.1
                            ? 'border-amber-500/30 text-amber-200 focus:ring-amber-500/30'
                            : 'border-zinc-800/50 text-zinc-100 focus:ring-emerald-500/30'
                        }`}
                      />
                    </div>
                  </div>
                  
                  <div className="h-px bg-zinc-800/50 w-full my-1"></div>

                  <div className="grid grid-cols-[1fr_1fr_auto] gap-2.5 items-end">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <label className="text-[10px] sm:text-[11px] text-zinc-500 block font-bold uppercase tracking-wider truncate">KM Rodado</label>
                        {parseInt(String(kmRodado), 10) > 0 && (!sobrouBateria || String(sobrouBateria).trim() === '') && (
                          <span className="hidden sm:inline text-[9px] text-emerald-400 font-medium whitespace-nowrap">Auto-estimada</span>
                        )}
                      </div>
                      <input
                        ref={kmRodadoInputRef}
                        tabIndex={2}
                        enterKeyHint="next"
                        type="text"
                        inputMode="numeric"
                        placeholder="Ex: 180"
                        value={kmRodado}
                        onChange={(e) => {
                          // Allow only numbers
                          const val = e.target.value.replace(/\D/g, '');
                          setKmRodado(val);
                          setLastEditedEnergyField('km');
                          setIsEnergyCostOverridden(false);
                          batteryEstimateDismissedRef.current = false;
                        }}
                        onBlur={() => {
                          const num = parseInt(String(kmRodado), 10) || 0;
                          if (num > 0) {
                            setKmRodado(num.toString());
                            triggerBatteryEstimatePopup(num);
                          }
                        }}
                        onKeyDown={(e) => handleModalInputNext(e, nRidesInputRef)}
                        className="w-full bg-[#0d0d0f] border border-zinc-800/50 rounded-xl text-sm py-3 px-3.5 font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-emerald-500/30 transition-all"
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <label className="text-[10px] sm:text-[11px] text-zinc-500 block font-bold uppercase tracking-wider truncate">
                        {carProfile.vehicleType === 'eletrico' ? 'Custo Energia (R$)' : 'Custo Abastec. (R$)'}
                      </label>
                      <input
                        tabIndex={22}
                        type="text"
                        inputMode="numeric"
                        placeholder="0,00"
                        value={custoEnergia}
                        onChange={(e) => handleCurrencyChange(e.target.value, (val) => {
                          setCustoEnergia(val);
                          setIsEnergyCostOverridden(true);
                        })}
                        className="w-full bg-[#0d0d0f] border border-zinc-800/50 rounded-xl text-sm py-3 px-3.5 font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-emerald-500/30 transition-all"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        shouldFocusLastChargeRef.current = true;
                        setIsEnergyCostOverridden(false);
                        setStreetCharges(prev => [
                          ...prev,
                          { id: `rec-${Date.now()}-${prev.length + 1}`, value: '' }
                        ]);
                      }}
                      className="h-[46px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 active:scale-[0.98] border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center gap-1 whitespace-nowrap transition-all cursor-pointer shrink-0"
                      title="Adicionar recarga feita na rua (somada ao custo de casa saindo com 100%)"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Recarga</span>
                    </button>
                  </div>

                  {/* Recargas na rua + Resumo do gasto de energia no dia (Casa 100% → Sobrou% + Rua) */}
                  {streetCharges.length > 0 && (() => {
                    const capNum = parseFloat(String(capacidadeBateria).replace(',', '.')) || parseFloat(String(carProfile.batteryCapacityKwh)) || (carProfile.vehicleType === 'eletrico' ? 53.6 : 50);
                    const valKwhNum = parseFloat(String(valorKwh).replace(',', '.')) || parseFloat(String(carProfile.kwhCostRate)) || (carProfile.vehicleType === 'eletrico' ? 1.05 : 5.80);
                    const { cost: homeCostRaw, source: homeSource } = computeHomeEnergyCost(sobrouBateria, kmRodado, capNum, valKwhNum, lastEditedEnergyField);
                    const homeCost = homeCostRaw || 0;
                    const totalDayEnergy = isEnergyCostOverridden
                      ? parseNum(custoEnergia)
                      : Math.round((homeCost + totalStreetCharge) * 100) / 100;

                    const homeLabel = homeSource === 'bateria'
                      ? `Casa (100% → ${sobrouBateria}%)`
                      : homeSource === 'km'
                      ? 'Casa (estimada por KM)'
                      : 'Casa (saída 100%)';

                    return (
                      <div className="mt-2 pt-3 border-t border-zinc-800/60 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                            <Zap className="w-3 h-3" />
                            Recargas na Rua ({streetCharges.length})
                          </span>
                          <span className="text-[10px] text-zinc-500">
                            Saída de casa: 100%
                          </span>
                        </div>

                        <div className="space-y-2">
                          {streetCharges.map((charge, idx) => (
                            <div key={charge.id} className="flex items-center gap-2">
                              <span className="text-[11px] font-mono text-zinc-400 w-20 shrink-0">
                                Recarga {idx + 1}
                              </span>
                              <div className="relative flex-1">
                                <input
                                  ref={idx === streetCharges.length - 1 ? lastAddedChargeRef : undefined}
                                  type="text"
                                  inputMode="numeric"
                                  placeholder="0,00"
                                  value={charge.value}
                                  onChange={(e) => handleCurrencyChange(e.target.value, (val) => {
                                    setIsEnergyCostOverridden(false);
                                    setStreetCharges(prev => prev.map(item =>
                                      item.id === charge.id ? { ...item, value: val } : item
                                    ));
                                  })}
                                  className="w-full bg-[#0d0d0f] border border-amber-500/30 focus:border-amber-400 rounded-xl text-sm py-2 px-3 pr-9 font-mono text-amber-200 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-amber-500/30 transition-all"
                                />
                                <span className="absolute right-3 top-2.5 text-[10px] font-mono font-bold text-zinc-500">R$</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsEnergyCostOverridden(false);
                                  setStreetCharges(prev => prev.filter(item => item.id !== charge.id));
                                }}
                                className="p-2 rounded-xl text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-colors cursor-pointer shrink-0"
                                title="Remover recarga"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>

                        <div className="bg-[#0d0d0f]/90 border border-emerald-500/20 rounded-xl p-2.5 space-y-1 text-[11px] font-mono">
                          <div className="flex items-center justify-between gap-2 text-zinc-400">
                            <span className="font-sans">{homeLabel}</span>
                            <span>{formatBRL(homeCost)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-amber-300">
                            <span className="font-sans">Recarga na rua</span>
                            <span>+ {formatBRL(totalStreetCharge)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/80 font-bold text-emerald-400">
                            <span className="font-sans">Total gasto de energia no dia</span>
                            <span>{formatBRL(totalDayEnergy)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                  
                </div>

                {/* Car Daily / Rent input with smart rateio */}
                {(() => {
                  const [fYear, fMonth] = (formDate || '').split('-').map(Number);
                  const mKey = (fYear && fMonth) ? `${fYear}-${String(fMonth).padStart(2, '0')}` : `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
                  const cDays = carProfile.customWorkDays?.[mKey] || [];
                  
                  const rateInfo = (fYear && fMonth) 
                    ? getMonthWorkDaysAndRate(fYear, fMonth, getEffectiveMonthlyCost(fYear, fMonth), cDays) 
                    : getMonthWorkDaysAndRate(selectedYear, selectedMonth, getEffectiveMonthlyCost(selectedYear, selectedMonth), cDays);
                  
                  return (
                    <div className="space-y-1.5 bg-[#12161f]/80 border border-blue-950/40 p-3 rounded-xl">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] text-zinc-300 block font-bold uppercase tracking-wider">
                          Diária Carro / Despesa do Veículo (R$)
                        </label>
                        {!isDayOff && null}
                      </div>

                      <div className="relative">
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder={isDayOff ? "0,00 (Folga)" : "0,00"}
                          value={isDayOff ? '' : diariaCarro}
                          disabled={isDayOff}
                          onChange={(e) => handleCurrencyChange(e.target.value, setDiariaCarro)}
                          className={`w-full bg-[#11141a] border ${isDayOff ? 'border-zinc-850 text-zinc-600 bg-zinc-950/60' : 'border-blue-900/50 text-zinc-100 focus:ring-1 focus:ring-blue-500'} rounded-lg text-xs py-2 px-2.5 font-mono outline-none`}
                        />
                        {isDayOff && (
                          <span className="absolute right-3 top-2 text-[10px] text-amber-500 font-bold">
                            🌴 Folga (R$ 0,00)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[9px] text-zinc-400 pt-0.5">
                        <span>
                          {isDayOff 
                            ? 'Dia de folga: sem débito de diária.' 
                            : `Rateio de ${formatBRL(rateInfo.monthlyTotalCost)} em ${rateInfo.workDaysCount} dias selecionados (${MONTH_NAMES[(fMonth || selectedMonth) - 1]}).`}
                        </span>
                        <span className="text-zinc-500 font-mono">
                          {rateInfo.workDaysCount} dias úteis
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* ACCORDION 1: DESPESAS COM CARRO */}
                <div className="border border-zinc-850 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setIsCarExpensesOpen(!isCarExpensesOpen)}
                    className="w-full flex items-center justify-between p-3.5 bg-zinc-900/60 hover:bg-zinc-900 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-zinc-400">🚗</span>
                      <span className="text-xs font-bold text-zinc-200">Despesas com Carro</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-pink-400">
                        {formatBRL(parseNum(wash) + parseNum(toll) + parseNum(maintenance) + parseNum(parking) + parseNum(carOther))}
                      </span>
                      {isCarExpensesOpen ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
                    </div>
                  </button>

                  {isCarExpensesOpen && (
                    <div className="p-4 bg-zinc-950/80 border-t border-zinc-850 space-y-3 grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] text-zinc-400 font-medium">Aspiração (R$)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0,00"
                          value={parking}
                          onChange={(e) => handleCurrencyChange(e.target.value, setParking)}
                          className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-1.5 px-2.5 font-mono text-zinc-200"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between items-center">
                          <label className="text-[10px] text-zinc-400 font-medium">Pedágios (R$)</label>
                          <button 
                            type="button" 
                            onClick={() => setIsTollCalculatorOpen(true)}
                            className="text-[9px] text-emerald-500 font-bold hover:text-emerald-400 transition-colors flex items-center gap-0.5"
                          >
                            <PlusCircle className="w-2.5 h-2.5" />
                            + Novo
                          </button>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0,00"
                          value={toll}
                          onChange={(e) => handleCurrencyChange(e.target.value, setToll)}
                          className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-1.5 px-2.5 font-mono text-zinc-200"
                        />
                      </div>
                      <div className="space-y-1 col-span-2">
                        <label className="text-[10px] text-zinc-400 font-medium">Lava-jato / Limpeza (R$)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0,00"
                          value={wash}
                          onChange={(e) => handleCurrencyChange(e.target.value, setWash)}
                          className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-1.5 px-2.5 font-mono text-zinc-200"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-zinc-400 font-medium">Manutenção Extra (R$)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0,00"
                          value={maintenance}
                          onChange={(e) => handleCurrencyChange(e.target.value, setMaintenance)}
                          className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-1.5 px-2.5 font-mono text-zinc-200"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-zinc-400 font-medium">Outros Extra (R$)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0,00"
                          value={carOther}
                          onChange={(e) => handleCurrencyChange(e.target.value, setCarOther)}
                          className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-1.5 px-2.5 font-mono text-zinc-200"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* ACCORDION 2: ALIMENTAÇÃO */}
                <div className="border border-zinc-850 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setIsFoodExpensesOpen(!isFoodExpensesOpen)}
                    className="w-full flex items-center justify-between p-3.5 bg-zinc-900/60 hover:bg-zinc-900 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-zinc-400">🍴</span>
                      <span className="text-xs font-bold text-zinc-200">Alimentação</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-amber-500">
                        {formatBRL(parseNum(lunch) + parseNum(dinner) + parseNum(snacks) + parseNum(coffee))}
                      </span>
                      {isFoodExpensesOpen ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
                    </div>
                  </button>

                  {isFoodExpensesOpen && (
                    <div className="p-4 bg-zinc-950/80 border-t border-zinc-850 space-y-3 grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] text-zinc-400 font-medium">Café da manhã (R$)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0,00"
                          value={snacks}
                          onChange={(e) => handleCurrencyChange(e.target.value, setSnacks)}
                          className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-1.5 px-2.5 font-mono text-zinc-200"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-zinc-400 font-medium">Almoço (R$)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0,00"
                          value={lunch}
                          onChange={(e) => handleCurrencyChange(e.target.value, setLunch)}
                          className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-1.5 px-2.5 font-mono text-zinc-200"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-zinc-400 font-medium">Café da tarde (R$)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0,00"
                          value={coffee}
                          onChange={(e) => handleCurrencyChange(e.target.value, setCoffee)}
                          className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-1.5 px-2.5 font-mono text-zinc-200"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] text-zinc-400 font-medium">Jantar (R$)</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0,00"
                          value={dinner}
                          onChange={(e) => handleCurrencyChange(e.target.value, setDinner)}
                          className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-1.5 px-2.5 font-mono text-zinc-200"
                        />
                      </div>
                    </div>
                  )}
                </div>

              </div>

              {/* SECTION 3: FATURAMENTO POR APLICATIVO */}
              <div className="space-y-5">
                <div className="flex items-center gap-2 text-emerald-450 text-xs font-bold uppercase tracking-wider pt-2 border-t border-zinc-850">
                  <Coins className="w-4 h-4 text-emerald-400" />
                  <span>Faturamento por Aplicativo</span>
                </div>

                {/* 99 App Section */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-sky-400">99 App</div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Corridas</label>
                      <input
                        ref={nRidesInputRef}
                        tabIndex={3}
                        enterKeyHint="next"
                        type="number"
                        placeholder="Ex: 8"
                        value={nRides}
                        onChange={(e) => setNRides(e.target.value)}
                        onKeyDown={(e) => handleModalInputNext(e, nEarningsInputRef)}
                        className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Ganhos (R$)</label>
                      <input
                        ref={nEarningsInputRef}
                        tabIndex={4}
                        enterKeyHint="next"
                        type="text"
                        inputMode="numeric"
                        placeholder="0,00"
                        value={nEarnings}
                        onChange={(e) => handleCurrencyChange(e.target.value, setNEarnings)}
                        onKeyDown={(e) => handleModalInputNext(e, uRidesInputRef)}
                        className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Recomp. (R$)</label>
                      <input
                        ref={nBonusInputRef}
                        tabIndex={24}
                        enterKeyHint="next"
                        type="text"
                        inputMode="numeric"
                        placeholder="0,00"
                        value={nBonus}
                        onChange={(e) => handleCurrencyChange(e.target.value, setNBonus)}
                        onKeyDown={(e) => handleModalInputNext(e, uRidesInputRef)}
                        className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Uber Section */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-sky-400">Uber</div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Corridas</label>
                      <input
                        ref={uRidesInputRef}
                        tabIndex={5}
                        enterKeyHint="next"
                        type="number"
                        placeholder="Ex: 12"
                        value={uRides}
                        onChange={(e) => setURides(e.target.value)}
                        onKeyDown={(e) => handleModalInputNext(e, uEarningsInputRef)}
                        className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Ganhos (R$)</label>
                      <input
                        ref={uEarningsInputRef}
                        tabIndex={6}
                        enterKeyHint="next"
                        type="text"
                        inputMode="numeric"
                        placeholder="0,00"
                        value={uEarnings}
                        onChange={(e) => handleCurrencyChange(e.target.value, setUEarnings)}
                        onKeyDown={(e) => handleModalInputNext(e, pRidesInputRef)}
                        className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Recomp. (R$)</label>
                      <input
                        ref={uBonusInputRef}
                        tabIndex={25}
                        enterKeyHint="next"
                        type="text"
                        inputMode="numeric"
                        placeholder="0,00"
                        value={uBonus}
                        onChange={(e) => handleCurrencyChange(e.target.value, setUBonus)}
                        onKeyDown={(e) => handleModalInputNext(e, uAjInputRef)}
                        className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Ajuste (R$)</label>
                      <input
                        ref={uAjInputRef}
                        tabIndex={26}
                        enterKeyHint="next"
                        type="text"
                        inputMode="numeric"
                        placeholder="0,00"
                        value={uAj}
                        onChange={(e) => handleCurrencyChange(e.target.value, setUAj)}
                        onKeyDown={(e) => handleModalInputNext(e, pRidesInputRef)}
                        className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Particular / InDrive Section */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-sky-400">Particular / InDrive</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Corridas</label>
                      <input
                        ref={pRidesInputRef}
                        tabIndex={7}
                        enterKeyHint="next"
                        type="number"
                        placeholder="Ex: 2"
                        value={pRides}
                        onChange={(e) => setPRides(e.target.value)}
                        onKeyDown={(e) => handleModalInputNext(e, pEarningsInputRef)}
                        className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-zinc-400">Valor (R$)</label>
                      <input
                        ref={pEarningsInputRef}
                        tabIndex={8}
                        enterKeyHint="done"
                        type="text"
                        inputMode="numeric"
                        placeholder="0,00"
                        value={pEarnings}
                        onChange={(e) => handleCurrencyChange(e.target.value, setPEarnings)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveLog(e);
                          }
                        }}
                        className="w-full bg-[#11141a] border border-zinc-850 rounded-lg text-xs py-2 px-2.5 font-mono text-zinc-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Rewards and other sources */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] text-emerald-400 block font-bold">Recompensas / Bônus do Dia (Soma no valor do dia)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="0,00"
                      value={recompensasExtra}
                      onChange={(e) => handleCurrencyChange(e.target.value, setRecompensasExtra)}
                      className="w-full bg-[#11141a] border border-emerald-900/40 focus:border-emerald-500 rounded-lg text-xs py-2 px-2.5 font-mono text-emerald-300"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] text-amber-400 block font-bold leading-tight">
                      Anjo (Recebidos)
                      <span className="text-[9px] font-normal text-amber-500/80 block">Não soma no dia • Conta no consolidado do mês</span>
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="0,00"
                      value={outrasFontes}
                      onChange={(e) => handleCurrencyChange(e.target.value, setOutrasFontes)}
                      className="w-full bg-[#11141a] border border-amber-900/40 focus:border-amber-500 rounded-lg text-xs py-2 px-2.5 font-mono text-amber-300"
                    />
                  </div>
                </div>

              </div>

            </form>

            {/* Modal Actions Footer */}
            <div className="border-t border-zinc-850 px-5 py-4 flex justify-between items-center bg-[#13171e]">
              {modalDeleteStage > 0 ? (
                <div className="flex items-center gap-2 bg-red-950/90 border border-red-500/60 p-2 rounded-xl animate-fadeIn">
                  {modalDeleteStage === 1 && (
                    <button
                      type="button"
                      onClick={handleDeleteLog}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black rounded-lg cursor-pointer transition-all shadow-lg shadow-red-600/30 animate-pulse flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Tem certeza?</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setModalDeleteStage(0)}
                    className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded-lg cursor-pointer transition-all"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setModalDeleteStage(1)}
                  disabled={!editingLogId}
                  className="p-2.5 text-red-500 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-all disabled:opacity-20 cursor-pointer flex items-center gap-1.5"
                  title="Excluir Lançamento"
                >
                  <Trash2 className="w-5 h-5 stroke-[2]" />
                  <span className="text-xs font-bold hidden sm:inline">Excluir</span>
                </button>
              )}

              <div className="flex items-center gap-3">
                
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveLog}
                  className="px-5 py-2.5 bg-[#00e676] hover:bg-[#00c853] text-zinc-950 font-extrabold rounded-xl text-xs transition-all shadow-md cursor-pointer"
                >
                  Salvar Registro
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* MODAL DE PROJEÇÃO DE FECHAMENTO DO ANO */}
      {isProjectionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-[calc(env(safe-area-inset-bottom)+24px)] bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-[#12141a] border border-emerald-500/30 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            
            {/* Modal Header */}
            <div className="px-6 py-5 border-b border-zinc-800/80 bg-gradient-to-r from-emerald-950/40 via-zinc-900 to-zinc-950 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                  <TrendingUp className="w-6 h-6 stroke-[2.5]" />
                </div>
                <div>
                  <h2 className="text-lg font-black tracking-tight text-zinc-100 flex items-center gap-2">
                    Projeção de Fechamento do Ano ({selectedYear})
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Estimativa do resultado acumulado no bolso até 31 de Dezembro mantendo seu ritmo de rodagem
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsProjectionModalOpen(false)}
                className="p-2 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto space-y-6">

              {/* Selector / Pace Switcher */}
              <div className="bg-zinc-900/90 border border-zinc-800 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <label className="text-xs font-bold text-zinc-300 block">Base de Cálculo da Pegada:</label>
                  <p className="text-[11px] text-zinc-500">
                    Escolha se deseja projetar os meses restantes com a média de todo o ano ou com o ritmo deste mês.
                  </p>
                </div>
                <div className="flex bg-zinc-950 p-1 rounded-xl border border-zinc-800 gap-1 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setProjectionPaceMode('all_year')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      projectionPaceMode === 'all_year'
                        ? 'bg-emerald-500 text-zinc-950 shadow-md font-extrabold'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Média de Todos os Meses ({projectionData.completedMonthsCount} m)
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectionPaceMode('selected_month')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      projectionPaceMode === 'selected_month'
                        ? 'bg-emerald-500 text-zinc-950 shadow-md font-extrabold'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Ritmo de {MONTH_NAMES[selectedMonth - 1]}
                  </button>
                </div>
              </div>

              {/* Highlight Card for Current Selected Month Projection */}
              <div className="bg-gradient-to-r from-emerald-950/40 via-zinc-900 to-zinc-900 border border-emerald-500/30 p-4 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                    <TrendingUp className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-zinc-200 uppercase tracking-wider flex items-center gap-2">
                      Projeção do Mês de {MONTH_NAMES[selectedMonth - 1]} ({selectedYear})
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        {currentMonthProj?.workDays || 0} dias rodados
                      </span>
                    </h4>
                    <p className="text-[11px] text-zinc-400">
                      Estimativa de fechamento mantendo a média diária até completar o mês (meta de 26 dias úteis)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                  <div className="bg-zinc-950/80 px-3 py-1.5 rounded-lg border border-zinc-800">
                    <span className="text-[10px] text-zinc-500 block uppercase font-sans font-bold">Bruto Est.</span>
                    <span className="font-extrabold text-blue-400">{formatBRL(currentMonthProj?.projGross || 0)}</span>
                  </div>
                  <div className="bg-zinc-950/80 px-3 py-1.5 rounded-lg border border-zinc-800">
                    <span className="text-[10px] text-zinc-500 block uppercase font-sans font-bold">Custos Est.</span>
                    <span className="font-extrabold text-amber-400">{formatBRL((currentMonthProj?.projVarCosts || 0) + (currentMonthProj?.projFixed || 0))}</span>
                  </div>
                  <div className="bg-emerald-950/60 px-3.5 py-1.5 rounded-lg border border-emerald-500/40">
                    <span className="text-[10px] text-emerald-400 block uppercase font-sans font-bold">Líquido Est. (Bolso)</span>
                    <span className="font-black text-emerald-300 text-sm">{formatBRL(currentMonthProj?.projNet || 0)}</span>
                  </div>
                </div>
              </div>

              {/* Top Highlights KPIs */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                
                {/* Projected Gross */}
                <div className="bg-zinc-900/80 border border-zinc-800 p-5 rounded-xl space-y-2 relative overflow-hidden">
                  <div className="flex justify-between items-center text-zinc-400 text-xs font-bold uppercase tracking-wider">
                    <span>Faturamento Bruto Ano</span>
                    <Coins className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-2xl font-black text-emerald-400 font-mono tracking-tight">
                    {formatBRL(projectionData.projectedGrossTotal)}
                  </div>
                  <div className="text-[11px] text-zinc-400 flex items-center justify-between border-t border-zinc-800/60 pt-2">
                    <span>Já faturado: <strong className="text-zinc-200 font-mono">{formatBRL(projectionData.totalRealizedGrossSoFar)}</strong></span>
                  </div>
                </div>

                {/* Projected Net Profit */}
                <div className="bg-gradient-to-br from-emerald-950/40 via-zinc-900 to-zinc-900 border border-emerald-500/30 p-5 rounded-xl space-y-2 relative overflow-hidden shadow-lg shadow-emerald-500/5">
                  <div className="flex justify-between items-center text-emerald-400 text-xs font-bold uppercase tracking-wider">
                    <span>Lucro Líquido Real (Ano)</span>
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-3xl font-black text-emerald-300 font-mono tracking-tight">
                    {formatBRL(projectionData.projectedNetTotal)}
                  </div>
                  <div className="text-[11px] text-zinc-300 flex items-center justify-between border-t border-emerald-900/30 pt-2">
                    <span>Sobras acumuladas no bolso ao fim de 12 meses</span>
                  </div>
                </div>

                {/* Monthly Net Average */}
                <div className="bg-zinc-900/80 border border-zinc-800 p-5 rounded-xl space-y-2">
                  <div className="flex justify-between items-center text-zinc-400 text-xs font-bold uppercase tracking-wider">
                    <span>Média Mensal Líquida</span>
                    <Award className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-2xl font-black text-amber-400 font-mono tracking-tight">
                    {formatBRL(projectionData.monthlyNetAvg)} / mês
                  </div>
                  <div className="text-[11px] text-zinc-400 flex items-center justify-between border-t border-zinc-800/60 pt-2">
                    <span>Faturamento mensal médio: <strong className="text-zinc-200 font-mono">{formatBRL(projectionData.monthlyGrossAvg)}</strong></span>
                  </div>
                </div>

              </div>

              {/* Summary Metrics & Cost Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 bg-zinc-950/60 p-4 rounded-xl border border-zinc-850">
                <div>
                  <span className="text-[10px] font-bold text-zinc-500 uppercase block">Despesas Fixas (12 Meses)</span>
                  <span className="text-sm font-extrabold font-mono text-red-400">{formatBRL(projectionData.projectedFixedTotal)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-zinc-500 uppercase block">Custos Variáveis Estimados</span>
                  <span className="text-sm font-extrabold font-mono text-amber-400">{formatBRL(projectionData.projectedVarCostsTotal)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-zinc-500 uppercase block">KM Total Estimado no Ano</span>
                  <span className="text-sm font-extrabold font-mono text-zinc-200">{Math.round(projectionData.projectedKmTotal).toLocaleString('pt-BR')} KM</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-zinc-500 uppercase block">Corridas Estimadas</span>
                  <span className="text-sm font-extrabold font-mono text-zinc-200">{Math.round(projectionData.projectedRidesTotal).toLocaleString('pt-BR')} corridas</span>
                </div>
              </div>

              {/* Detailed Month-by-Month Breakdown Table */}
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <h3 className="text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-2">
                    <span>Detalhamento Mês a Mês do Ano ({selectedYear})</span>
                  </h3>
                  <div className="flex items-center gap-3 text-[10px]">
                    <span className="flex items-center gap-1 text-emerald-400"><span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span> Realizado</span>
                    <span className="flex items-center gap-1 text-sky-400"><span className="w-2 h-2 rounded-full bg-sky-500 inline-block"></span> Projetado</span>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-900/80 border-b border-zinc-800 text-zinc-400 font-mono text-[11px]">
                        <th className="py-2.5 px-3">Mês</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                        <th className="py-2.5 px-3 text-right text-blue-400">Fat. Bruto</th>
                        <th className="py-2.5 px-3 text-right">Custos Var.</th>
                        <th className="py-2.5 px-3 text-right">Desp. Fixas</th>
                        <th className="py-2.5 px-3 text-right font-bold text-emerald-400">Resultado Líquido</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-850/60 font-mono">
                      {projectionData.fullYearBreakdown.map((m) => (
                        <tr key={m.monthNum} className={`hover:bg-zinc-900/50 transition-colors ${m.monthNum === selectedMonth ? 'bg-zinc-900/30' : ''}`}>
                          <td className="py-2 px-3 font-sans font-bold text-zinc-200 flex items-center gap-2">
                            <span>{m.monthName}</span>
                            {m.monthNum === selectedMonth && <span className="text-[9px] bg-amber-500/20 text-amber-400 border border-amber-500/30 px-1.5 py-0.2 rounded">Atual</span>}
                          </td>
                          <td className="py-2 px-3 text-center">
                            {!m.isProjected ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase">
                                Realizado
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-sky-500/10 text-sky-400 border border-sky-500/20 uppercase">
                                Projetado
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right text-blue-300">{formatBRL(m.projGross)}</td>
                          <td className="py-2 px-3 text-right text-red-400/90">-{formatBRL(m.projVarCosts)}</td>
                          <td className="py-2 px-3 text-right text-amber-400/90">-{formatBRL(m.projFixed)}</td>
                          <td className={`py-2 px-3 text-right font-bold ${m.projNet >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {formatBRL(m.projNet)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-zinc-900 border-t-2 border-zinc-800 font-mono font-black text-xs text-zinc-100">
                      <tr>
                        <td className="py-3 px-3 font-sans uppercase text-blue-400" colSpan={2}>Total Fechamento do Ano</td>
                        <td className="py-3 px-3 text-right text-blue-400">{formatBRL(projectionData.projectedGrossTotal)}</td>
                        <td className="py-3 px-3 text-right text-red-400">-{formatBRL(projectionData.projectedVarCostsTotal)}</td>
                        <td className="py-3 px-3 text-right text-amber-400">-{formatBRL(projectionData.projectedFixedTotal)}</td>
                        <td className="py-3 px-3 text-right text-emerald-400 text-sm">{formatBRL(projectionData.projectedNetTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="border-t border-zinc-800 px-6 py-4 bg-zinc-950 flex justify-between items-center">
              <span className="text-[11px] text-zinc-500">
                Projeção baseada nos registros reais armazenados do ano de {selectedYear}.
              </span>
              <button
                type="button"
                onClick={() => setIsProjectionModalOpen(false)}
                className="px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black rounded-xl text-xs transition-all shadow-lg cursor-pointer"
              >
                Entendido
              </button>
            </div>

          </div>
        </div>
      )}

      {/* MODAL DE ASSISTENTE DE BUSCA DE DADOS (VOZ E TEXTO) */}
      {isAssistantOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-[calc(env(safe-area-inset-bottom)+24px)] bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-[#0f1117] border border-indigo-500/40 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto relative">
            
            {/* Modal Header */}
            <div className="px-6 py-5 border-b border-zinc-800/80 bg-gradient-to-r from-indigo-950/80 via-purple-950/60 to-zinc-950 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-indigo-500/20 border border-indigo-500/40 text-indigo-400 rounded-xl shadow-lg shadow-indigo-500/10">
                  <Bot className="w-6 h-6 stroke-[2.2]" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold tracking-tight text-zinc-100 flex items-center gap-2">
                    Assistente de Dados (Voz & Texto)
                    <span className="text-[10px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 px-2 py-0.5 rounded-full font-bold animate-pulse">
                      IA Gemini
                    </span>
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Localize faturamentos, rodagens, baterias, despesas ou metas por comando de voz ou digitação
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  stopAssistantSpeaking();
                  stopAssistantListening();
                  setIsAssistantOpen(false);
                }}
                className="p-2 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5">

              {/* Input Area (Text + Mic Button) */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Digite ou Fale o que deseja localizar:</span>
                </label>

                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={assistantQuery}
                    onChange={(e) => setAssistantQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !isAssistantSearching) {
                        handleAssistantSearch();
                      }
                    }}
                    placeholder="Ex: Quanto ganhei na Uber este mês? Ou qual o meu dia com maior faturamento?"
                    className="w-full pl-4 pr-24 py-3 bg-zinc-900/90 border border-zinc-800 rounded-xl text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-indigo-500/80 focus:ring-1 focus:ring-indigo-500/80 transition-all"
                  />

                  <div className="absolute right-2 flex items-center gap-1">
                    {/* Microphone Toggle Button */}
                    <button
                      type="button"
                      onClick={isAssistantListening ? stopAssistantListening : startAssistantListening}
                      className={`p-2 rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                        isAssistantListening
                          ? 'bg-rose-500 text-white animate-pulse shadow-md shadow-rose-500/30'
                          : 'bg-indigo-500/20 text-indigo-300 hover:bg-indigo-500/30 border border-indigo-500/30'
                      }`}
                      title={isAssistantListening ? "Clique para parar a gravação de voz" : "Clique para falar por voz"}
                    >
                      {isAssistantListening ? (
                        <MicOff className="w-4 h-4 text-white" />
                      ) : (
                        <Mic className="w-4 h-4 text-indigo-300" />
                      )}
                    </button>

                    {/* Search Submit Button */}
                    <button
                      type="button"
                      onClick={() => handleAssistantSearch()}
                      disabled={isAssistantSearching || !assistantQuery.trim()}
                      className="p-2 bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 disabled:hover:bg-indigo-500 text-zinc-950 rounded-lg transition-all cursor-pointer font-bold flex items-center justify-center"
                      title="Enviar busca"
                    >
                      {isAssistantSearching ? (
                        <Loader2 className="w-4 h-4 animate-spin text-zinc-950" />
                      ) : (
                        <Send className="w-4 h-4 text-zinc-950" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Voice Listening Wave Indicator */}
                {isAssistantListening && (
                  <div className="bg-indigo-950/40 border border-indigo-500/40 px-4 py-2.5 rounded-xl flex items-center justify-between animate-pulse">
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-300">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                      <span>Ouvindo sua voz... Fale normalmente</span>
                    </div>
                    <span className="text-[11px] text-zinc-400 italic">
                      "{assistantQuery || 'Aguardando fala...'}"
                    </span>
                  </div>
                )}
              </div>

              {/* Suggestions / Prompt Chips */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Lightbulb className="w-3 h-3 text-amber-400" />
                  Sugestões de Perguntas Rápidas:
                </span>
                <div className="flex flex-wrap gap-2">
                  {[
                    "Quanto ganhei no total este mês?",
                    "Em quais dias bati a meta de R$ 500?",
                    "Qual aplicativo rendeu mais, Uber ou 99?",
                    "Quanto gastei com recarga/abastecimento?",
                    "Qual foi o meu dia mais lucrativo do ano?",
                    "Qual o meu gasto acumulado com lavagem?"
                  ].map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setAssistantQuery(chip);
                        handleAssistantSearch(chip);
                      }}
                      className="px-3 py-1.5 bg-zinc-900 hover:bg-indigo-950/60 border border-zinc-800 hover:border-indigo-500/40 text-zinc-300 hover:text-indigo-300 rounded-lg text-xs font-medium transition-all cursor-pointer text-left"
                    >
                      💡 {chip}
                    </button>
                  ))}
                </div>
              </div>

              {/* Error Box */}
              {assistantError && (
                <div className="bg-rose-950/30 border border-rose-500/40 p-3.5 rounded-xl text-rose-300 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{assistantError}</span>
                </div>
              )}

              {/* Loading Spinner */}
              {isAssistantSearching && (
                <div className="p-8 bg-zinc-900/40 border border-zinc-800 rounded-xl flex flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
                  <p className="text-xs font-bold text-indigo-300">Analisando histórico de lançamentos com a IA...</p>
                  <p className="text-[11px] text-zinc-500">Buscando correspondências em todas as corridas, baterias e gastos.</p>
                </div>
              )}

              {/* Search Result Box */}
              {assistantResult && !isAssistantSearching && (
                <div className="bg-zinc-900/80 border border-indigo-500/30 rounded-xl p-5 space-y-4 shadow-xl">
                  
                  <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
                    <div className="flex items-center gap-2">
                      <Bot className="w-4 h-4 text-indigo-400" />
                      <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider">Resposta Encontrada</span>
                    </div>

                    {/* Audio Readout Controls */}
                    <div className="flex items-center gap-2">
                      {isAssistantSpeaking ? (
                        <button
                          type="button"
                          onClick={stopAssistantSpeaking}
                          className="px-3 py-1 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer animate-pulse"
                        >
                          <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                          <span>Parar Áudio</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => speakAssistantAnswer(assistantResult.speechText)}
                          className="px-3 py-1 bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Ouvir em Voz Alta</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Highlight Metric Badge */}
                  {assistantResult.highlightMetric && (
                    <div className="bg-indigo-950/60 border border-indigo-500/40 px-4 py-2.5 rounded-lg flex items-center justify-between">
                      <span className="text-xs text-zinc-400 font-medium">Destaque Localizado:</span>
                      <span className="text-sm font-extrabold text-indigo-300 font-mono">
                        {assistantResult.highlightMetric}
                      </span>
                    </div>
                  )}

                  {/* Text Answer */}
                  <div className="text-xs text-zinc-200 leading-relaxed space-y-2 whitespace-pre-line font-sans">
                    {assistantResult.textAnswer}
                  </div>

                  {/* Matching Dates Badges & Actions */}
                  {assistantResult.matchingDates && assistantResult.matchingDates.length > 0 && (
                    <div className="pt-3 border-t border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-bold text-zinc-400">Datas Localizadas:</span>
                        {assistantResult.matchingDates.map((dateStr, dIdx) => (
                          <button
                            key={dIdx}
                            type="button"
                            onClick={() => {
                              openModalForDate(dateStr);
                              setIsAssistantOpen(false);
                            }}
                            className="px-2.5 py-1 bg-indigo-500/20 border border-indigo-500/40 hover:bg-indigo-500/30 text-indigo-300 font-mono font-bold text-[11px] rounded-md transition-all cursor-pointer"
                            title="Clique para abrir e editar este dia"
                          >
                            📅 {dateStr}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsAssistantOpen(false)}
                        className="px-3 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-lg text-xs font-extrabold transition-all cursor-pointer self-end sm:self-auto"
                      >
                        Ver no Calendário ✨
                      </button>
                    </div>
                  )}

                </div>
              )}

            </div>

            {/* Modal Footer */}
            <div className="border-t border-zinc-800 px-6 py-4 bg-zinc-950 flex justify-between items-center text-[11px] text-zinc-500">
              <span>Pesquisa alimentada pelo modelo Gemini e síntese de voz nativa.</span>
              <button
                type="button"
                onClick={() => {
                  stopAssistantSpeaking();
                  stopAssistantListening();
                  setIsAssistantOpen(false);
                }}
                className="px-5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold rounded-xl text-xs transition-all cursor-pointer"
              >
                Fechar
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Help & Settings Modal (Menu de Ajuda com Engrenagem e IA) */}
      {isHelpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="bg-[#111318] border border-zinc-750 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-800 shadow-2xl flex flex-col relative">
            
            {/* Modal Header */}
            <div className="p-5 border-b border-zinc-800 bg-zinc-950 flex flex-col gap-4 shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="shrink-0">
                    <GkdMobilityLogo size="sm" />
                  </div>                  <div>
                    <h2 className="text-base sm:text-lg font-black text-zinc-100 flex items-center gap-2">
                      Central de Ajuda, Guia & Configurações
                      <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
                        GKD Mobility
                      </span>
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Instruções detalhadas, cálculos explicados e suporte operacional para motoristas.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsHelpModalOpen(false)}
                  className="p-2 hover:bg-zinc-800 rounded-xl text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Navigation Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {[
                  { id: 'geral', label: '⚡ Ações & Atalhos', icon: Settings },
                  { id: 'guia', label: '📱 Como Lançar', icon: CalendarIcon },
                  { id: 'energia', label: '⚡ Energia & Autonomia', icon: Zap },
                  { id: 'diaria', label: '🚗 Despesas & Diária', icon: Car },
                  { id: 'kpis', label: '📊 Métricas & Lucro', icon: TrendingUp },
                  { id: 'ia', label: '🎙️ Assistente IA', icon: Bot },
                  { id: 'faq', label: '❓ FAQ Dúvidas', icon: Info }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHelpActiveTab(tab.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
                      helpActiveTab === tab.id
                        ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/30'
                        : 'bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                    }`}
                  >
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 space-y-6 shrink-0">
              
              {/* TAB 1: GERAL & AÇÕES RÁPIDAS */}
              {helpActiveTab === 'geral' && (
                <div className="space-y-6">

                  {/* IA BANNER DESTACADO DENTRO DO MENU DE AJUDA */}
                  <div className="bg-gradient-to-r from-indigo-950/70 via-purple-950/50 to-indigo-950/70 border border-indigo-500/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl">
                    <div className="flex items-center gap-3.5">
                      <div className="p-3 bg-indigo-500/20 border border-indigo-500/40 rounded-xl text-indigo-300">
                        <Bot className="w-6 h-6 stroke-[2.2]" />
                      </div>
                      <div>
                        <h4 className="text-sm font-extrabold text-indigo-200 flex items-center gap-2">
                          Assistente de Voz & Perguntas Inteligentes
                          <span className="text-[10px] bg-indigo-500/30 text-indigo-300 border border-indigo-500/40 px-2 py-0.5 rounded-full font-bold">
                            Voz & Texto
                          </span>
                        </h4>
                        <p className="text-xs text-zinc-300 mt-0.5 leading-relaxed">
                          Consulte lucros, médias por hora, KM rodado e compare rendimento entre Uber e 99 apenas conversando com o assistente.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setIsHelpModalOpen(false);
                        setIsAssistantOpen(true);
                        setAssistantError(null);
                      }}
                      className="px-4 py-2.5 bg-indigo-500 hover:bg-indigo-400 text-zinc-950 font-black rounded-xl text-xs transition-all shadow-lg shadow-indigo-500/20 cursor-pointer flex items-center gap-2 shrink-0 group w-full sm:w-auto justify-center"
                    >
                      <Sparkles className="w-4 h-4 text-zinc-950 group-hover:rotate-12 transition-transform" />
                      <span>Abrir IA de Perguntas</span>
                    </button>
                  </div>

                  {/* ATALHOS RÁPIDOS DE AÇÕES E CONFIGURAÇÕES */}
                  <div className="space-y-2.5">
                    <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block">
                      Ações Rápidas & Configurações:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* NOVO REGISTRO */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsHelpModalOpen(false);
                          handleOpenNewLog();
                        }}
                        className="p-3 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 hover:border-emerald-500/60 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-emerald-500 text-zinc-950 rounded-lg group-hover:scale-110 transition-transform">
                          <Plus className="w-4 h-4 stroke-[2.5]" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-emerald-300 block group-hover:text-emerald-200">Novo Registro (Registrar Dia)</span>
                          <span className="text-[11px] text-zinc-400">Lançamento de KM, corridas e despesas</span>
                        </div>
                      </button>

                      {/* DADOS DO VEÍCULO */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsHelpModalOpen(false);
                          setIsCarModalOpen(true);
                        }}
                        className="p-3 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-emerald-500/40 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg group-hover:scale-110 transition-transform">
                          <Car className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-zinc-200 block group-hover:text-emerald-400">Dados do Veículo & Despesas Fixas</span>
                          <span className="text-[11px] text-zinc-400">Elétrico / Combustão, IPVA, seguro, washpass</span>
                        </div>
                      </button>

                      {/* PROJEÇÃO ANUAL */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsHelpModalOpen(false);
                          setIsProjectionModalOpen(true);
                        }}
                        className="p-3 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-teal-500/40 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-teal-500/10 text-teal-400 rounded-lg group-hover:scale-110 transition-transform">
                          <TrendingUp className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-zinc-200 block group-hover:text-teal-300">Projeção & Metas Anuais</span>
                          <span className="text-[11px] text-zinc-400">Estimativas de faturamento e lucro do ano</span>
                        </div>
                      </button>

                      {/* EXPORTAR BACKUP MEMÓRIA INTERNA */}
                      <div className="col-span-1 sm:col-span-2 p-3 bg-zinc-900/80 border border-zinc-800 rounded-xl space-y-2">
                        <span className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider block">
                          Período do Backup:
                        </span>
                        <div className="grid grid-cols-4 gap-1.5">
                          {(['all', 'week', 'month', 'year'] as const).map((s) => {
                            const labels = { all: 'Tudo', week: 'Semana', month: 'Mês', year: 'Ano' };
                            const isActive = exportScope === s;
                            return (
                              <button
                                key={s}
                                type="button"
                                onClick={() => setExportScope(s)}
                                className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                                  isActive
                                    ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                                }`}
                              >
                                {labels[s]}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleInternalExport()}
                        className="p-3 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 hover:border-emerald-500/60 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-emerald-500 text-zinc-950 rounded-lg group-hover:scale-110 transition-transform">
                          <FolderDown className="w-4 h-4 stroke-[2.5]" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-emerald-300 block group-hover:text-emerald-200">Fazer Backup JSON ({exportScope === 'all' ? 'Tudo' : exportScope === 'year' ? 'Ano' : exportScope === 'month' ? 'Mês' : 'Semana'})</span>
                          <span className="text-[11px] text-zinc-400">Salvar na pasta escolhida no aparelho (Seletor Nativo)</span>
                        </div>
                      </button>

                      {/* IMPORTAR BACKUP MEMÓRIA INTERNA */}
                      <button
                        type="button"
                        onClick={() => internalFileInputRef.current?.click()}
                        className="p-3 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 hover:border-emerald-500/60 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-emerald-500 text-zinc-950 rounded-lg group-hover:scale-110 transition-transform">
                          <Upload className="w-4 h-4 stroke-[2.5]" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-emerald-300 block group-hover:text-emerald-200">Importar Backup (Memória Interna)</span>
                          <span className="text-[11px] text-zinc-400">Restaurar dados de arquivo JSON (.json)</span>
                        </div>
                      </button>
                      <input 
                        type="file" 
                        ref={internalFileInputRef} 
                        onChange={handleInternalImportFile} 
                        accept=".json,.zip" 
                        className="hidden" 
                      />

                      {internalBackupMessage && (
                        <div className="col-span-1 sm:col-span-2 p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-xs text-emerald-200 font-semibold flex items-center gap-2 animate-fade-in">
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                          <span>{internalBackupMessage}</span>
                        </div>
                      )}

                      {/* FALE CONOSCO (WHATSAPP) */}
                      <button
                        type="button"
                        onClick={() => {
                          const appName = "GKD Controle Diário";
                          const phoneNumber = "5511953292570";
                          const text = encodeURIComponent(`Olá! Tenho uma sugestão/dúvida sobre o aplicativo ${appName}: `);
                          window.open(`https://wa.me/${phoneNumber}?text=${text}`, '_blank');
                        }}
                        className="p-3 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-emerald-500/40 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg group-hover:scale-110 transition-transform">
                          <MessageSquare className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-zinc-200 block group-hover:text-emerald-400">Fale Conosco (WhatsApp)</span>
                          <span className="text-[11px] text-zinc-400">Suporte direto com a equipe de engenharia</span>
                        </div>
                      </button>

                      {/* CONSOLIDAR DADOS DO ANO */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsHelpModalOpen(false);
                          handleConsolidateData();
                        }}
                        className="p-3 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-amber-500/40 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-amber-500/10 text-amber-400 rounded-lg group-hover:scale-110 transition-transform">
                          <CalendarIcon className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-zinc-200 block group-hover:text-amber-300">Consolidar Dados do Ano</span>
                          <span className="text-[11px] text-zinc-400">Auditar e sincronizar registros anuais</span>
                        </div>
                      </button>

                      {/* VARREDURA PROFUNDA */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsHelpModalOpen(false);
                          handleDeepSweep();
                        }}
                        className="p-3 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-sky-500/40 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-sky-500/10 text-sky-400 rounded-lg group-hover:scale-110 transition-transform">
                          <ShieldCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-zinc-200 block group-hover:text-sky-300">Auditoria</span>
                          <span className="text-[11px] text-zinc-400">Auditoria completa de integridade local</span>
                        </div>
                      </button>

                      {/* PERMISSÕES DO SISTEMA */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsHelpModalOpen(false);
                          setIsPermissionsModalOpen(true);
                        }}
                        className="p-3 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-emerald-500/40 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg group-hover:scale-110 transition-transform">
                          <ShieldCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-zinc-200 block group-hover:text-emerald-400">Permissões e Notificações do Sistema</span>
                          <span className="text-[11px] text-zinc-400">Ver e gerenciar todas as permissões e alertas</span>
                        </div>
                      </button>

                      {/* APAGAR TODOS OS DADOS */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsHelpModalOpen(false);
                          setIsConfirmClearAllModalOpen(true);
                        }}
                        className="p-3 bg-red-950/30 hover:bg-red-900/50 border border-red-850/80 hover:border-red-500/60 rounded-xl flex items-center gap-3 text-left transition-all cursor-pointer group"
                      >
                        <div className="p-2 bg-red-500/20 text-red-400 rounded-lg group-hover:scale-110 transition-transform">
                          <Trash2 className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-xs font-bold text-red-300 block group-hover:text-red-200">Apagar Todos os Dados</span>
                          <span className="text-[11px] text-zinc-400">Zerar todos os lançamentos da planilha</span>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: GUIA PASSO A PASSO */}
              {helpActiveTab === 'guia' && (
                <div className="space-y-4">
                  <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-2">
                    <h3 className="text-sm font-extrabold text-emerald-300 flex items-center gap-2">
                      <CalendarIcon className="w-4 h-4 text-emerald-400" />
                      1. Fluxo Diário de Lançamento
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Ao finalizar seu turno de trabalho, basta clicar no dia correspondente no calendário ou abrir o botão <b>"Novo Registro"</b>. Você pode preencher manualmente ou usar a câmera/IA para leitura automática dos prints de Uber, 99 e comprovantes.
                    </p>
                  </div>

                  <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-2">
                    <h3 className="text-sm font-extrabold text-amber-300 flex items-center gap-2">
                      <Gauge className="w-4 h-4 text-amber-400" />
                      2. Controle de Quilometragem (KM) e Odômetro
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Você pode informar a quilometragem de duas formas:
                    </p>
                    <ul className="text-xs text-zinc-300 space-y-1.5 list-disc list-inside">
                      <li><b>KM Rodado no Dia:</b> Digite diretamente quantos KM rodou no dia (ex: 210 KM).</li>
                      <li><b>Odômetro Total:</b> Se digitar o odômetro total do painel (ex: 45.320 KM), o app detecta o último odômetro registrado e sugere abater automaticamente a diferença para calcular apenas o percurso do dia.</li>
                    </ul>
                  </div>

                  <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-2">
                    <h3 className="text-sm font-extrabold text-blue-300 flex items-center gap-2">
                      <Receipt className="w-4 h-4 text-blue-400" />
                      3. Divisão de Corridas & Plataformas
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      O app permite separar faturamento bruto, número de viagens e bônus/incentivos para cada aplicativo: <b>Uber</b>, <b>99</b>, <b>Particular</b>, <b>Recompensas Extras</b> e <b>Outras Fontes</b>. Isso permite saber exatamente qual plataforma é mais rentável por KM rodado.
                    </p>
                  </div>

                  <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-2">
                    <h3 className="text-sm font-extrabold text-rose-300 flex items-center gap-2">
                      <Utensils className="w-4 h-4 text-rose-400" />
                      4. Refeições e Despesas Operacionais do Dia
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Registre seus gastos com <b>Almoço, Jantar e Café</b>, além de despesas do veículo no dia (<b>Lavagem, Pedágio, Aspiração, Recarga de Rua e Manutenções Rápidas</b>). Todos os custos são abatidos para exibir o <b>Lucro Líquido Real</b> que vai para o seu bolso.
                    </p>
                  </div>
                </div>
              )}

              {/* TAB 4: ENERGIA & VEÍCULO */}
              {helpActiveTab === 'energia' && (
                <div className="space-y-4">
                  <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-2">
                    <h3 className="text-sm font-extrabold text-emerald-300 flex items-center gap-2">
                      <Zap className="w-4 h-4 text-emerald-400" />
                      Veículo Elétrico vs. Combustão
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      No menu <b>"Dados do Veículo"</b>, configure seu tipo de carro:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div className="p-3 bg-emerald-950/30 border border-emerald-500/30 rounded-xl space-y-1">
                        <span className="text-xs font-bold text-emerald-300 block">⚡ Veículo Elétrico</span>
                        <p className="text-[11px] text-zinc-300 leading-relaxed">
                          Informe a capacidade da bateria (kWh), valor do kWh cobrado no seu carregador/posto e a autonomia média (KM). O gasto é calculado por porcentagem consumida ou proporção por KM.
                        </p>
                      </div>
                      <div className="p-3 bg-amber-950/30 border border-amber-500/30 rounded-xl space-y-1">
                        <span className="text-xs font-bold text-amber-300 block">⛽ Veículo a Combustão</span>
                        <p className="text-[11px] text-zinc-300 leading-relaxed">
                          Informe a média de consumo do carro (KM/L) e o preço atual do litro da gasolina/etanol/GNV. O app calcula o custo exato do combustível por KM percorrido.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-2">
                    <h4 className="text-xs font-bold text-zinc-200">Fórmula de Gasto Energético Automático:</h4>
                    <p className="text-xs text-zinc-300 font-mono bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
                      Gasto Diário = (KM Rodado ÷ Autonomia Estimada) × Capacidade (kWh ou Litros) × Valor Unitário (R$/kWh ou R$/L)
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Se você digitar um valor manual de recarga/combustível no dia, o valor manual sobrepõe o cálculo automático para garantir precisão absoluta.
                    </p>
                  </div>
                </div>
              )}

              {/* TAB 5: DESPESAS & RATEIO DA DIÁRIA */}
              {helpActiveTab === 'diaria' && (
                <div className="space-y-4">
                  <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-2">
                    <h3 className="text-sm font-extrabold text-indigo-300 flex items-center gap-2">
                      <Car className="w-4 h-4 text-indigo-400" />
                      Regra de Rateio da Diária do Carro (Segunda a Sábado)
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Para que o motorista tenha folgas saudáveis aos Domingos sem distorcer o custo fixo, o aplicativo divide o total das despesas fixas mensais exclusivamente pelos dias úteis e sábados do mês (Segunda a Sábado, ~26 dias trabalháveis).
                    </p>
                  </div>

                  <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-3">
                    <h4 className="text-xs font-bold text-zinc-200">Como Cadastrar suas Despesas Fixas:</h4>
                    <ul className="text-xs text-zinc-300 space-y-2 list-disc list-inside">
                      <li><b>No Botão "Dados do Veículo":</b> Cadastre financiamento, parcela do carro, aluguel, seguro auto, IPVA, licenciamento e washpass/lavagens mensais.</li>
                      <li><b>No Scanner de Documentos:</b> Você também pode enviar comprovantes ou relatórios com parcelas e descrições para cadastrar despesas fixas de qualquer mês com IA.</li>
                      <li><b>Abatimento Automático:</b> Ao abrir um dia de Segunda a Sábado, a diária calculada é sugerida automaticamente para rateio justo do custo do carro.</li>
                    </ul>
                  </div>
                </div>
              )}

              {/* TAB 6: KPIS & LUCRO REAL */}
              {helpActiveTab === 'kpis' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 bg-emerald-950/20 border border-emerald-500/30 rounded-xl space-y-1.5">
                      <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                        <TrendingUp className="w-4 h-4" /> Lucro Líquido Real
                      </span>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        Faturamento Bruto Total <b>menos</b> Custo de Energia/Combustível <b>menos</b> Despesas Fixas Rateadas <b>menos</b> Despesas do Carro (lavagem/pedágio) <b>menos</b> Refeições.
                      </p>
                    </div>

                    <div className="p-3.5 bg-blue-950/20 border border-blue-500/30 rounded-xl space-y-1.5">
                      <span className="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                        <Clock className="w-4 h-4" /> Lucro por Hora & KM
                      </span>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        Mede quanto dinheiro limpo sobra por cada hora no trânsito (R$/h) e por cada quilômetro rodado no hodômetro (R$/KM).
                      </p>
                    </div>
                  </div>

                  <div className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-2">
                    <h3 className="text-sm font-extrabold text-amber-300 flex items-center gap-2">
                      <Target className="w-4 h-4 text-amber-400" />
                      Metas Diárias e Mensais
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      Acompanhe o termômetro de faturamento na tela principal. O app calcula quanto falta para atingir a meta do dia e a projeção para bater a meta do mês com base na média diária atual.
                    </p>
                  </div>
                </div>
              )}

              {/* TAB 7: ASSISTENTE IA */}
              {helpActiveTab === 'ia' && (
                <div className="space-y-4">
                  <div className="bg-gradient-to-r from-indigo-950/50 via-purple-950/30 to-indigo-950/50 border border-indigo-500/30 p-4 rounded-xl space-y-3">
                    <h3 className="text-sm font-black text-indigo-300 flex items-center gap-2">
                      <Bot className="w-4 h-4 text-indigo-400" />
                      Exemplos de Perguntas para Fazer ao Assistente IA
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      O assistente possui acesso completo ao seu histórico de corridas, KM e gastos. Você pode perguntar por voz ou digitar:
                    </p>
                    <div className="space-y-2 pt-1">
                      {[
                        "Quanto lucrei na semana passada?",
                        "Qual foi meu dia de maior faturamento neste ano?",
                        "Quanto gastei de combustível/recarga neste mês?",
                        "Qual aplicativo me deu mais lucro: Uber ou 99?",
                        "Qual minha média de KM rodado por dia?",
                        "Quanto gastei com alimentação e almoço até agora?",
                        "Qual foi o lucro líquido do dia 15 deste mês?"
                      ].map((ex, idx) => (
                        <div key={idx} className="bg-zinc-950/80 border border-zinc-800 p-2.5 rounded-lg flex items-center justify-between text-xs text-zinc-300">
                          <span className="italic text-indigo-200 font-medium">"{ex}"</span>
                          <span className="text-[10px] text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded">Comando Rápido</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 8: FAQ DÚVIDAS */}
              {helpActiveTab === 'faq' && (
                <div className="space-y-3">
                  {[
                    {
                      q: "Como exportar meus dados ou fazer backup?",
                      a: "No menu de configurações (engrenagem), seus dados ficam salvos automaticamente no armazenamento seguro local do navegador. Você pode usar a opção de Varredura Profunda e Consolidar Dados para sincronização."
                    },
                    {
                      q: "O aplicativo funciona sem internet (offline)?",
                      a: "Sim! Todos os cálculos, calendário, histórico e relatórios funcionam 100% offline. A conexão só é necessária quando você usa a IA para leitura de imagens ou perguntas ao assistente."
                    },
                    {
                      q: "O que acontece se eu rodar mais KM em viagens particulares?",
                      a: "Você pode lançar os ganhos e viagens no campo 'Particular'. O app calcula a média de R$/KM separadamente para que você compare a rentabilidade com as plataformas."
                    },
                    {
                      q: "Como corrigir um valor digitado errado em um dia anterior?",
                      a: "Basta clicar diretamente sobre o dia no calendário. O formulário abrirá com todos os valores anteriores carregados para edição imediata."
                    }
                  ].map((faqItem, fIdx) => (
                    <div key={fIdx} className="bg-zinc-900/60 border border-zinc-800 p-4 rounded-xl space-y-1.5">
                      <h4 className="text-xs font-bold text-emerald-300 flex items-center gap-2">
                        <HelpCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                        {faqItem.q}
                      </h4>
                      <p className="text-xs text-zinc-300 leading-relaxed pl-6">
                        {faqItem.a}
                      </p>
                    </div>
                  ))}
                </div>
              )}

            </div>

            {/* Modal Footer */}
            <div className="border-t border-zinc-800 px-6 py-4 bg-zinc-950 flex justify-between items-center">
              <span className="text-[11px] text-zinc-400">
                GKD Controle Diário • Suporte e Engenharia GKD_CD_V.2.0.0
              </span>
              <button
                type="button"
                onClick={() => setIsHelpModalOpen(false)}
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold rounded-xl text-xs transition-all cursor-pointer shadow-md shadow-emerald-500/20"
              >
                Entendi, Fechar
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Alerta de Manutenção & Correções Preventivas */}
      {maintenanceAlert && maintenanceAlert.show && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#18181b] border-2 border-yellow-500/30 rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl flex flex-col relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-yellow-500 to-orange-500"></div>
            <div className="p-6 text-center space-y-4">
              <div className="mx-auto w-16 h-16 bg-yellow-500/10 rounded-full flex items-center justify-center border border-yellow-500/20 mb-2 shadow-inner">
                <AlertTriangle className="w-8 h-8 text-yellow-500 drop-shadow-md" />
              </div>
              <h2 className="text-lg font-black text-zinc-100 uppercase tracking-wide">
                {maintenanceAlert.remaining <= 0 ? 'Revisão & Preventivas Atrasadas!' : 'Atenção: Manutenção & Preventivas!'}
              </h2>
              <p className="text-sm text-zinc-300 font-medium leading-relaxed">
                {maintenanceAlert.remaining <= 0 ? (
                  <>Seu veículo já passou <strong className="text-red-400 font-black">{Math.abs(maintenanceAlert.remaining).toLocaleString('pt-BR')} km</strong> da revisão e correções preventivas programadas.</>
                ) : (
                  <>Faltam apenas <strong className="text-yellow-400 font-black">{maintenanceAlert.remaining.toLocaleString('pt-BR')} km</strong> para a revisão e correções preventivas do seu veículo.</>
                )}
              </p>
              
              <div className="bg-zinc-900/80 rounded-xl p-3 border border-zinc-800 flex justify-between items-center text-xs">
                <div className="text-left">
                  <span className="text-zinc-500 block uppercase font-bold text-[9px] tracking-wider mb-0.5">Km Atual (Odômetro)</span>
                  <span className="text-zinc-200 font-bold">{maintenanceAlert.currentKm.toLocaleString('pt-BR')} km</span>
                </div>
                <div className="text-right">
                  <span className="text-zinc-500 block uppercase font-bold text-[9px] tracking-wider mb-0.5">Alvo Revisão</span>
                  <span className="text-zinc-200 font-bold">{maintenanceAlert.targetKm.toLocaleString('pt-BR')} km</span>
                </div>
              </div>

              <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-2.5 text-left text-[11px] text-amber-200/90 leading-snug">
                <span className="font-bold text-amber-400 block mb-0.5">Checklist Preventivo:</span>
                Verificar freios, pneus, suspensão, fluidos/arrefecimento, filtros e alinhamento.
              </div>
            </div>
            
            <div className="p-4 border-t border-zinc-800/80 bg-zinc-950 flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const interval = carProfile.maintenanceIntervalKm && carProfile.maintenanceIntervalKm > 0 ? carProfile.maintenanceIntervalKm : 10000;
                  const nextTarget = Math.max(maintenanceAlert.currentKm, maintenanceAlert.targetKm) + interval;
                  setCarProfile(prev => ({
                    ...prev,
                    nextMaintenanceKm: `${nextTarget.toLocaleString('pt-BR')} KM`
                  }));
                  localStorage.removeItem('gkd_maintenance_push_key');
                  localStorage.removeItem('gkd_maintenance_alert_date');
                  setMaintenanceAlert(null);
                  setSweepNotification(`Revisão registrada! Próxima manutenção programada para ${nextTarget.toLocaleString('pt-BR')} km.`);
                  setTimeout(() => setSweepNotification(null), 5000);
                }}
                className="flex-1 px-3 py-3 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold rounded-xl text-xs transition-all cursor-pointer"
                title="Avançar próxima revisão pelo intervalo configurado"
              >
                Já Fiz (+{(carProfile.maintenanceIntervalKm || 10000).toLocaleString('pt-BR')} km)
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                  const levelKey = maintenanceAlert.remaining <= 0 ? 'overdue' : maintenanceAlert.type;
                  localStorage.setItem('gkd_maintenance_alert_date', `${todayStr}_${maintenanceAlert.targetKm}_${levelKey}`);
                  setMaintenanceAlert(null);
                }}
                className="flex-1 px-4 py-3 bg-yellow-500 hover:bg-yellow-400 text-zinc-950 font-black rounded-xl text-sm transition-all shadow-md shadow-yellow-500/20 cursor-pointer"
              >
                Ciente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Alerta de Pneus: Troca & Rodízio */}
      {!maintenanceAlert?.show && tireAlert && tireAlert.show && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#18181b] border-2 border-cyan-500/35 rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl flex flex-col relative">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-cyan-400 to-emerald-400"></div>
            <div className="p-6 text-center space-y-4">
              <div className="mx-auto w-16 h-16 bg-cyan-500/10 rounded-full flex items-center justify-center border border-cyan-500/25 mb-2 text-3xl">
                {tireAlert.kind === 'rotation' ? '🔄' : '🛞'}
              </div>
              <h2 className="text-lg font-black text-zinc-100 uppercase tracking-wide">
                {tireAlert.kind === 'rotation'
                  ? (tireAlert.remaining <= 0 ? 'Rodízio de Pneus Atrasado!' : 'Hora do Rodízio de Pneus!')
                  : (tireAlert.remaining <= 0 ? 'Troca de Pneus Vencida!' : 'Lembrete: Troca de Pneus!')}
              </h2>
              <p className="text-sm text-zinc-300 font-medium leading-relaxed">
                {tireAlert.remaining <= 0 ? (
                  <>Seu veículo já rodou <strong className="text-rose-400 font-black">{Math.abs(tireAlert.remaining).toLocaleString('pt-BR')} km</strong> além do alvo de {tireAlert.kind === 'rotation' ? 'rodízio' : 'troca dos pneus'}.</>
                ) : (
                  <>Faltam <strong className="text-cyan-300 font-black">{tireAlert.remaining.toLocaleString('pt-BR')} km</strong> para {tireAlert.kind === 'rotation' ? 'realizar o rodízio dos pneus' : 'a troca prevista dos pneus'}.</>
                )}
              </p>

              <div className="bg-zinc-900/80 rounded-xl p-3 border border-zinc-800 space-y-2 text-xs">
                {tireAlert.affectedLabel && (
                  <div className="flex justify-between items-center pb-1 border-b border-zinc-800/80">
                    <span className="text-zinc-500 uppercase font-bold text-[9px] tracking-wider">Posição</span>
                    <span className="text-orange-300 font-bold">{tireAlert.affectedLabel}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-zinc-500 uppercase font-bold text-[9px] tracking-wider">Classe</span>
                  <span className="text-cyan-300 font-bold">{tireAlert.tireClassLabel}</span>
                </div>
                <div className="flex justify-between items-center pt-1 border-t border-zinc-800/80">
                  <div className="text-left">
                    <span className="text-zinc-500 block uppercase font-bold text-[9px] tracking-wider mb-0.5">Km Atual</span>
                    <span className="text-zinc-200 font-bold">{tireAlert.currentKm.toLocaleString('pt-BR')} km</span>
                  </div>
                  <div className="text-right">
                    <span className="text-zinc-500 block uppercase font-bold text-[9px] tracking-wider mb-0.5">Alvo</span>
                    <span className="text-zinc-200 font-bold">{tireAlert.targetKm.toLocaleString('pt-BR')} km</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-zinc-800/80 bg-zinc-950 flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const curKm = tireAlert.currentKm;
                  const nowIso = new Date().toISOString().split('T')[0];
                  if (tireAlert.kind === 'rotation') {
                    setCarProfile(prev => ({
                      ...prev,
                      tireLastRotationKm: curKm,
                      tireRotationHistory: [
                        { date: nowIso, km: curKm, pattern: 'Rodízio confirmado' },
                        ...(prev.tireRotationHistory || [])
                      ].slice(0, 12)
                    }));
                    localStorage.removeItem('gkd_tire_rotation_push_key');
                    localStorage.removeItem('gkd_tire_rotation_alert_date');
                    setSweepNotification(`🔄 Rodízio registrado em ${curKm.toLocaleString('pt-BR')} km!`);
                  } else {
                    const targets: TirePositionKey[] =
                      tireAlert.affectedSlots && tireAlert.affectedSlots.length > 0
                        ? tireAlert.affectedSlots
                        : ['fl', 'fr', 'rl', 'rr'];
                    setCarProfile(prev => {
                      const nextSlots = resolveTireSlots(prev);
                      targets.forEach(pos => {
                        if (pos !== 'spare') {
                          nextSlots[pos] = {
                            ...nextSlots[pos],
                            installKm: curKm > 0 ? curKm : 1,
                            extraUsedKm: 0
                          };
                        }
                      });
                      const allFour = targets.length >= 4;
                      return {
                        ...prev,
                        tireInstallKm: allFour ? curKm : prev.tireInstallKm,
                        tireLastRotationKm: allFour ? curKm : prev.tireLastRotationKm,
                        tires: nextSlots
                      };
                    });
                    localStorage.removeItem('gkd_tire_change_push_key');
                    localStorage.removeItem('gkd_tire_change_alert_date');
                    if (targets.length >= 4) {
                      localStorage.removeItem('gkd_tire_rotation_push_key');
                      localStorage.removeItem('gkd_tire_rotation_alert_date');
                    }
                    setSweepNotification(`🛞 Troca de pneus registrada em ${curKm.toLocaleString('pt-BR')} km!`);
                  }
                  setTireAlert(null);
                  setTimeout(() => setSweepNotification(null), 5000);
                }}
                className="flex-1 px-3 py-3 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold rounded-xl text-xs transition-all cursor-pointer"
              >
                {tireAlert.kind === 'rotation' ? 'Realizei Rodízio' : 'Troquei Pneus'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                  if (tireAlert.kind === 'rotation') {
                    const level = tireAlert.remaining <= 0 ? 'overdue' : 'warn';
                    localStorage.setItem('gkd_tire_rotation_alert_date', `${todayStr}_${tireAlert.targetKm}_${level}`);
                  } else {
                    const changeAlertKm = (carProfile.tireChangeAlertKm && carProfile.tireChangeAlertKm > 0) ? carProfile.tireChangeAlertKm : 3000;
                    const level = tireAlert.remaining <= 0 ? 'overdue' : tireAlert.remaining <= Math.round(changeAlertKm * 0.5) ? 'urgent' : 'warn';
                    const slotKey = tireAlert.affectedSlots && tireAlert.affectedSlots.length > 0 ? `_${tireAlert.affectedSlots.join('-')}` : '';
                    localStorage.setItem('gkd_tire_change_alert_date', `${todayStr}_${tireAlert.targetKm}${slotKey}_${level}`);
                  }
                  setTireAlert(null);
                }}
                className="flex-1 px-4 py-3 bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-black rounded-xl text-sm transition-all shadow-md shadow-cyan-500/20 cursor-pointer"
              >
                Ciente
              </button>
            </div>
          </div>
        </div>
      )}

      {isCarModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="bg-[#101116] border-2 border-zinc-700/80 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">
            
            {/* Modal Header */}
            <div className="p-6 border-b border-zinc-800 bg-zinc-950 flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="shrink-0">
                  <GkdMobilityLogo size="sm" />
                </div>                <div>
                  <h2 className="text-lg sm:text-xl font-black text-zinc-100 flex items-center gap-2">
                    Dados do Veículo & Rateio
                    <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 rounded-full font-bold">
                      {carProfile.vehicleType === 'eletrico' ? '⚡ Elétrico' : '⛽ Combustão'}
                    </span>
                  </h2>
                  <p className="text-xs sm:text-sm text-zinc-400">
                    Cadastre os dados completos do seu veículo. A quilometragem é atualizada automaticamente a cada dia lançado.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCarModalOpen(false)}
                className="p-2 hover:bg-zinc-800 rounded-xl text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Form Content */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                // Explicitly save on submit to ensure persistence
                localStorage.setItem('driver_car_profile_v2', JSON.stringify(carProfile));
                // Auto-sync rates via automatic recalculation
                setLogs(prev => recalculateAllMonthsRates(prev, fixedExpensesByMonth, carProfile));
                setIsCarModalOpen(false);
                setSweepNotification(`Dados do veículo ${carProfile.modelName || 'cadastrado'} salvos com sucesso!`);
                setTimeout(() => setSweepNotification(null), 4000);
              }}
              className="p-6 space-y-6 overflow-y-auto max-h-[calc(90vh-130px)] scrollbar-thin scrollbar-thumb-zinc-800"
            >
              {/* Section 1: Informações Gerais do Veículo */}
              <div className="space-y-4">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                  <Car className="w-5 h-5" />
                  Informações Gerais do Veículo
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Tipo de Veículo */}
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-zinc-200 mb-2 uppercase tracking-wide">
                      Tipo de Veículo
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setCarProfile(prev => ({ ...prev, vehicleType: 'eletrico' }))}
                        className={`flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl border-2 transition-all cursor-pointer ${
                          carProfile.vehicleType === 'eletrico'
                            ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-md shadow-emerald-950/50'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-850 hover:text-zinc-200'
                        }`}
                      >
                        <Zap className="w-5 h-5 text-emerald-400" />
                        <span className="text-sm font-extrabold">Elétrico (EV)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCarProfile(prev => ({ ...prev, vehicleType: 'combustao' }))}
                        className={`flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl border-2 transition-all cursor-pointer ${
                          carProfile.vehicleType === 'combustao'
                            ? 'bg-amber-500/20 border-amber-500 text-amber-300 shadow-md shadow-amber-950/50'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-850 hover:text-zinc-200'
                        }`}
                      >
                        <Coffee className="w-5 h-5 text-amber-400" />
                        <span className="text-sm font-extrabold">Combustão (Gasolina/Etanol)</span>
                      </button>
                    </div>
                  </div>

                  {/* Model Name */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                      Marca / Modelo do Carro
                    </label>
                    <input
                      type="text"
                      value={carProfile.modelName}
                      onChange={(e) => setCarProfile(prev => ({ ...prev, modelName: e.target.value }))}
                      onBlur={() => {
                        if (carProfile.modelName && carProfile.modelName.trim().length >= 2) {
                          handleAutoFetchFipe(carProfile.modelName, carProfile.manufactureYear);
                        }
                      }}
                      placeholder={carProfile.vehicleType === 'eletrico' ? "Ex: BYD Dolphin EV, GWM Ora 03" : "Ex: Chevrolet Onix, Hyundai HB20"}
                      className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-400 rounded-xl px-4 py-3 text-sm font-semibold text-zinc-100 outline-none transition-colors"
                    />
                  </div>

                  {/* License Plate */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                      Placa do Veículo
                    </label>
                    <input
                      type="text"
                      value={carProfile.licensePlate}
                      onChange={(e) => setCarProfile(prev => ({ ...prev, licensePlate: e.target.value.toUpperCase() }))}
                      placeholder="Ex: ABC-1D23"
                      className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-400 rounded-xl px-4 py-3 text-sm font-bold uppercase font-mono text-zinc-100 outline-none transition-colors tracking-wider"
                    />
                  </div>

                  {/* Current KM (Odômetro) */}
                  <div>
                    <label className="block text-xs font-bold text-emerald-400 flex items-center gap-1 mb-1.5">
                      <Gauge className="w-4 h-4 text-emerald-400" />
                      <span>KM Atual (Odômetro Total)</span>
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={carProfile.currentKm !== undefined ? Math.round(carProfile.currentKm) : ''}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, '');
                          setCarProfile(prev => ({ ...prev, currentKm: parseInt(val, 10) || 0 }));
                        }}
                        placeholder="Ex: 15200 (atualizado auto nos lançamentos)"
                        className="w-full bg-zinc-900 border-2 border-emerald-500/50 focus:border-emerald-400 rounded-xl px-4 py-3 text-sm font-mono font-bold text-emerald-300 outline-none transition-colors pr-12"
                      />
                      <span className="absolute right-3.5 top-3.5 text-xs text-emerald-400 font-mono font-black">KM</span>
                    </div>
                    <span className="text-[11px] text-zinc-400 block mt-1">
                      Atualizado automaticamente ao registrar KM rodado no dia.
                    </span>
                  </div>

                  {/* Manufacture Year */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                      Ano / Modelo
                    </label>
                    <input
                      type="text"
                      value={carProfile.manufactureYear}
                      onChange={(e) => setCarProfile(prev => ({ ...prev, manufactureYear: e.target.value }))}
                      onBlur={() => {
                        if (carProfile.modelName && carProfile.modelName.trim().length >= 2) {
                          handleAutoFetchFipe(carProfile.modelName, carProfile.manufactureYear);
                        }
                      }}
                      placeholder="Ex: 2024 ou 2024/2025"
                      className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-400 rounded-xl px-4 py-3 text-sm font-semibold text-zinc-100 outline-none transition-colors"
                    />
                  </div>

                  {/* Color */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                      Cor do Veículo
                    </label>
                    <input
                      type="text"
                      value={carProfile.color}
                      onChange={(e) => setCarProfile(prev => ({ ...prev, color: e.target.value }))}
                      placeholder="Ex: Preto, Branco, Cinza"
                      className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-400 rounded-xl px-4 py-3 text-sm font-semibold text-zinc-100 outline-none transition-colors"
                    />
                  </div>

                  {/* Card Tabela FIPE & Saldo Devedor do Financiamento */}
                  <div className="sm:col-span-2 bg-[#0e1117] border border-emerald-500/30 rounded-2xl p-3.5 space-y-3 shadow-lg shadow-emerald-950/20">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 bg-emerald-500/10 text-emerald-400 rounded-lg border border-emerald-500/20">
                          <DollarSign className="w-4 h-4 stroke-[2.5]" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-black text-zinc-100">Tabela FIPE & Financiamento</span>
                            <span className="text-[9px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.5 rounded-full font-bold">
                              Automático
                            </span>
                          </div>
                          <p className="text-[10px] text-zinc-400">
                            Valor de mercado FIPE e saldo devedor restante do carro
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAutoFetchFipe()}
                        disabled={isFetchingFipe}
                        className="text-xs bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-black px-3 py-1.5 rounded-xl transition-all shadow-md shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer shrink-0"
                        title="Buscar cotação oficial FIPE"
                      >
                        <Search className={`w-3.5 h-3.5 ${isFetchingFipe ? 'animate-spin' : ''}`} />
                        <span>{isFetchingFipe ? 'Buscando...' : 'Buscar FIPE'}</span>
                      </button>
                    </div>

                    {/* Seletor de Mês/Ano Retroativo FIPE */}
                    <div className="flex items-center gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5 bg-[#141822] border border-zinc-750 rounded-xl px-2.5 py-1.5 flex-1">
                        <CalendarIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <select
                          value={selectedFipeRefId}
                          onChange={(e) => handleHistoricalFipeFetch(e.target.value)}
                          disabled={isFetchingFipe}
                          className="bg-transparent text-xs text-zinc-200 outline-none w-full cursor-pointer font-medium"
                        >
                          {fipeReferences.map((ref) => (
                            <option key={ref.id} value={ref.id} className="bg-[#141822] text-zinc-200">
                              Mês Referência: {ref.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Inputs lado a lado: Valor FIPE & Saldo Devedor do Financiamento */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Valor Tabela FIPE */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block px-0.5">
                          Valor Tabela FIPE (Mercado)
                        </label>
                        <div className="relative flex items-center gap-1.5">
                          <div className="relative flex-1">
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="0,00"
                              value={fipeInputStr}
                              onChange={(e) => handleCurrencyChange(e.target.value, (val) => {
                                setFipeInputStr(val);
                                setCarProfile(prev => ({ ...prev, fipeValue: parseNum(val) }));
                              })}
                              className="w-full bg-[#141822] border border-zinc-750 focus:border-emerald-400 rounded-xl px-3 py-2 text-base font-mono font-bold text-emerald-300 outline-none transition-colors pr-10"
                            />
                            <span className="absolute right-3 top-2.5 text-xs text-zinc-500 font-mono font-bold">R$</span>
                          </div>

                          {(carProfile.fipeValue || fipeInputStr) ? (
                            <button
                              type="button"
                              onClick={() => {
                                setFipeInputStr('');
                                setCarProfile(prev => ({ ...prev, fipeValue: 0 }));
                                setFipeStatusMessage(null);
                                setFipeAlternatives([]);
                                setFipeDetails(null);
                              }}
                              className="p-2 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors cursor-pointer border border-transparent hover:border-rose-500/20"
                              title="Limpar valor FIPE"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {/* Quanto ainda devo do financiamento */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block px-0.5">
                          Financiamento
                        </label>
                        <div className="relative flex items-center gap-1.5">
                          <div className="relative flex-1">
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="0,00"
                              value={financingInputStr}
                              onChange={(e) => handleCurrencyChange(e.target.value, (val) => {
                                setFinancingInputStr(val);
                                setCarProfile(prev => ({ ...prev, financingBalance: parseNum(val) }));
                              })}
                              className="w-full bg-[#141822] border border-zinc-750 focus:border-amber-400 rounded-xl px-3 py-2 text-base font-mono font-bold text-amber-300 outline-none transition-colors pr-10"
                            />
                            <span className="absolute right-3 top-2.5 text-xs text-zinc-500 font-mono font-bold">R$</span>
                          </div>

                          {(carProfile.financingBalance || financingInputStr) ? (
                            <button
                              type="button"
                              onClick={() => {
                                setFinancingInputStr('');
                                setCarProfile(prev => ({ ...prev, financingBalance: 0 }));
                              }}
                              className="p-2 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition-colors cursor-pointer border border-transparent hover:border-rose-500/20"
                              title="Limpar saldo devedor"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {/* Resumo Comparativo FIPE x Financiamento */}
                    {((carProfile.fipeValue || 0) > 0 && (carProfile.financingBalance || 0) > 0) && (() => {
                      const fipeVal = carProfile.fipeValue || 0;
                      const debtVal = carProfile.financingBalance || 0;
                      const netEquity = fipeVal - debtVal;
                      const paidPct = Math.max(0, Math.min(100, ((fipeVal - debtVal) / fipeVal) * 100));
                      const isPositive = netEquity >= 0;
                      return (
                        <div className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[11px] font-mono ${
                          isPositive
                            ? 'bg-emerald-950/30 border-emerald-500/25 text-emerald-300'
                            : 'bg-rose-950/30 border-rose-500/25 text-rose-300'
                        }`}>
                          <div className="flex items-center gap-1.5">
                            <span className="text-zinc-400 font-sans font-semibold">Saldo Líquido (FIPE − Dívida):</span>
                            <span className="font-black">
                              {isPositive ? '+' : ''}{formatBRL(netEquity)}
                            </span>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isPositive
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}>
                            {isPositive ? `${paidPct.toFixed(1)}% livre da dívida` : 'Dívida acima da FIPE'}
                          </span>
                        </div>
                      );
                    })()}

                    {/* Campo Sazonal de IPVA (Visível apenas em Dezembro e Janeiro) */}
                    {ipvaSeason.visible && (() => {
                      const ipvaNum = ipvaInputStr ? parseNum(ipvaInputStr) : (carProfile.ipvaYear === ipvaSeason.targetYear ? (carProfile.ipvaValue || 0) : 0);
                      const cashDiscountPct = activeIpvaRule.cashDiscountPct || 0;
                      const maxInstallments = Math.max(1, activeIpvaRule.maxInstallmentsNoInterest || 1);
                      const cashValue = ipvaNum > 0
                        ? Math.round(ipvaNum * (1 - cashDiscountPct / 100) * 100) / 100
                        : 0;
                      const installmentValue = ipvaNum > 0
                        ? Math.round((ipvaNum / maxInstallments) * 100) / 100
                        : 0;

                      return (
                        <div className="pt-3 border-t border-zinc-800/80 space-y-3">
                          {/* Valor do IPVA do ano seguinte */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 px-0.5">
                              <label className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                                VALOR DO IPVA {ipvaSeason.targetYear} (R$)
                              </label>
                              {ipvaManualEdited && (carProfile.fipeValue || 0) > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const recalc = calculateIpvaFromFipe(carProfile.fipeValue || 0, activeIpvaRule.aliquotaPct);
                                    setIpvaManualEdited(false);
                                    setIpvaInputStr(formatMoneyValue(recalc));
                                    setCarProfile(prev => ({ ...prev, ipvaValue: recalc, ipvaYear: ipvaSeason.targetYear }));
                                  }}
                                  className="text-[10px] text-sky-400 hover:text-sky-300 font-bold cursor-pointer"
                                >
                                  ↺ Recalcular pela FIPE ({String(activeIpvaRule.aliquotaPct).replace('.', ',')}%)
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              inputMode="numeric"
                              placeholder="0,00"
                              value={ipvaInputStr}
                              onChange={(e) => {
                                setIpvaManualEdited(true);
                                handleCurrencyChange(e.target.value, (val) => {
                                  setIpvaInputStr(val);
                                  setCarProfile(prev => ({
                                    ...prev,
                                    ipvaValue: parseNum(val),
                                    ipvaYear: ipvaSeason.targetYear
                                  }));
                                });
                              }}
                              className="w-full bg-[#0b101b] border border-sky-500/25 focus:border-sky-400 rounded-xl px-3.5 py-2.5 text-base font-mono font-bold text-sky-300 outline-none transition-colors"
                            />
                          </div>

                          {/* Estado (UF) + Botão Buscar Formas */}
                          <div className="space-y-1.5">
                            <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block px-0.5">
                              ESTADO (UF) P/ PAGAMENTO IPVA
                            </label>
                            <div className="flex items-center gap-2">
                              <select
                                value={activeIpvaUf}
                                onChange={(e) => handleChangeIpvaUf(e.target.value)}
                                className="flex-1 bg-[#141822] border border-zinc-750 focus:border-sky-400 rounded-xl px-3.5 py-2.5 text-sm font-bold text-zinc-100 outline-none cursor-pointer"
                              >
                                {BRAZILIAN_STATES_IPVA.map((st) => (
                                  <option key={st.uf} value={st.uf} className="bg-[#141822] text-zinc-100">
                                    {st.uf} - {st.name}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={handleSearchIpvaPaymentForms}
                                disabled={isFetchingIpva}
                                className="px-3.5 py-2.5 rounded-xl bg-[#133b5c] hover:bg-[#194c75] disabled:opacity-60 border border-sky-500/40 text-sky-200 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shrink-0 shadow-md shadow-sky-950/30"
                                title="Buscar condições oficiais da SEFAZ para pagamento à vista e parcelado sem juros"
                              >
                                {isFetchingIpva ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Search className="w-3.5 h-3.5" />
                                )}
                                <span>{isFetchingIpva ? 'Buscando...' : 'Buscar Formas'}</span>
                              </button>
                            </div>
                          </div>

                          {ipvaErrorMsg && (
                            <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-[11px] font-semibold flex items-center justify-between gap-2">
                              <span>{ipvaErrorMsg}</span>
                              <button
                                type="button"
                                onClick={() => setIpvaErrorMsg(null)}
                                className="text-zinc-400 hover:text-zinc-200 px-1 cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          )}

                          {/* Quadro de Formas de Pagamento do IPVA */}
                          <div className="bg-[#10141f] border border-zinc-800/90 rounded-xl p-3.5 space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-zinc-400 font-medium">IPVA {ipvaSeason.targetYear}:</span>
                              <span className="text-sm font-mono font-black text-zinc-100">
                                {formatBRL(ipvaNum)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-emerald-400 font-bold">
                                {cashDiscountPct > 0
                                  ? `À vista (${cashDiscountPct}% desc. ${activeIpvaUf}):`
                                  : `À vista (sem desc. ${activeIpvaUf}):`}
                              </span>
                              <span className="text-sm font-mono font-black text-emerald-400">
                                {formatBRL(cashValue)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-sky-400 font-bold">
                                {maxInstallments > 1
                                  ? `Parcelado sem juros (até ${maxInstallments}x):`
                                  : 'Parcelamento:'}
                              </span>
                              <span className="text-sm font-mono font-black text-zinc-100">
                                {maxInstallments > 1
                                  ? `${maxInstallments}x de ${formatBRL(installmentValue)}`
                                  : `1x de ${formatBRL(ipvaNum)}`}
                              </span>
                            </div>

                            <div className="pt-2 border-t border-zinc-800/80 space-y-1.5">
                              <p className="text-[11px] text-zinc-400 leading-relaxed">
                                {activeIpvaRule.summaryNote}
                              </p>

                              {activeIpvaRule.sources && activeIpvaRule.sources.length > 0 && (
                                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                  {activeIpvaRule.sources.map((src, idx) => (
                                    <a
                                      key={idx}
                                      href={src.uri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[10px] text-sky-400 hover:text-sky-300 underline"
                                    >
                                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                      <span className="truncate max-w-[180px]">{src.title}</span>
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Status / Mensagem da FIPE */}
                    {fipeStatusMessage && (
                      <div className={`p-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-all ${
                        fipeStatusMessage.type === 'error'
                          ? 'bg-rose-950/60 border border-rose-500/40 text-rose-300'
                          : fipeStatusMessage.type === 'success'
                          ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-300'
                          : 'bg-sky-950/60 border border-sky-500/40 text-sky-300 animate-pulse'
                      }`}>
                        <span className="text-[11px] leading-tight">{fipeStatusMessage.text}</span>
                        <button 
                          type="button" 
                          onClick={() => setFipeStatusMessage(null)}
                          className="text-zinc-400 hover:text-zinc-200 text-xs px-1.5 py-0.5 rounded cursor-pointer shrink-0"
                        >
                          ✕
                        </button>
                      </div>
                    )}

                    {/* Sugestões de Modelos caso haja versões adicionais (ex: Dolphin GS, Mini, Plus) */}
                    {fipeAlternatives.length > 1 && fipeDetails && (
                      <div className="space-y-1.5 pt-1.5 border-t border-zinc-800/60">
                        <span className="text-[10px] text-zinc-400 font-medium block">
                          Ou selecione sua versão exata na base FIPE:
                        </span>
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                          {fipeAlternatives.map((alt) => (
                            <button
                              key={alt.code}
                              type="button"
                              onClick={() => handleSelectAlternativeModel(fipeDetails.brandCode, alt.code)}
                              className="text-[10px] px-2 py-1 bg-zinc-850 hover:bg-emerald-950/80 hover:text-emerald-300 hover:border-emerald-500/50 text-zinc-300 rounded-lg border border-zinc-750 font-medium transition-all text-left cursor-pointer"
                            >
                              {alt.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Rodapé Mês de Referência */}
                    {(() => {
                      const activeRef = fipeReferences.find(r => r.id === selectedFipeRefId) || fipeReferences[0];
                      const refLabel = fipeDetails?.refMonth
                        ? fipeDetails.refMonth
                        : activeRef
                        ? activeRef.label.replace(' (Atual)', '').replace('/', ' de ').toLowerCase()
                        : '';
                      if (!refLabel) return null;
                      return (
                        <div className="flex items-center gap-2 pt-1 text-xs font-mono text-sky-400/90">
                          <CalendarIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span>Mês de Referência: {refLabel}</span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* Section: Cálculo & Rateio das Despesas com o Carro */}
              <div className="space-y-4 pt-4 border-t border-zinc-850">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-purple-400 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-purple-400" />
                    Dias que irei trabalhar ({MONTH_NAMES[selectedMonth - 1]}/{selectedYear})
                  </h3>
                  <span className="text-[10px] bg-purple-500/10 text-purple-300 border border-purple-500/30 px-2 py-0.5 rounded-full font-bold">
                    Cálculo por Calendário
                  </span>
                </div>

                <div className="bg-[#12141c] border border-purple-900/40 rounded-2xl p-4 space-y-6">
                  {(() => {
                    const monthKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
                    const monthFixedList = (fixedExpensesByMonth[monthKey] || fixedExpensesByMonth[`${selectedYear}-${selectedMonth}`] || []).filter(exp => {
                      const norm = normalizeExpenseName(exp.name);
                      if (norm.includes('financiamento')) {
                        if (selectedYear < 2024 || (selectedYear === 2024 && selectedMonth < 10)) return false;
                      }
                      return true;
                    });
                    const monthFixedSum = Math.round(monthFixedList.reduce((acc, item) => acc + (item.value || 0), 0) * 100) / 100;
                    const currentCost = monthFixedSum > 0 ? monthFixedSum : (carProfile.monthlyCarExpense ?? 0);

                    let selectedDays = carProfile.customWorkDays?.[monthKey];
                    // If no days are explicitly saved yet for this month, default to Mon-Sat visually
                    if (!selectedDays || selectedDays.length === 0) {
                      selectedDays = [];
                      const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
                      for (let d = 1; d <= daysInMonth; d++) {
                        if (new Date(selectedYear, selectedMonth - 1, d).getDay() !== 0) {
                          selectedDays.push(d);
                        }
                      }
                    }
                    
                    const info = getMonthWorkDaysAndRate(selectedYear, selectedMonth, currentCost, selectedDays);

                    // Calendar Helper
                    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
                    const firstDayOfMonth = new Date(selectedYear, selectedMonth - 1, 1).getDay();
                    const calendarDays = [];
                    for (let i = 0; i < firstDayOfMonth; i++) calendarDays.push(null);
                    for (let i = 1; i <= daysInMonth; i++) calendarDays.push(i);

                    const syncMonthLogsWithDays = (workDaysList: number[]) => {
                      setLogs(prevLogs => prevLogs.map(log => {
                        const [ly, lm, ld] = log.date.split('-').map(Number);
                        if (ly === selectedYear && lm === selectedMonth) {
                          const isOff = !workDaysList.includes(ld);
                          return {
                            ...log,
                            isDayOff: isOff,
                            diariaCarro: isOff ? 0 : getMonthWorkDaysAndRate(selectedYear, selectedMonth, currentCost, workDaysList).dailyRate
                          };
                        }
                        return log;
                      }));
                    };

                    const toggleDay = (day: number) => {
                      const currentDays = selectedDays;
                      let newDays;
                      if (currentDays.includes(day)) {
                        newDays = currentDays.filter(d => d !== day);
                      } else {
                        newDays = [...currentDays, day].sort((a, b) => a - b);
                      }
                      
                      setCarProfile(prev => ({
                        ...prev,
                        customWorkDays: {
                          ...(prev.customWorkDays || {}),
                          [monthKey]: newDays
                        }
                      }));
                      syncMonthLogsWithDays(newDays);
                    };

                    return (
                      <>
                        <div className="space-y-4">
                          <div className="grid grid-cols-7 gap-1 text-center mb-1">
                            {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => (
                              <span key={i} className="text-[10px] font-bold text-zinc-500">{d}</span>
                            ))}
                          </div>
                          <div className="grid grid-cols-7 gap-1">
                            {calendarDays.map((day, idx) => {
                              if (day === null) return <div key={idx} />;
                              const isSelected = selectedDays.includes(day);
                              const isToday = day === new Date().getDate() && selectedMonth === (new Date().getMonth() + 1) && selectedYear === new Date().getFullYear();
                              
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => toggleDay(day)}
                                  className={`aspect-square flex items-center justify-center rounded-lg text-xs font-bold transition-all border ${
                                    isSelected 
                                      ? 'bg-purple-600 border-purple-400 text-white shadow-sm shadow-purple-900/50 scale-105 z-10' 
                                      : 'bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:bg-zinc-800'
                                  } ${isToday ? 'ring-1 ring-emerald-500' : ''}`}
                                >
                                  {day}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-zinc-500 px-1 italic">
                            <span>* Clique nos dias para marcar/desmarcar seu trabalho</span>
                            <button 
                              type="button"
                              onClick={() => {
                                // Default Mon-Sat
                                const monSat = [];
                                for(let d=1; d<=daysInMonth; d++) {
                                  if (new Date(selectedYear, selectedMonth-1, d).getDay() !== 0) monSat.push(d);
                                }
                                setCarProfile(prev => ({
                                  ...prev,
                                  customWorkDays: { ...(prev.customWorkDays || {}), [monthKey]: monSat }
                                }));
                                syncMonthLogsWithDays(monSat);
                              }}
                              className="text-purple-400 hover:underline font-bold not-italic"
                            >
                              Resetar para Seg-Sáb
                            </button>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="text-xs font-semibold text-zinc-200">
                              Despesa Total do Mês ({MONTH_NAMES[selectedMonth - 1]}/{selectedYear})
                            </label>
                            {monthFixedSum > 0 ? (
                              <span className="text-[10px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
                                Contas Fixas
                              </span>
                            ) : currentCost === 0 ? (
                              <button
                                type="button"
                                onClick={() => setCarProfile(prev => ({ ...prev, monthlyCarExpense: 7093.05 }))}
                                className="text-[10px] text-purple-400 hover:text-purple-300 font-bold underline flex items-center gap-1"
                              >
                                <Zap className="w-3 h-3" />
                                <span>Sugerir Padrão: R$ 7.093,05</span>
                              </button>
                            ) : null}
                          </div>

                          <div className="relative">
                            <input
                              type="text"
                              inputMode="numeric"
                              readOnly={monthFixedSum > 0}
                              value={currentCost ? formatMoneyValue(currentCost) : ''}
                              onChange={(e) => {
                                if (monthFixedSum > 0) return;
                                handleCurrencyChange(e.target.value, (val) => setCarProfile(prev => ({ ...prev, monthlyCarExpense: parseNum(val) })));
                              }}
                              placeholder="0,00"
                              className={`w-full bg-zinc-950 border border-purple-900/60 focus:border-purple-400 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-purple-200 outline-none transition-colors ${monthFixedSum > 0 ? 'opacity-85 cursor-not-allowed' : ''}`}
                            />
                            <span className="absolute right-3.5 top-2.5 text-xs text-purple-400 font-mono font-bold">R$ / MÊS</span>
                          </div>
                          {monthFixedSum > 0 && (
                            <p className="text-[10px] text-zinc-500 mt-1">
                              Soma automática das Contas Fixas de {MONTH_NAMES[selectedMonth - 1]}/{selectedYear} (edite na aba Contas).
                            </p>
                          )}
                        </div>

                        {/* Dynamic Month Breakdown Card */}
                        <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-xl p-3.5 space-y-3">
                          <div className="flex items-center justify-between border-b border-zinc-850 pb-2">
                            <span className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider">
                              Demonstrativo: {MONTH_NAMES[selectedMonth - 1]} / {selectedYear}
                            </span>
                            <span className="text-[10px] text-zinc-400 font-mono">
                              {selectedDays.length} dias selecionados
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-center">
                            <div className="bg-purple-950/30 p-2 rounded-lg border border-purple-900/50">
                              <span className="text-[10px] text-purple-300 block font-medium">Rateio Diário</span>
                              <span className="text-xs font-bold text-purple-300 font-mono">{formatBRL(info.dailyRate)} / dia</span>
                            </div>
                            <div className="bg-blue-950/30 p-2 rounded-lg border border-blue-900/50">
                              <span className="text-[10px] text-blue-300 block font-medium">Custo Total em {MONTH_NAMES[selectedMonth - 1]}</span>
                              <span className="text-xs font-bold text-blue-300 font-mono">{formatBRL(info.dailyRate * info.workDaysCount)}</span>
                            </div>
                          </div>


                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Section 2: Especificações de Energia / Combustível */}
              <div className="space-y-4 pt-4 border-t border-zinc-850">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  {carProfile.vehicleType === 'eletrico' ? <Zap className="w-4 h-4" /> : <Coffee className="w-4 h-4" />}
                  {carProfile.vehicleType === 'eletrico' ? 'Especificações de Energia & Bateria' : 'Especificações de Combustível'}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                      {carProfile.vehicleType === 'eletrico' ? 'Capacidade (kWh)' : 'Tanque (Litros)'}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={carProfile.batteryCapacityKwh || ''}
                      onChange={(e) => setCarProfile(prev => ({ ...prev, batteryCapacityKwh: parseFloat(String(e.target.value).replace(',', '.')) || 0 }))}
                      placeholder={carProfile.vehicleType === 'eletrico' ? "Ex: 53.6" : "Ex: 50"}
                      className="w-full bg-zinc-900 border border-zinc-800 focus:border-amber-500 rounded-xl px-3.5 py-2 text-xs font-mono text-zinc-100 outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                      Autonomia Est. (KM)
                    </label>
                    <input
                      type="number"
                      value={carProfile.estimatedAutonomyKm || ''}
                      onChange={(e) => setCarProfile(prev => ({ ...prev, estimatedAutonomyKm: parseInt(e.target.value, 10) || 0 }))}
                      placeholder={carProfile.vehicleType === 'eletrico' ? "Ex: 300" : "Ex: 500"}
                      className="w-full bg-zinc-900 border border-zinc-800 focus:border-amber-500 rounded-xl px-3.5 py-2 text-xs font-mono text-zinc-100 outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1">
                      {carProfile.vehicleType === 'eletrico' ? 'Tarifa R$/kWh' : 'Preço R$/Litro'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={carProfile.kwhCostRate || ''}
                      onChange={(e) => setCarProfile(prev => ({ ...prev, kwhCostRate: parseFloat(String(e.target.value).replace(',', '.')) || 0 }))}
                      placeholder={carProfile.vehicleType === 'eletrico' ? "Ex: 1.05" : "Ex: 5.50"}
                      className="w-full bg-zinc-900 border border-zinc-800 focus:border-amber-500 rounded-xl px-3.5 py-2 text-xs font-mono text-zinc-100 outline-none transition-colors"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Manutenção, Pneu & Seguro do Veículo */}
              <div className="space-y-4 pt-4 border-t border-zinc-850">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-blue-400 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4" />
                    Manutenção & Seguro do Veículo
                  </h3>

                  {/* Abas de Manutenção: Revisão & Seguro | Pneu */}
                  <div className="inline-flex bg-zinc-900 border border-zinc-800 rounded-xl p-1 gap-1 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setMaintenanceTab('revisao')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                        maintenanceTab === 'revisao'
                          ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40 shadow-sm'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span>🛠️ Revisão & Seguro</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaintenanceTab('pneu')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                        maintenanceTab === 'pneu'
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span>🛞 Pneu & Rodízio</span>
                      {(() => {
                        const cKm = Math.round(carProfile.currentKm || 0);
                        const chAlert = carProfile.tireChangeAlertKm || 3000;
                        const slots = resolveTireSlots(carProfile);
                        const warnSwap = cKm > 0 && (['fl', 'fr', 'rl', 'rr'] as const).some(pos => {
                          const st = computeTireStats(slots[pos], pos, cKm, chAlert);
                          return st.isConfigured && (st.isOverdue || st.isWarning);
                        });
                        const rotBase = Math.round(carProfile.tireLastRotationKm || carProfile.tireInstallKm || 0);
                        const rotInt = Math.round(carProfile.tireRotationIntervalKm || 10000);
                        const rotAlert = carProfile.tireRotationAlertKm || 1000;
                        const warnRot = cKm > 0 && rotBase > 0 && rotInt > 0 && (rotBase + rotInt - cKm) <= rotAlert;
                        return (warnSwap || warnRot) ? (
                          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" title="Alerta de pneu ou rodízio ativo" />
                        ) : null;
                      })()}
                    </button>
                  </div>
                </div>

                {maintenanceTab === 'revisao' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1">
                          Próxima Revisão (KM)
                        </label>
                        <input
                          type="text"
                          value={carProfile.nextMaintenanceKm}
                          onChange={(e) => setCarProfile(prev => ({ ...prev, nextMaintenanceKm: e.target.value }))}
                          placeholder="Ex: 180.000 KM"
                          className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 outline-none transition-colors"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1">
                          Intervalo (KM)
                        </label>
                        <input
                          type="number"
                          value={carProfile.maintenanceIntervalKm || ''}
                          onChange={(e) => setCarProfile(prev => ({ ...prev, maintenanceIntervalKm: parseInt(e.target.value) || 0 }))}
                          placeholder="Ex: 10000"
                          className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 outline-none transition-colors"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1">
                          Alerta Preventivo (KM antes)
                        </label>
                        <input
                          type="number"
                          value={carProfile.maintenanceAlertThresholdKm || ''}
                          onChange={(e) => setCarProfile(prev => ({ ...prev, maintenanceAlertThresholdKm: parseInt(e.target.value) || 0 }))}
                          placeholder="Ex: 2000"
                          className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 outline-none transition-colors"
                        />
                      </div>
                    </div>

                    {/* Troca de Luzes / Lâmpadas */}
                    <div className="bg-[#0e1117] border border-amber-500/20 rounded-xl p-3.5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                            <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                            Troca de Luzes / Lâmpadas
                          </h4>
                          <span className="text-[10px] text-zinc-500">Todos os campos são opcionais</span>
                        </div>
                        {carProfile.lightReplacementHistory && carProfile.lightReplacementHistory.length > 0 ? (
                          <span className="text-[10px] font-medium text-zinc-400">
                            Última: <span className="text-amber-300 font-semibold">{carProfile.lightReplacementHistory[0].position || 'Troca de luz'}</span>
                            {carProfile.lightReplacementHistory[0].date ? ` • ${carProfile.lightReplacementHistory[0].date.split('-').reverse().join('/')}` : ''}
                            {carProfile.lightReplacementHistory[0].km > 0 ? ` • ${Math.round(carProfile.lightReplacementHistory[0].km).toLocaleString('pt-BR')} km` : ''}
                          </span>
                        ) : (
                          <span className="text-[10px] text-zinc-500">Nenhuma troca registrada</span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-5">
                          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                            Luz / Posição
                          </label>
                          <input
                            type="text"
                            list="light-position-suggestions"
                            value={lightPosition}
                            onChange={(e) => setLightPosition(e.target.value)}
                            placeholder="Ex: Farol baixo esq., freio..."
                            className="w-full bg-zinc-900 border border-zinc-800 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none transition-colors"
                          />
                          <datalist id="light-position-suggestions">
                            <option value="Farol Baixo (Esquerdo)" />
                            <option value="Farol Baixo (Direito)" />
                            <option value="Farol Baixo (Par)" />
                            <option value="Farol Alto" />
                            <option value="Farol de Milha / Neblina" />
                            <option value="DRL / Luz Diurna" />
                            <option value="Lanterna Traseira (Esquerda)" />
                            <option value="Lanterna Traseira (Direita)" />
                            <option value="Luz de Freio / Break Light" />
                            <option value="Seta Dianteira" />
                            <option value="Seta Traseira" />
                            <option value="Luz de Ré" />
                            <option value="Luz de Placa" />
                            <option value="Luz Interna / Cortesia" />
                          </datalist>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                            Data da Troca
                          </label>
                          <input
                            type="date"
                            value={lightDate}
                            onChange={(e) => setLightDate(e.target.value)}
                            className="w-full bg-zinc-900 border border-zinc-800 focus:border-amber-500 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 outline-none transition-colors"
                          />
                        </div>

                        <div className="sm:col-span-4">
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[11px] font-medium text-zinc-400">
                              KM na Troca
                            </label>
                            {carProfile.currentKm > 0 && (
                              <button
                                type="button"
                                onClick={() => setLightKm(String(Math.round(carProfile.currentKm)))}
                                className="text-[10px] text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
                              >
                                Usar atual ({Math.round(carProfile.currentKm).toLocaleString('pt-BR')})
                              </button>
                            )}
                          </div>
                          <input
                            type="number"
                            value={lightKm}
                            onChange={(e) => setLightKm(e.target.value)}
                            placeholder={carProfile.currentKm > 0 ? String(Math.round(carProfile.currentKm)) : 'Ex: 168500'}
                            className="w-full bg-zinc-900 border border-zinc-800 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 outline-none transition-colors"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-6">
                          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                            Modelo / Tipo da Lâmpada
                          </label>
                          <input
                            type="text"
                            value={lightBulbSpec}
                            onChange={(e) => setLightBulbSpec(e.target.value)}
                            placeholder="Ex: H7 55W, LED, T10 W5W, P21W..."
                            className="w-full bg-zinc-900 border border-zinc-800 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none transition-colors"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                            Valor (R$)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={lightCost}
                            onChange={(e) => setLightCost(e.target.value)}
                            placeholder="0,00"
                            className="w-full bg-zinc-900 border border-zinc-800 focus:border-amber-500 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 outline-none transition-colors"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <button
                            type="button"
                            onClick={() => {
                              const trimmedPos = lightPosition.trim();
                              const parsedKm = lightKm.trim()
                                ? Math.max(0, Math.round(Number(lightKm)))
                                : 0;
                              const parsedCost = lightCost.trim()
                                ? Number(lightCost.replace(',', '.'))
                                : undefined;
                              const newEntry = {
                                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                                date: lightDate || '',
                                km: Number.isFinite(parsedKm) ? parsedKm : 0,
                                position: trimmedPos,
                                bulbSpec: lightBulbSpec.trim() || undefined,
                                cost: parsedCost !== undefined && Number.isFinite(parsedCost) && parsedCost > 0 ? parsedCost : undefined,
                              };
                              setCarProfile(prev => ({
                                ...prev,
                                lightReplacementHistory: [newEntry, ...(prev.lightReplacementHistory || [])]
                              }));
                              setLightPosition('');
                              setLightBulbSpec('');
                              setLightCost('');
                              setLightKm('');
                              setSweepNotification(`Troca de luz registrada${trimmedPos ? `: ${trimmedPos}` : ''}`);
                              setTimeout(() => setSweepNotification(null), 3500);
                            }}
                            className="w-full px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Registrar</span>
                          </button>
                        </div>
                      </div>

                      {carProfile.lightReplacementHistory && carProfile.lightReplacementHistory.length > 0 && (
                        <div className="pt-2 border-t border-zinc-800/80 space-y-1.5 max-h-40 overflow-y-auto">
                          {carProfile.lightReplacementHistory.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 bg-zinc-900/80 border border-zinc-800/80 rounded-lg px-3 py-2 text-[11px]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-zinc-100">{item.position || 'Troca de luz'}</span>
                                  {item.bulbSpec && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                      {item.bulbSpec}
                                    </span>
                                  )}
                                </div>
                                {(item.date || item.km > 0 || (item.cost !== undefined && item.cost > 0)) && (
                                  <div className="text-[10px] text-zinc-400 flex items-center gap-2 flex-wrap mt-0.5">
                                    {item.date && <span>{item.date.split('-').reverse().join('/')}</span>}
                                    {item.km > 0 && <span>{item.date ? '• ' : ''}{Math.round(item.km).toLocaleString('pt-BR')} km</span>}
                                    {item.cost !== undefined && item.cost > 0 && (
                                      <span className="text-emerald-400 font-medium">
                                        {(item.date || item.km > 0) ? '• ' : ''}R$ {item.cost.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setCarProfile(prev => ({
                                    ...prev,
                                    lightReplacementHistory: (prev.lightReplacementHistory || []).filter(h => h.id !== item.id)
                                  }));
                                }}
                                className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer shrink-0"
                                title="Remover registro"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1">
                          Seguradora
                        </label>
                        <input
                          type="text"
                          value={carProfile.insurerName}
                          onChange={(e) => setCarProfile(prev => ({ ...prev, insurerName: e.target.value }))}
                          placeholder="Ex: Porto Seguro, Allianz"
                          className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 outline-none transition-colors"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-zinc-300 mb-1">
                          Nº da Apólice
                        </label>
                        <input
                          type="text"
                          value={carProfile.insurancePolicyNumber}
                          onChange={(e) => setCarProfile(prev => ({ ...prev, insurancePolicyNumber: e.target.value }))}
                          placeholder="Ex: 01.031.98234-0"
                          className="w-full bg-zinc-900 border border-zinc-800 focus:border-blue-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 outline-none transition-colors"
                        />
                      </div>
                    </div>

                    {/* Insurance Policy File Attachment & WhatsApp Send */}
                    <div className="pt-1">
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-amber-400" />
                        <span>Apólice de Seguro (PDF ou Imagem)</span>
                      </label>

                      {carProfile.insurancePolicyPdfUrl ? (
                        <div className="p-3 bg-zinc-900 border border-zinc-800 rounded-xl flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 truncate">
                            <div className="p-2 bg-emerald-500/15 text-emerald-400 rounded-lg shrink-0">
                              <FileText className="w-4 h-4" />
                            </div>
                            <div className="truncate">
                              <span className="text-xs font-bold text-zinc-100 block truncate">{carProfile.insurancePolicyPdfName || 'Apolice_Seguro.pdf'}</span>
                              <span className="text-[10px] text-emerald-400 font-medium">Anexado e armazenado com segurança</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={handleViewPolicy}
                              className="p-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs flex items-center gap-1 transition-colors cursor-pointer"
                              title="Visualizar Apólice"
                            >
                              <Eye className="w-3.5 h-3.5 text-blue-400" />
                              <span className="hidden sm:inline">Ver</span>
                            </button>

                            <button
                              type="button"
                              onClick={handleDownloadPolicy}
                              className="p-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs flex items-center gap-1 transition-colors cursor-pointer"
                              title="Baixar Apólice"
                            >
                              <Download className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="hidden sm:inline">Baixar</span>
                            </button>

                            <button
                              type="button"
                              onClick={handleSharePolicyWhatsApp}
                              className="p-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs flex items-center gap-1 transition-colors cursor-pointer shadow-md shadow-emerald-600/20"
                              title="Enviar pelo WhatsApp ou Compartilhar"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">WhatsApp</span>
                            </button>

                            <button
                              type="button"
                              onClick={handleRemovePolicy}
                              className="p-2 bg-zinc-800 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 rounded-lg text-xs transition-colors cursor-pointer"
                              title="Remover Apólice"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label className="border-2 border-dashed border-zinc-800 hover:border-blue-500/50 bg-zinc-900/50 hover:bg-zinc-900 rounded-xl p-3.5 flex items-center justify-center gap-2.5 cursor-pointer transition-all group">
                          <div className="p-2 bg-blue-500/10 text-blue-400 rounded-lg group-hover:scale-110 transition-transform">
                            <Upload className="w-4 h-4" />
                          </div>
                          <div className="text-left">
                            <span className="text-xs font-bold text-zinc-200 group-hover:text-blue-300 block">Clique para fazer upload da Apólice (PDF ou Imagem)</span>
                            <span className="text-[10px] text-zinc-500 block">Visualize, baixe ou envie pelo WhatsApp a qualquer momento</span>
                          </div>
                          <input
                            type="file"
                            accept=".pdf,image/*"
                            onChange={handleInsurancePolicyUpload}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                  </>
                )}

                {maintenanceTab === 'pneu' && (
                  <TireManagementSection
                    carProfile={carProfile}
                    setCarProfile={setCarProfile}
                    onNotify={(msg) => {
                      setSweepNotification(msg);
                      setTimeout(() => setSweepNotification(null), 4000);
                    }}
                  />
                )}

                {/* Card Status de Notificações Push (Revisão, Preventivas, Pneus & Rodízio) */}
                <div className="bg-[#0e1117] border border-blue-500/25 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className={`p-2 rounded-lg border shrink-0 ${notificationsEnabled ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25' : 'bg-zinc-800 text-zinc-400 border-zinc-700'}`}>
                      <Bell className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-zinc-100">Notificações Push Ativas</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                          notificationsEnabled && notificationPermission === 'granted'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : notificationsEnabled
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                        }`}>
                          {notificationsEnabled
                            ? notificationPermission === 'granted'
                              ? 'Ativas ✅'
                              : 'Ativas (Permitir no Aparelho)'
                            : 'Desativadas'}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                        Sobe push automático para revisão, correções preventivas, troca de pneus, rodízio e lançamentos diários.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {notificationPermission !== 'granted' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const granted = await requestNotificationPermission();
                          setNotificationsEnabled(true);
                          setNotificationPermission(granted ? 'granted' : await getNotificationPermissionStatus());
                          if (granted) {
                            sendAppNotification('🔔 Notificações de Manutenção & Pneus Ativadas!', {
                              channelId: 'manutencao',
                              id: 9002,
                              body: 'Você receberá alertas automáticos para revisão, preventivas, troca de pneus e rodízio.'
                            });
                          }
                        }}
                        className="px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        Liberar Push
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const nextState = !notificationsEnabled;
                        setNotificationsEnabled(nextState);
                        if (nextState) {
                          const granted = await requestNotificationPermission();
                          setNotificationPermission(granted ? 'granted' : await getNotificationPermissionStatus());
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        notificationsEnabled
                          ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border-zinc-700'
                      }`}
                    >
                      {notificationsEnabled ? 'Ativo' : 'Ativar'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Section 4: Observações Gerais */}
              <div className="space-y-2 pt-4 border-t border-zinc-850">
                <label className="block text-xs font-medium text-zinc-300">
                  Observações e Lembretes do Carro
                </label>
                <textarea
                  rows={3}
                  value={carProfile.notes}
                  onChange={(e) => setCarProfile(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="Anotações sobre alinhamento, rodízio de pneus, garantia, etc."
                  className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-500 rounded-xl p-3 text-xs text-zinc-100 outline-none transition-colors resize-none"
                />
              </div>

              {/* Modal Footer Buttons */}
              <div className="pt-4 border-t border-zinc-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCarModalOpen(false)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded-xl text-xs transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold rounded-xl text-xs transition-all shadow-lg shadow-emerald-500/20 cursor-pointer flex items-center gap-2"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Salvar Dados do Veículo</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}


      {/* MODAL DE INDICADORES FINANCEIROS (KPIS) */}
      {isKpisModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-[calc(env(safe-area-inset-bottom)+24px)] bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-[#12141a] border border-emerald-500/30 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-5 border-b border-zinc-800/80 bg-gradient-to-r from-emerald-950/40 via-zinc-900 to-zinc-950 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                  <Coins className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black tracking-tight text-zinc-100">Indicadores Financeiros (KPIs)</h2>
                  <p className="text-xs text-zinc-400">Faturamento Bruto, Custos Variáveis e Lucro Líquido</p>
                </div>
              </div>
              <button
                onClick={() => setIsKpisModalOpen(false)}
                className="p-2 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-950/40">
              <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl flex flex-col justify-between shadow-md">
                <div className="flex justify-between items-center text-zinc-400 mb-2">
                  <span className="text-xs font-semibold tracking-wider uppercase">Faturamento Bruto</span>
                  <Coins className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-2xl font-black text-blue-400 tracking-tight font-mono">{formatBRL(totalGrossEarnings)}</h3>
                  <div className="mt-2.5 pt-2 border-t border-zinc-850/60 space-y-1 text-[11px]">
                    <div className="flex justify-between text-zinc-300">
                      <span className="text-zinc-400">Trabalho + Recompensas:</span>
                      <span className="font-mono font-bold text-emerald-400">{formatBRL(totalOperationalEarnings)}</span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span className="text-amber-400 font-semibold">Anjo:</span>
                      <span className="font-mono font-bold text-amber-400">{formatBRL(totalAnjo)}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl flex flex-col justify-between shadow-md">
                <div className="flex justify-between items-center text-zinc-400 mb-2">
                  <span className="text-xs font-semibold tracking-wider uppercase">Custos Variáveis</span>
                  <Zap className="w-5 h-5 text-amber-500" />
                </div>
                <div>
                  <h3 className="text-2xl font-black text-amber-400 tracking-tight font-mono">{formatBRL(totalVariableCosts)}</h3>
                  <div className="mt-2.5 pt-2 border-t border-zinc-850/60 space-y-1 text-[11px] text-zinc-400">
                    <div>{carProfile.vehicleType === 'eletrico' ? 'Bateria' : 'Combustível'}: {formatBRL(totalEnergyCost)}</div>
                    <div>Desp. Extras Carro: {formatBRL(totalCarExpenses)}</div>
                    <div>Alimentação: {formatBRL(totalFoodExpenses)}</div>
                  </div>
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl flex flex-col justify-between shadow-md">
                <div className="flex justify-between items-center text-zinc-400 mb-2">
                  <span className="text-xs font-semibold tracking-wider uppercase">Resultado Líquido</span>
                  <DollarSign className="w-5 h-5 text-blue-400" />
                </div>
                <div>
                  <h3 className={`text-2xl font-black tracking-tight font-mono ${realNetEarnings >= 0 ? 'text-emerald-400' : 'text-rose-500'}`}>{formatBRL(realNetEarnings)}</h3>
                  <div className="mt-2.5 pt-2 border-t border-zinc-850/60 space-y-1 text-[11px] text-zinc-400">
                    <div>Operacional: {formatBRL(netOperational)}</div>
                    <div>Diárias Carro: {formatBRL(totalCarRental)}</div>
                    <div>Custo Fixo Mês: {formatBRL(totalFixedExpenses)}</div>
                  </div>
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800/80 p-5 rounded-2xl flex flex-col justify-between shadow-md">
                <div className="flex justify-between items-center text-zinc-400 mb-2">
                  <span className="text-xs font-semibold tracking-wider uppercase">Margem Real</span>
                  <TrendingUp className="w-5 h-5 text-purple-400" />
                </div>
                <div>
                  <h3 className={`text-2xl font-black tracking-tight font-mono ${realProfitMargin >= 0 ? 'text-emerald-400' : 'text-rose-500'}`}>{realProfitMargin.toFixed(1)}%</h3>
                  <div className="mt-2.5 pt-2 border-t border-zinc-850/60 space-y-1 text-[11px] text-zinc-400">
                    <div>Distância: {formatKM(totalKM)}</div>
                    <div>Líquido/KM: {formatBRL(realNetEarnings / (totalKM || 1))}</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-950 flex justify-end">
              <button
                onClick={() => setIsKpisModalOpen(false)}
                className="px-5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold rounded-xl text-xs transition-all cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE PRODUTIVIDADE E EFICIÊNCIA */}
      {isEfficiencyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-[calc(env(safe-area-inset-bottom)+24px)] bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-[#12141a] border border-emerald-500/30 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-5 border-b border-zinc-800/80 bg-gradient-to-r from-emerald-950/40 via-zinc-900 to-zinc-950 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                  <Zap className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black tracking-tight text-zinc-100">Indicadores de Produtividade & Eficiência por KM</h2>
                  <p className="text-xs text-zinc-400">Rendimento por KM rodado e custos operacionais por distância</p>
                </div>
              </div>
              <button
                onClick={() => setIsEfficiencyModalOpen(false)}
                className="p-2 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 bg-zinc-950/40">
              <div className="bg-zinc-900/60 border border-zinc-850 p-4 rounded-xl flex items-center gap-4">
                <div className="bg-emerald-500/10 border border-emerald-500/20 p-2.5 rounded-xl text-emerald-400">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-zinc-500">Faturamento por KM</span>
                  <p className="text-base font-extrabold text-zinc-200 font-mono">{formatBRL(earningsPerKM)} <span className="text-xs text-zinc-500 font-normal">/ KM</span></p>
                </div>
              </div>

              <div className="bg-zinc-900/60 border border-zinc-850 p-4 rounded-xl flex items-center gap-4">
                <div className="bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl text-amber-400">
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-zinc-500">{carProfile.vehicleType === 'eletrico' ? 'Custo Energia' : 'Custo Combustível'} por KM</span>
                  <p className="text-base font-extrabold text-zinc-200 font-mono">{formatBRL(energyCostPerKM)} <span className="text-xs text-zinc-500 font-normal">/ KM</span></p>
                </div>
              </div>

              <div className="bg-zinc-900/60 border border-zinc-850 p-4 rounded-xl flex items-center gap-4">
                <div className="bg-blue-500/10 border border-blue-500/20 p-2.5 rounded-xl text-blue-400">
                  <Coffee className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-zinc-500">Consumo de Alimentação Diário</span>
                  <p className="text-base font-extrabold text-zinc-200 font-mono">
                    {formatBRL(dailyFoodAverage)} 
                    <span className="text-xs text-zinc-500 font-normal"> / dia trabalhado</span>
                  </p>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-950 flex justify-end">
              <button
                onClick={() => setIsEfficiencyModalOpen(false)}
                className="px-5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold rounded-xl text-xs transition-all cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE DISTRIBUIÇÃO DE RECEITAS & CUSTOS */}
      {isAppShareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-[#12141a] border border-emerald-500/30 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-5 border-b border-zinc-800/80 bg-gradient-to-r from-emerald-950/40 via-zinc-900 to-zinc-950 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                  <PieChart className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black tracking-tight text-zinc-100">Distribuição de Receitas & Custos</h2>
                  <p className="text-xs text-zinc-400">Visualização acumulada da operação do mês selecionado.</p>
                </div>
              </div>
              <button
                onClick={() => setIsAppShareModalOpen(false)}
                className="p-2 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 bg-zinc-950/40">
              <div className="space-y-3">
                <span className="text-[10px] uppercase font-bold tracking-wider text-zinc-400 block">Faturamento por Canal</span>
                
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-zinc-300 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" /> Uber
                    </span>
                    <span className="font-mono">{formatBRL(uberTotal)} <span className="text-zinc-500 font-normal">({uberRides} corr.)</span></span>
                  </div>
                  <div className="h-1.5 w-full bg-zinc-950 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-emerald-400 rounded-full" 
                      style={{ width: `${totalGrossEarnings > 0 ? (uberTotal / totalGrossEarnings) * 100 : 0}%` }} 
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-zinc-300 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-400" /> 99 App
                    </span>
                    <span className="font-mono">{formatBRL(app99Total)} <span className="text-zinc-500 font-normal">({app99Rides} corr.)</span></span>
                  </div>
                  <div className="h-1.5 w-full bg-zinc-950 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-blue-400 rounded-full" 
                      style={{ width: `${totalGrossEarnings > 0 ? (app99Total / totalGrossEarnings) * 100 : 0}%` }} 
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-zinc-300 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-purple-400" /> InDrive / Outros
                    </span>
                    <span className="font-mono">{formatBRL(particularTotal)} <span className="text-zinc-500 font-normal">({particularRides} corr.)</span></span>
                  </div>
                  <div className="h-1.5 w-full bg-zinc-950 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-purple-400 rounded-full" 
                      style={{ width: `${totalGrossEarnings > 0 ? (particularTotal / totalGrossEarnings) * 100 : 0}%` }} 
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-950 flex justify-end">
              <button
                onClick={() => setIsAppShareModalOpen(false)}
                className="px-5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold rounded-xl text-xs transition-all cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DETALHES DA SEMANA */}
      {selectedWeekModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-[#12141a] border border-emerald-500/40 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-5 py-4 border-b border-zinc-800 bg-gradient-to-r from-emerald-950/40 via-zinc-900 to-zinc-950 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                  <Coins className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black tracking-tight text-zinc-100">
                    Detalhes da {selectedWeekModalData.label} ({MONTH_NAMES[selectedMonth - 1]} {selectedYear})
                  </h2>
                  <p className="text-xs text-zinc-400">Resumo financeiro e dias trabalhados na semana</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWeekModalData(null)}
                className="p-2 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 rounded-xl transition-all cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-5 bg-zinc-950/40">
              {/* Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-zinc-900/80 border border-zinc-800 p-3 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-zinc-400">Soma Total</span>
                  <p className="text-base font-black text-blue-400 font-mono">{formatBRL(selectedWeekModalData.totalGross)}</p>
                </div>
                <div className="bg-zinc-900/80 border border-zinc-800 p-3 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-zinc-400">Dias Trabalhados</span>
                  <p className="text-base font-black text-zinc-100 font-mono">{selectedWeekModalData.weekWorkDays} dias</p>
                </div>
                <div className="bg-zinc-900/80 border border-zinc-800 p-3 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-zinc-400">Média Diária</span>
                  <p className={`text-base font-black font-mono ${selectedWeekModalData.passesAvg ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {formatBRL(selectedWeekModalData.weeklyAvg)}
                  </p>
                </div>
                <div className="bg-zinc-900/80 border border-zinc-800 p-3 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-zinc-400">Meta Semanal</span>
                  <p className="text-xs font-bold pt-1">
                    <span className={`px-2 py-0.5 rounded-full ${selectedWeekModalData.passesAvg ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'}`}>
                      {selectedWeekModalData.passesAvg ? 'Atingida ✅' : 'Abaixo 🔴'}
                    </span>
                  </p>
                </div>
              </div>

              {/* Days breakdown list */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-zinc-300 uppercase tracking-wider">Lançamentos da Semana</h3>
                <div className="space-y-1.5">
                  {selectedWeekModalData.days.map((wd: any) => {
                    const uTotal = wd.log ? getUberTotal(wd.log.appUber) : 0;
                    const nTotal = wd.log ? get99Total(wd.log.app99) : 0;
                    const pTotal = wd.log ? (wd.log.appParticular?.earnings || 0) : 0;
                    const dayAnjo = wd.log ? (wd.log.anjo !== undefined ? wd.log.anjo : (wd.log.outrasFontes || 0)) : 0;
                    const g = wd.log ? (uTotal + nTotal + pTotal + (wd.log.recompensasExtra || 0)) : 0;
                    const isOff = wd.isOff;
                    const workedOnOff = isOff && wd.log && ((wd.log.kmRodado || 0) > 0 || g > 0);
                    const worked = !isOff || workedOnOff;
                    return (
                      <div key={wd.day} className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700 transition-colors">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-mono font-bold text-xs shrink-0 ${workedOnOff ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' : worked ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-zinc-800 text-zinc-400'}`}>
                            {wd.day}
                          </div>
                          <div className="space-y-0.5">
                            <span className="text-xs font-bold text-zinc-200 block">{WEEK_DAYS[new Date(selectedYear, selectedMonth - 1, wd.day).getDay()]}</span>
                            {wd.log ? (
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                                <span>{wd.log.kmRodado || 0} km</span>
                                <span>•</span>
                                <span className="text-blue-400 font-medium">Uber: <strong>{wd.log.appUber.rides || 0}</strong> corr. ({formatBRL(uTotal)})</span>
                                <span>•</span>
                                <span className="text-amber-400 font-medium">99: <strong>{wd.log.app99.rides || 0}</strong> corr. ({formatBRL(nTotal)})</span>
                                {wd.log.appParticular.rides > 0 && pTotal > 0 && (
                                  <>
                                    <span>•</span>
                                    <span className="text-purple-400 font-medium">Part.: <strong>{wd.log.appParticular.rides}</strong> corr. ({formatBRL(pTotal)})</span>
                                  </>
                                )}
                                {dayAnjo > 0 && (
                                  <>
                                    <span>•</span>
                                    <span className="text-amber-400 font-semibold" title="Recebido (entra no consolidado do mês)">Anjo: <strong>{formatBRL(dayAnjo)}</strong></span>
                                  </>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-zinc-500">Sem registro para este dia</span>
                            )}
                          </div>
                        </div>

                        <div className="text-right font-mono self-end sm:self-center shrink-0">
                          <span className={`text-xs font-black block ${g > 0 ? 'text-emerald-400' : 'text-zinc-500'}`}>
                            {formatBRL(g)}
                          </span>
                          <span className={`text-[10px] ${workedOnOff ? 'text-amber-400 font-bold' : worked ? 'text-zinc-400' : 'text-amber-400 font-bold'}`}>
                            {workedOnOff ? 'Folga (Bônus)' : worked ? 'Trabalhado' : 'Folga'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-zinc-800 bg-zinc-950 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedWeekModalData(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold rounded-xl text-xs transition-all cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL AGENDA & SELETOR DE DATA (DIA, MÊS, ANO) */}
      {isDatePickerModalOpen && (() => {
        const daysInSelectedMonth = new Date(datePickerYear, datePickerMonth, 0).getDate();
        const firstDayOfWeek = new Date(datePickerYear, datePickerMonth - 1, 1).getDay(); // 0: Dom ... 6: Sáb
        const currentTargetDay = Math.min(datePickerDay, daysInSelectedMonth);
        const targetDateStr = `${datePickerYear}-${String(datePickerMonth).padStart(2, '0')}-${String(currentTargetDay).padStart(2, '0')}`;
        const hasExistingLogForDay = logs.some(l => l.date === targetDateStr && (l.kmRodado > 0 || l.appUber.earnings > 0 || l.app99.earnings > 0 || l.appParticular.earnings > 0 || l.isDayOff));
        
        const availableYears = [2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030];
        const weekDayShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
        
        const todayDate = new Date();
        const todayYear = todayDate.getFullYear();
        const todayMonth = todayDate.getMonth() + 1;
        const todayDay = todayDate.getDate();

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
            <div className="bg-[#12141a] border border-emerald-500/30 rounded-2xl w-full max-w-lg max-h-[94vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
              
              {/* Header */}
              <div className="px-5 py-4 border-b border-zinc-800/80 bg-gradient-to-r from-emerald-950/40 via-zinc-900 to-zinc-950 flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                    <CalendarIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-black tracking-tight text-zinc-100 flex items-center gap-2">
                      Agenda & Navegação
                    </h2>
                    <p className="text-xs text-zinc-400">Selecione o Dia, Mês e Ano</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDatePickerModalOpen(false)}
                  className="p-2 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 rounded-xl transition-all cursor-pointer"
                  title="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 bg-zinc-950/40">
                
                {/* 1. SELETOR DE ANO */}
                <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      1. Ano ({datePickerYear})
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setDatePickerYear(prev => prev - 1)}
                        className="p-1 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded transition-colors"
                        title="Ano anterior"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="font-mono text-xs font-bold text-emerald-400 px-2 py-0.5 bg-emerald-950/40 border border-emerald-500/30 rounded">
                        {datePickerYear}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDatePickerYear(prev => prev + 1)}
                        className="p-1 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded transition-colors"
                        title="Próximo ano"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {availableYears.map(y => (
                      <button
                        key={y}
                        type="button"
                        onClick={() => setDatePickerYear(y)}
                        className={`text-xs px-2.5 py-1 rounded-lg font-mono font-bold transition-all cursor-pointer ${
                          datePickerYear === y
                            ? 'bg-emerald-500 text-zinc-950 shadow-md scale-105'
                            : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-700 hover:text-zinc-100 border border-zinc-750'
                        }`}
                      >
                        {y}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. SELETOR DE MÊS */}
                <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      2. Mês ({MONTH_NAMES[datePickerMonth - 1]})
                    </span>
                    <span className="text-[10px] text-zinc-500">Mês {datePickerMonth} de 12</span>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {MONTH_NAMES.map((name, idx) => {
                      const mNum = idx + 1;
                      const isSelectedM = datePickerMonth === mNum;
                      const isCurrentM = todayYear === datePickerYear && todayMonth === mNum;
                      
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => {
                            setDatePickerMonth(mNum);
                            const maxD = new Date(datePickerYear, mNum, 0).getDate();
                            if (datePickerDay > maxD) setDatePickerDay(maxD);
                          }}
                          className={`text-xs py-2 px-2 rounded-xl font-bold transition-all text-center cursor-pointer flex flex-col items-center justify-center relative ${
                            isSelectedM
                              ? 'bg-gradient-to-br from-emerald-500 to-emerald-600 text-zinc-950 shadow-md font-extrabold scale-[1.02]'
                              : 'bg-zinc-800/70 text-zinc-300 hover:bg-zinc-750 hover:text-zinc-100 border border-zinc-800'
                          }`}
                        >
                          <span>{name.slice(0, 3)}</span>
                          <span className={`text-[9px] ${isSelectedM ? 'text-zinc-900 font-semibold' : 'text-zinc-500'}`}>
                            {name}
                          </span>
                          {isCurrentM && !isSelectedM && (
                            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. SELETOR DE DIA (AGENDA) */}
                <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      3. Dia ({MONTH_NAMES[datePickerMonth - 1]} / {datePickerYear})
                    </span>
                    <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                      <span className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Com registro
                      </span>
                    </div>
                  </div>

                  {/* Dias da semana */}
                  <div className="grid grid-cols-7 gap-1 text-center font-bold text-[10px] text-zinc-500 pb-1">
                    {weekDayShort.map((w, i) => (
                      <div key={w} className={i === 0 || i === 6 ? 'text-amber-400/80' : ''}>
                        {w}
                      </div>
                    ))}
                  </div>

                  {/* Grade de dias */}
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                      <div key={`empty-${i}`} className="h-9 rounded-lg opacity-10" />
                    ))}
                    {Array.from({ length: daysInSelectedMonth }).map((_, i) => {
                      const d = i + 1;
                      const isSel = currentTargetDay === d;
                      const dateStr = `${datePickerYear}-${String(datePickerMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                      const hasLog = logs.some(l => l.date === dateStr && (l.kmRodado > 0 || l.appUber.earnings > 0 || l.app99.earnings > 0 || l.appParticular.earnings > 0 || l.isDayOff));
                      const isToday = todayYear === datePickerYear && todayMonth === datePickerMonth && todayDay === d;

                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDatePickerDay(d)}
                          className={`h-9 rounded-xl font-mono text-xs font-bold transition-all relative flex flex-col items-center justify-center cursor-pointer ${
                            isSel
                              ? 'bg-emerald-500 text-zinc-950 font-black shadow-lg scale-105 z-10'
                              : isToday
                              ? 'bg-zinc-800 border-2 border-emerald-400/80 text-emerald-300 font-bold'
                              : 'bg-zinc-800/60 hover:bg-zinc-700 text-zinc-200 border border-zinc-800/80'
                          }`}
                        >
                          <span>{d}</span>
                          {hasLog && (
                            <span 
                              className={`w-1.5 h-1.5 rounded-full absolute bottom-1 ${
                                isSel ? 'bg-zinc-950' : 'bg-emerald-400'
                              }`} 
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Banner de Data Ativa */}
                <div className="p-3 bg-emerald-950/20 border border-emerald-500/20 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider block">
                      Data Selecionada:
                    </span>
                    <span className="text-xs font-mono font-bold text-zinc-100">
                      {String(currentTargetDay).padStart(2, '0')}/{String(datePickerMonth).padStart(2, '0')}/{datePickerYear} ({MONTH_NAMES[datePickerMonth - 1]})
                    </span>
                  </div>
                  {hasExistingLogForDay && (
                    <span className="text-[10px] bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 font-bold px-2 py-0.5 rounded-full">
                      ✓ Dia com Registro
                    </span>
                  )}
                </div>

              </div>

              {/* Actions Footer */}
              <div className="px-5 py-4 border-t border-zinc-800 bg-zinc-950 flex flex-wrap gap-2 justify-between items-center">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setDatePickerYear(now.getFullYear());
                    setDatePickerMonth(now.getMonth() + 1);
                    setDatePickerDay(now.getDate());
                  }}
                  className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-750 text-zinc-300 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-zinc-400" />
                  Hoje
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedYear(datePickerYear);
                      setSelectedMonth(datePickerMonth);
                      setIsAllYear(false);
                      setIsDatePickerModalOpen(false);
                    }}
                    className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl transition-all cursor-pointer"
                  >
                    Ver Mês ({MONTH_NAMES[datePickerMonth - 1].slice(0, 3)}/{datePickerYear})
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedYear(datePickerYear);
                      setSelectedMonth(datePickerMonth);
                      setIsAllYear(false);
                      setIsDatePickerModalOpen(false);
                      const dStr = `${datePickerYear}-${String(datePickerMonth).padStart(2, '0')}-${String(currentTargetDay).padStart(2, '0')}`;
                      openModalForDate(dStr);
                    }}
                    className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold rounded-xl transition-all shadow-md cursor-pointer flex items-center gap-1.5"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Abrir Registro do Dia
                  </button>
                </div>
              </div>

            </div>
          </div>
        );
      })()}

      {/* MODAL DE VARREDURA PROFUNDA */}
      <DeepSweepModal
        isOpen={isDeepSweepModalOpen}
        onClose={() => setIsDeepSweepModalOpen(false)} onBack={() => { setIsDeepSweepModalOpen(false); setIsHelpModalOpen(true); }}
        report={deepSweepReport}
        onRerun={handleDeepSweep}
        onClearCarExpenses={() => handleClearMonthCarExpenses(selectedMonth, selectedYear)}
      />

      {/* MODAL DE CONFIRMAÇÃO PARA APAGAR TODOS OS DADOS DA PLANILHA */}
      {isConfirmClearAllModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#121215] border border-red-500/40 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center gap-3 text-red-400">
              <div className="p-3 bg-red-500/10 rounded-xl border border-red-500/20">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-100">Apagar Todos os Dados?</h3>
                <p className="text-xs text-zinc-400">Zerar todos os lançamentos da planilha</p>
              </div>
            </div>

            <div className="p-3.5 bg-red-500/5 rounded-xl border border-red-500/10 space-y-2">
              <p className="text-xs text-zinc-300 leading-relaxed font-semibold">
                Tem certeza que deseja apagar todos os dados?
              </p>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Isso apagará todos os lançamentos diários, dados do veículo e despesas fixas. Esta ação não pode ser desfeita.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsConfirmClearAllModalOpen(false)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleClearAllData}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-red-600/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sim, Apagar Tudo</span>
              </button>
            </div>
          </div>
        </div>
      )}



      {/* MODAL DE SOLICITAÇÃO INICIAL DE PERMISSÕES */}
      <PermissionsModal
        isOpen={isPermissionsModalOpen}
        onComplete={() => setIsPermissionsModalOpen(false)}
      />

      <TollCalculator
        isOpen={isTollCalculatorOpen}
        onClose={() => setIsTollCalculatorOpen(false)}
        onApply={(total) => setToll(String(total))}
        initialTotal={parseFloat(toll.replace(',', '.')) || 0}
      />

    </div>
  );
}
