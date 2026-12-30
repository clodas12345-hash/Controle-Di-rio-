import React, { useState } from 'react';
import {
  Car,
  RefreshCw,
  Check,
  X,
  Disc,
  AlertTriangle,
  ArrowLeftRight,
  Wrench
} from 'lucide-react';
import { TireClassType, TirePositionKey, TireSlot, TireSlotsMap } from '../types';

export const TIRE_CLASS_INFO: Record<
  TireClassType,
  {
    label: string;
    shortLabel: string;
    rangeLabel: string;
    minKm: number;
    maxKm: number;
    defaultLifespanKm: number;
    desc: string;
  }
> = {
  economico: {
    label: 'Básico (Econômico)',
    shortLabel: 'Básico / Econômico',
    rangeLabel: '25.000 a 40.000 km',
    minKm: 25000,
    maxKm: 40000,
    defaultLifespanKm: 35000,
    desc: 'Roda entre 25.000 e 40.000 km'
  },
  intermediario: {
    label: 'Médio (Intermediário)',
    shortLabel: 'Médio / Intermediário',
    rangeLabel: '35.000 a 50.000 km',
    minKm: 35000,
    maxKm: 50000,
    defaultLifespanKm: 45000,
    desc: 'Roda entre 35.000 e 50.000 km'
  },
  premium: {
    label: 'Premium',
    shortLabel: 'Premium',
    rangeLabel: '50.000 a 70.000 km',
    minKm: 50000,
    maxKm: 70000,
    defaultLifespanKm: 60000,
    desc: 'Roda de 50.000 a 70.000 km'
  }
};

export const TIRE_POSITION_META: Record<TirePositionKey, { short: string; full: string }> = {
  fl: { short: 'DIANT. ESQ.', full: 'Dianteiro Esquerdo' },
  fr: { short: 'DIANT. DIR.', full: 'Dianteiro Direito' },
  rl: { short: 'TRAS. ESQ.', full: 'Traseiro Esquerdo' },
  rr: { short: 'TRAS. DIR.', full: 'Traseiro Direito' },
  spare: { short: 'ESTEPE', full: 'Estepe (Reserva)' }
};

export function resolveTireSlots(profile: {
  tireClass?: TireClassType;
  tireModel?: string;
  tireInstallKm?: number;
  tireLifespanKm?: number;
  tires?: TireSlotsMap;
}): TireSlotsMap {
  const fallbackClass: TireClassType = profile.tireClass || 'intermediario';
  const fallbackLife = profile.tireLifespanKm || TIRE_CLASS_INFO[fallbackClass].defaultLifespanKm;
  const fallbackBrand = profile.tireModel || '';
  const fallbackInstall = Math.round(profile.tireInstallKm || 0);

  const normalizeSlot = (s?: Partial<TireSlot>, isSpare = false): TireSlot => {
    const tClass: TireClassType = s?.tireClass || fallbackClass;
    return {
      brand: s?.brand !== undefined ? s.brand : fallbackBrand,
      tireClass: tClass,
      installKm: s?.installKm !== undefined ? Math.round(s.installKm) : (isSpare ? 0 : fallbackInstall),
      extraUsedKm: Math.round(s?.extraUsedKm || 0),
      lifespanKm: Math.round(s?.lifespanKm || (s?.tireClass ? TIRE_CLASS_INFO[tClass].defaultLifespanKm : fallbackLife))
    };
  };

  return {
    fl: normalizeSlot(profile.tires?.fl, false),
    fr: normalizeSlot(profile.tires?.fr, false),
    rl: normalizeSlot(profile.tires?.rl, false),
    rr: normalizeSlot(profile.tires?.rr, false),
    spare: normalizeSlot(profile.tires?.spare, true)
  };
}

export function computeTireStats(slot: TireSlot, position: TirePositionKey, currentKm: number, changeAlertKm: number) {
  const isSpare = position === 'spare';
  const lifespanKm = Math.max(1000, Math.round(slot.lifespanKm || TIRE_CLASS_INFO[slot.tireClass].defaultLifespanKm));
  const isConfigured = isSpare
    ? Boolean((slot.brand && slot.brand.trim().length > 0) || slot.installKm > 0 || (slot.extraUsedKm || 0) > 0)
    : slot.installKm > 0 || (slot.extraUsedKm || 0) > 0;

  let usedKm = 0;
  if (isSpare) {
    usedKm = Math.max(0, Math.round(slot.extraUsedKm || 0));
  } else if (isConfigured) {
    const delta = slot.installKm > 0 ? Math.max(0, currentKm - slot.installKm) : 0;
    usedKm = Math.max(0, Math.round(delta + (slot.extraUsedKm || 0)));
  }

  const remainingKm = lifespanKm - usedKm;
  const rawPct = isConfigured ? (remainingKm / lifespanKm) * 100 : 0;
  const remainingPctExact = isConfigured
    ? Math.max(0, Math.min(100, Math.round(rawPct * 10) / 10))
    : 0;
  const remainingPct = Math.round(remainingPctExact);
  const remainingPctLabel = isConfigured
    ? remainingPctExact === 0 || remainingPctExact === 100
      ? `${remainingPctExact}%`
      : `${remainingPctExact.toFixed(1).replace('.', ',')}%`
    : '0%';
  const targetKm = isSpare
    ? lifespanKm
    : slot.installKm > 0
    ? Math.max(0, slot.installKm + lifespanKm - (slot.extraUsedKm || 0))
    : currentKm + remainingKm;

  const isOverdue = isConfigured && !isSpare && remainingKm <= 0;
  const isWarning = isConfigured && !isSpare && remainingKm > 0 && remainingKm <= changeAlertKm;

  return {
    isSpare,
    isConfigured,
    lifespanKm,
    usedKm,
    remainingKm,
    remainingPct,
    remainingPctExact,
    remainingPctLabel,
    targetKm,
    isOverdue,
    isWarning
  };
}

export interface TireCapableCarProfile {
  modelName: string;
  licensePlate: string;
  currentKm: number;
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
}

interface TireManagementSectionProps<T extends TireCapableCarProfile> {
  carProfile: T;
  setCarProfile: React.Dispatch<React.SetStateAction<T>>;
  onNotify?: (msg: string) => void;
}

export function TireManagementSection<T extends TireCapableCarProfile>({
  carProfile,
  setCarProfile,
  onNotify
}: TireManagementSectionProps<T>) {
  const [selectedPos, setSelectedPos] = useState<TirePositionKey | null>(null);
  const [showRotationMenu, setShowRotationMenu] = useState(false);

  const curKm = Math.round(carProfile.currentKm || 0);
  const changeAlertKm = carProfile.tireChangeAlertKm && carProfile.tireChangeAlertKm > 0 ? carProfile.tireChangeAlertKm : 3000;
  const slots = resolveTireSlots(carProfile);

  const lastRotKm = Math.round(carProfile.tireLastRotationKm || carProfile.tireInstallKm || 0);
  const rotInterval = Math.round(carProfile.tireRotationIntervalKm || 10000);
  const rotAlertKm = carProfile.tireRotationAlertKm && carProfile.tireRotationAlertKm > 0 ? carProfile.tireRotationAlertKm : 1000;
  const usedRotKm = lastRotKm > 0 ? Math.max(0, curKm - lastRotKm) : 0;
  const targetRotKm = lastRotKm > 0 && rotInterval > 0 ? lastRotKm + rotInterval : 0;
  const remainingRotKm = targetRotKm > 0 ? targetRotKm - curKm : rotInterval;
  const rotPct = lastRotKm > 0 && rotInterval > 0 ? Math.min(100, Math.max(0, (usedRotKm / rotInterval) * 100)) : 0;

  const updateSlot = (pos: TirePositionKey, patch: Partial<TireSlot>) => {
    setCarProfile(prev => {
      const currentSlots = resolveTireSlots(prev);
      const updatedSlots: TireSlotsMap = {
        ...currentSlots,
        [pos]: { ...currentSlots[pos], ...patch }
      };
      return {
        ...prev,
        tires: updatedSlots
      };
    });
  };

  const applyToAllRoadTires = (sourceSlot: TireSlot, includeSpare = false) => {
    setCarProfile(prev => {
      const currentSlots = resolveTireSlots(prev);
      const nextSlots: TireSlotsMap = {
        fl: { ...sourceSlot },
        fr: { ...sourceSlot },
        rl: { ...sourceSlot },
        rr: { ...sourceSlot },
        spare: includeSpare ? { ...sourceSlot, installKm: 1, extraUsedKm: 0 } : currentSlots.spare
      };
      return {
        ...prev,
        tireClass: sourceSlot.tireClass,
        tireModel: sourceSlot.brand || '',
        tireInstallKm: sourceSlot.installKm,
        tireLifespanKm: sourceSlot.lifespanKm,
        tires: nextSlots
      };
    });
    localStorage.removeItem('gkd_tire_change_push_key');
    localStorage.removeItem('gkd_tire_change_alert_date');
    onNotify?.('Configuração aplicada aos 4 pneus de rodagem!');
  };

  const handlePerformRotation = (pattern: 'front_rear' | 'cross_x' | 'five_tires') => {
    const freezeForSpare = (s: TireSlot): TireSlot => {
      const stats = computeTireStats(s, 'fl', curKm, changeAlertKm);
      return {
        ...s,
        installKm: 1,
        extraUsedKm: stats.usedKm
      };
    };

    const mountFromSpare = (s: TireSlot): TireSlot => ({
      ...s,
      installKm: curKm > 0 ? curKm : 1,
      extraUsedKm: Math.round(s.extraUsedKm || 0)
    });

    setCarProfile(prev => {
      const s = resolveTireSlots(prev);
      let nextSlots: TireSlotsMap;
      let patternLabel = '';

      if (pattern === 'front_rear') {
        nextSlots = {
          fl: s.rl,
          fr: s.rr,
          rl: s.fl,
          rr: s.fr,
          spare: s.spare
        };
        patternLabel = 'Dianteiro ↔ Traseiro';
      } else if (pattern === 'cross_x') {
        nextSlots = {
          fl: s.rr,
          fr: s.rl,
          rl: s.fr,
          rr: s.fl,
          spare: s.spare
        };
        patternLabel = 'Cruzado (Em X)';
      } else {
        // 5 pneus com Estepe: Estepe entra na Traseira Direita, Diant. Esq. vai pro Estepe
        nextSlots = {
          fl: s.rl,
          fr: s.rr,
          rl: s.fr,
          rr: mountFromSpare(s.spare),
          spare: freezeForSpare(s.fl)
        };
        patternLabel = '5 Pneus (c/ Estepe)';
      }

      const nowIso = new Date().toISOString().split('T')[0];
      const history = [
        { date: nowIso, km: curKm, pattern: patternLabel },
        ...(prev.tireRotationHistory || [])
      ].slice(0, 12);

      return {
        ...prev,
        tireLastRotationKm: curKm,
        tires: nextSlots,
        tireRotationHistory: history
      };
    });

    localStorage.removeItem('gkd_tire_rotation_push_key');
    localStorage.removeItem('gkd_tire_rotation_alert_date');
    setShowRotationMenu(false);
    onNotify?.(`🔄 Rodízio registrado em ${curKm.toLocaleString('pt-BR')} km! Posições atualizadas.`);
  };

  const renderWheelCard = (pos: Exclude<TirePositionKey, 'spare'>) => {
    const slot = slots[pos];
    const stats = computeTireStats(slot, pos, curKm, changeAlertKm);
    const isSelected = selectedPos === pos;
    const brandDisplay = slot.brand?.trim() || TIRE_CLASS_INFO[slot.tireClass].shortLabel.split('/')[0].trim();

    let cardColor = 'bg-[#0e1a16] border-emerald-500/35 text-emerald-300';
    let pctColor = 'text-emerald-400';
    if (!stats.isConfigured) {
      cardColor = 'bg-zinc-900/90 border-zinc-700/80 text-zinc-300';
      pctColor = 'text-zinc-400';
    } else if (stats.isOverdue || stats.remainingPct <= 15) {
      cardColor = 'bg-rose-950/50 border-rose-500/55 text-rose-200';
      pctColor = 'text-rose-400';
    } else if (stats.isWarning || stats.remainingPct <= 35) {
      cardColor = 'bg-amber-950/45 border-amber-500/50 text-amber-200';
      pctColor = 'text-amber-400';
    }

    return (
      <button
        type="button"
        onClick={() => setSelectedPos(pos)}
        className={`w-[106px] sm:w-[132px] py-2.5 px-2.5 rounded-2xl border transition-all cursor-pointer text-center flex flex-col items-center justify-center gap-0.5 shadow-md ${cardColor} ${
          isSelected ? 'ring-2 ring-orange-400 scale-[1.03] shadow-orange-500/20' : 'hover:scale-[1.02] hover:border-zinc-500'
        }`}
      >
        <span className="text-[10px] font-black uppercase tracking-wider leading-tight">
          {TIRE_POSITION_META[pos].short}
        </span>
        <span className={`text-base sm:text-lg font-black font-mono leading-tight ${pctColor}`}>
          {stats.isConfigured ? stats.remainingPctLabel : '--%'}
        </span>
        {stats.isConfigured && (
          <span className="text-[9px] font-mono text-zinc-300/80 leading-tight">
            {stats.remainingKm > 0
              ? `${stats.remainingKm.toLocaleString('pt-BR')} km rest.`
              : `Troca +${Math.abs(stats.remainingKm).toLocaleString('pt-BR')} km`}
          </span>
        )}
        <span className="text-[10px] text-zinc-400 font-medium truncate max-w-full">
          {brandDisplay}
        </span>
      </button>
    );
  };

  const spareStats = computeTireStats(slots.spare, 'spare', curKm, changeAlertKm);
  const spareBrandDisplay = slots.spare.brand?.trim() || TIRE_CLASS_INFO[slots.spare.tireClass].shortLabel.split('/')[0].trim();
  const activeSlot = selectedPos ? slots[selectedPos] : null;
  const activeStats = selectedPos && activeSlot ? computeTireStats(activeSlot, selectedPos, curKm, changeAlertKm) : null;

  return (
    <div className="space-y-4">
      {/* Main Container matching Gestão de Pneus & Rodízio */}
      <div className="bg-[#0c0e14] border border-zinc-800 rounded-2xl overflow-hidden shadow-xl">
        {/* Top Header */}
        <div className="p-3.5 sm:p-4 border-b border-zinc-800/80 bg-[#11131b] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-orange-500/10 border border-orange-500/30 text-orange-400 flex items-center justify-center shrink-0">
              <Disc className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm sm:text-base font-black text-zinc-100 leading-tight">
                  Gestão de Pneus & Rodízio
                </h4>
                {carProfile.licensePlate && (
                  <span className="px-2 py-0.5 text-[10px] font-mono font-black bg-amber-950/70 text-amber-300 border border-amber-500/40 rounded-md uppercase tracking-wider">
                    {carProfile.licensePlate}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                {carProfile.modelName || 'Veículo cadastrado'} • Odômetro Atual: <strong className="text-zinc-200 font-mono">{curKm.toLocaleString('pt-BR')} KM</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowRotationMenu(prev => !prev)}
            className="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-white font-black text-xs flex items-center gap-2 transition-all shadow-lg shadow-orange-500/20 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${showRotationMenu ? 'animate-spin' : ''}`} />
            <span>Registrar Rodízio</span>
          </button>
        </div>

        {/* Menu Rápido de Padrão de Rodízio */}
        {showRotationMenu && (
          <div className="p-3.5 bg-orange-950/20 border-b border-orange-500/25 space-y-2.5 animate-fadeIn">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-orange-300 flex items-center gap-1.5">
                <ArrowLeftRight className="w-4 h-4" />
                Escolha o tipo de rodízio realizado no odômetro {curKm.toLocaleString('pt-BR')} KM:
              </span>
              <button
                type="button"
                onClick={() => setShowRotationMenu(false)}
                className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handlePerformRotation('front_rear')}
                className="p-2.5 rounded-xl bg-zinc-900 hover:bg-orange-500/15 border border-zinc-750 hover:border-orange-400/60 text-left transition-all cursor-pointer"
              >
                <span className="text-xs font-black text-zinc-100 block">Dianteiro ↔ Traseiro</span>
                <span className="text-[10px] text-zinc-400">Troca frente/trás no mesmo lado (Ideal p/ EV)</span>
              </button>
              <button
                type="button"
                onClick={() => handlePerformRotation('cross_x')}
                className="p-2.5 rounded-xl bg-zinc-900 hover:bg-orange-500/15 border border-zinc-750 hover:border-orange-400/60 text-left transition-all cursor-pointer"
              >
                <span className="text-xs font-black text-zinc-100 block">Cruzado (Em X)</span>
                <span className="text-[10px] text-zinc-400">Troca diagonais (Diant. Esq ↔ Tras. Dir)</span>
              </button>
              <button
                type="button"
                onClick={() => handlePerformRotation('five_tires')}
                className="p-2.5 rounded-xl bg-zinc-900 hover:bg-orange-500/15 border border-zinc-750 hover:border-orange-400/60 text-left transition-all cursor-pointer"
              >
                <span className="text-xs font-black text-zinc-100 block">5 Pneus (c/ Estepe)</span>
                <span className="text-[10px] text-zinc-400">Inclui o estepe no rodízio e pausa o retirado</span>
              </button>
            </div>
          </div>
        )}

        {/* Interactive Vehicle Diagram */}
        <div className="p-4 space-y-4">
          <div className="bg-[#11131b] border border-zinc-800/80 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="text-center">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                FRENTE DO VEÍCULO (DIREÇÃO DE RODAGEM) ↑
              </span>
            </div>

            {/* Chassis Outline */}
            <div className="relative mx-auto max-w-md border-2 border-dashed border-zinc-700/70 rounded-[36px] py-5 px-3 sm:px-6 flex flex-col justify-between gap-7">
              {/* Front Axle Row */}
              <div className="relative flex items-center justify-between gap-2 z-10">
                {renderWheelCard('fl')}
                <div className="flex-1 h-1.5 bg-zinc-800 rounded-full mx-1" />
                {renderWheelCard('fr')}
              </div>

              {/* Center Car Emblem & Plate */}
              <div className="flex flex-col items-center justify-center gap-1 py-1 text-zinc-500">
                <Car className="w-8 h-8 text-zinc-500/80" />
                <span className="text-[11px] font-mono font-bold text-zinc-400 tracking-wider uppercase">
                  {carProfile.licensePlate || carProfile.modelName || 'VEÍCULO'}
                </span>
              </div>

              {/* Rear Axle Row */}
              <div className="relative flex items-center justify-between gap-2 z-10">
                {renderWheelCard('rl')}
                <div className="flex-1 h-1.5 bg-zinc-800 rounded-full mx-1" />
                {renderWheelCard('rr')}
              </div>
            </div>

            {/* Estepe Pill */}
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setSelectedPos('spare')}
                className={`px-4 py-2 rounded-full border text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  selectedPos === 'spare'
                    ? 'bg-orange-500/20 border-orange-400 text-orange-200 ring-2 ring-orange-400/60'
                    : 'bg-zinc-900/90 hover:bg-zinc-850 border-zinc-700/80 text-zinc-200 hover:border-orange-500/50'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full border-2 border-orange-400 flex items-center justify-center shrink-0">
                  <span className="w-1 h-1 rounded-full bg-orange-400" />
                </span>
                <span>
                  Estepe: {spareBrandDisplay} ({spareStats.isConfigured ? `${spareStats.remainingPctLabel} vida útil` : 'Não configurado'})
                </span>
              </button>
            </div>
          </div>

          {/* DETALHES DO PNEU Panel */}
          <div className="bg-[#11131b] border border-zinc-800/80 rounded-2xl p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
              <span className="text-xs font-black uppercase tracking-wider text-zinc-200 flex items-center gap-2">
                <Wrench className="w-3.5 h-3.5 text-orange-400" />
                {selectedPos
                  ? `DETALHES DO PNEU • ${TIRE_POSITION_META[selectedPos].full}`
                  : 'DETALHES DO PNEU'}
              </span>

              {selectedPos ? (
                <button
                  type="button"
                  onClick={() => setSelectedPos(null)}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Fechar</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedPos('fl')}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-bold cursor-pointer transition-colors"
                >
                  Configurar Pneus
                </button>
              )}
            </div>

            {!selectedPos || !activeSlot || !activeStats ? (
              <div className="space-y-3">
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Clique em qualquer um dos <strong className="text-zinc-200">4 pneus</strong> ou no <strong className="text-zinc-200">estepe</strong> no diagrama acima para visualizar a quilometragem rodada, classificar o pneu (<strong className="text-cyan-300">Básico</strong>, <strong className="text-cyan-300">Médio</strong> ou <strong className="text-cyan-300">Premium</strong>) ou registrar a troca.
                </p>

                {/* Quick 4-tire setup button if not configured yet */}
                {!computeTireStats(slots.fl, 'fl', curKm, changeAlertKm).isConfigured && (
                  <button
                    type="button"
                    onClick={() => {
                      const defClass = carProfile.tireClass || 'intermediario';
                      const defLife = TIRE_CLASS_INFO[defClass].defaultLifespanKm;
                      applyToAllRoadTires({
                        brand: carProfile.tireModel || '',
                        tireClass: defClass,
                        installKm: curKm > 0 ? curKm : 1,
                        extraUsedKm: 0,
                        lifespanKm: defLife
                      });
                      setSelectedPos('fl');
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Registrar Pneus Novos nos 4 Eixos Agora ({curKm.toLocaleString('pt-BR')} KM)
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3.5 animate-fadeIn">
                {/* Classificação dos Pneus */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 block">
                    Classificação do Pneu
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(['economico', 'intermediario', 'premium'] as const).map((tierKey) => {
                      const meta = TIRE_CLASS_INFO[tierKey];
                      const isTierSelected = activeSlot.tireClass === tierKey;
                      return (
                        <button
                          key={tierKey}
                          type="button"
                          onClick={() => {
                            updateSlot(selectedPos, {
                              tireClass: tierKey,
                              lifespanKm: meta.defaultLifespanKm
                            });
                            if (selectedPos !== 'spare') {
                              setCarProfile(prev => ({
                                ...prev,
                                tireClass: tierKey,
                                tireLifespanKm: meta.defaultLifespanKm
                              }));
                            }
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isTierSelected
                              ? 'bg-cyan-500/15 border-cyan-400 text-cyan-100'
                              : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-black">{meta.label}</span>
                            {isTierSelected && <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                          </div>
                          <span className={`text-[10px] font-mono font-bold block mt-0.5 ${isTierSelected ? 'text-cyan-300' : 'text-zinc-400'}`}>
                            {meta.rangeLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Slot Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                      Marca / Modelo
                    </label>
                    <input
                      type="text"
                      value={activeSlot.brand || ''}
                      onChange={(e) => updateSlot(selectedPos, { brand: e.target.value })}
                      placeholder="Ex: Pirelli, Michelin"
                      className="w-full bg-[#161924] border border-zinc-800 focus:border-orange-400 rounded-xl px-3 py-2 text-xs text-zinc-100 outline-none"
                    />
                  </div>

                  {selectedPos !== 'spare' ? (
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                        KM da Instalação
                      </label>
                      <input
                        type="number"
                        value={activeSlot.installKm || ''}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10) || 0;
                          updateSlot(selectedPos, { installKm: v, extraUsedKm: 0 });
                        }}
                        placeholder={`Ex: ${curKm > 0 ? curKm : 70000}`}
                        className="w-full bg-[#161924] border border-zinc-800 focus:border-orange-400 rounded-xl px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                        KM Já Rodados (Estepe)
                      </label>
                      <input
                        type="number"
                        value={activeSlot.extraUsedKm || ''}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10) || 0;
                          updateSlot('spare', { installKm: 1, extraUsedKm: v });
                        }}
                        placeholder="0"
                        className="w-full bg-[#161924] border border-zinc-800 focus:border-orange-400 rounded-xl px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                      Vida Útil Alvo (KM)
                    </label>
                    <input
                      type="number"
                      value={activeSlot.lifespanKm || ''}
                      onChange={(e) => updateSlot(selectedPos, { lifespanKm: parseInt(e.target.value, 10) || 0 })}
                      placeholder={String(TIRE_CLASS_INFO[activeSlot.tireClass].defaultLifespanKm)}
                      className="w-full bg-[#161924] border border-zinc-800 focus:border-orange-400 rounded-xl px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                      Lembrete Troca (KM antes)
                    </label>
                    <input
                      type="number"
                      value={carProfile.tireChangeAlertKm || ''}
                      onChange={(e) => setCarProfile(prev => ({ ...prev, tireChangeAlertKm: parseInt(e.target.value, 10) || 0 }))}
                      placeholder="Ex: 3000"
                      className="w-full bg-[#161924] border border-zinc-800 focus:border-orange-400 rounded-xl px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                    />
                  </div>
                </div>

                {/* Slot Wear Summary */}
                <div className="bg-[#161924] border border-zinc-800 rounded-xl p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-zinc-300">
                      Rodados: <strong className="text-zinc-100">{activeStats.usedKm.toLocaleString('pt-BR')} km</strong> / {activeStats.lifespanKm.toLocaleString('pt-BR')} km
                    </span>
                    <span className={`font-bold ${
                      !activeStats.isConfigured
                        ? 'text-zinc-400'
                        : activeStats.isOverdue
                        ? 'text-rose-400'
                        : activeStats.isWarning
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}>
                      {!activeStats.isConfigured
                        ? 'Informe o KM da instalação para monitorar'
                        : activeStats.remainingKm <= 0
                        ? `Troca vencida (+${Math.abs(activeStats.remainingKm).toLocaleString('pt-BR')} km)`
                        : `Faltam ${activeStats.remainingKm.toLocaleString('pt-BR')} km (${activeStats.remainingPctLabel})`}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-zinc-900 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        !activeStats.isConfigured
                          ? 'bg-zinc-700'
                          : activeStats.isOverdue || activeStats.remainingPct <= 15
                          ? 'bg-rose-500'
                          : activeStats.isWarning || activeStats.remainingPct <= 35
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                      }`}
                      style={{ width: `${activeStats.isConfigured ? activeStats.remainingPctExact : 0}%` }}
                    />
                  </div>
                </div>

                {/* Slot Action Buttons */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedPos === 'spare') {
                        updateSlot('spare', { installKm: 1, extraUsedKm: 0 });
                        onNotify?.('🛞 Estepe marcado como novo (100% vida útil)!');
                      } else {
                        updateSlot(selectedPos, { installKm: curKm > 0 ? curKm : 1, extraUsedKm: 0 });
                        localStorage.removeItem('gkd_tire_change_push_key');
                        localStorage.removeItem('gkd_tire_change_alert_date');
                        onNotify?.(`🛞 Pneu ${TIRE_POSITION_META[selectedPos].short} trocado no odômetro ${curKm.toLocaleString('pt-BR')} km!`);
                      }
                    }}
                    className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition-colors cursor-pointer"
                  >
                    {selectedPos === 'spare' ? 'Marcar Estepe Novo (100%)' : `Trocar Este Pneu Agora (${curKm.toLocaleString('pt-BR')} km)`}
                  </button>

                  {selectedPos !== 'spare' && (
                    <button
                      type="button"
                      onClick={() => applyToAllRoadTires(activeSlot)}
                      className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-bold transition-colors cursor-pointer"
                    >
                      Aplicar aos 4 Pneus
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Rodízio Settings & Reminder Card */}
          <div className="bg-[#11131b] border border-zinc-800/80 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-orange-400" />
                <span className="text-xs font-black uppercase tracking-wider text-zinc-200">
                  Lembrete & Controle de Rodízio
                </span>
              </div>
              {lastRotKm > 0 && rotInterval > 0 && (
                <span className={`text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                  remainingRotKm <= 0
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                    : remainingRotKm <= rotAlertKm
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                }`}>
                  {remainingRotKm <= 0
                    ? `Atrasado +${Math.abs(remainingRotKm).toLocaleString('pt-BR')} km`
                    : `Próximo em ${remainingRotKm.toLocaleString('pt-BR')} km`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                  KM do Último Rodízio
                </label>
                <input
                  type="number"
                  value={carProfile.tireLastRotationKm || ''}
                  onChange={(e) => setCarProfile(prev => ({ ...prev, tireLastRotationKm: parseInt(e.target.value, 10) || 0 }))}
                  placeholder={`Ex: ${curKm > 0 ? curKm : 70000}`}
                  className="w-full bg-[#161924] border border-zinc-800 focus:border-orange-400 rounded-xl px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-zinc-400 uppercase">
                    Intervalo Rodízio (KM)
                  </label>
                  <div className="flex gap-1">
                    {[5000, 8000, 10000].map(val => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setCarProfile(prev => ({ ...prev, tireRotationIntervalKm: val }))}
                        className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold cursor-pointer border ${
                          rotInterval === val
                            ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                        }`}
                      >
                        {val / 1000}k
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  value={carProfile.tireRotationIntervalKm || ''}
                  onChange={(e) => setCarProfile(prev => ({ ...prev, tireRotationIntervalKm: parseInt(e.target.value, 10) || 0 }))}
                  placeholder="Ex: 10000"
                  className="w-full bg-[#161924] border border-zinc-800 focus:border-orange-400 rounded-xl px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                  Lembrete Rodízio (KM antes)
                </label>
                <input
                  type="number"
                  value={carProfile.tireRotationAlertKm || ''}
                  onChange={(e) => setCarProfile(prev => ({ ...prev, tireRotationAlertKm: parseInt(e.target.value, 10) || 0 }))}
                  placeholder="Ex: 1000"
                  className="w-full bg-[#161924] border border-zinc-800 focus:border-orange-400 rounded-xl px-3 py-2 text-xs font-mono text-zinc-100 outline-none"
                />
              </div>
            </div>

            {lastRotKm > 0 && rotInterval > 0 && (
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono text-zinc-400">
                  <span>Rodados após último rodízio: {usedRotKm.toLocaleString('pt-BR')} km / {rotInterval.toLocaleString('pt-BR')} km</span>
                  <span>Alvo: {targetRotKm.toLocaleString('pt-BR')} km</span>
                </div>
                <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      remainingRotKm <= 0 ? 'bg-rose-500' : remainingRotKm <= rotAlertKm ? 'bg-amber-400' : 'bg-orange-400'
                    }`}
                    style={{ width: `${rotPct}%` }}
                  />
                </div>
              </div>
            )}

            {(carProfile.tireRotationHistory && carProfile.tireRotationHistory.length > 0) && (
              <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                <span className="font-bold text-zinc-300">Últimos rodízios:</span>
                {carProfile.tireRotationHistory.slice(0, 3).map((h, i) => (
                  <span key={i} className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 font-mono">
                    {h.date.split('-').reverse().join('/')} • {h.km.toLocaleString('pt-BR')} km ({h.pattern})
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
