import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, Cloud, CloudOff, RotateCw, Palette, Check, X } from 'lucide-react';
import CalendarGrid from './components/CalendarGrid';
import EventEditor from './components/EventEditor';
import type { AppData, ChurchEvent } from './types';
import { defaultData, loadData, saveData, restoreSeptemberSchedule } from './services/storage';
import { generateMonthSchedule, getNextMonthStr, findLatestScheduledMonth } from './services/scaleEngine';
import { CARD_COLOR_PRESETS } from './data/cardColors';

const SHEET_WIDTH = 1122;
const SHEET_HEIGHT = 793;

const App: React.FC = () => {
  const [initial] = useState(() => {
    try {
      return { data: loadData(localStorage), error: '' };
    } catch {
      return { data: defaultData(), error: 'Não foi possível ler os dados salvos.' };
    }
  });

  const [appData, setAppData] = useState<AppData>(initial.data);
  const [notice, setNotice] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [cloudVersion, setCloudVersion] = useState<number>(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() => window.innerHeight > window.innerWidth);

  const containerRef = useRef<HTMLDivElement>(null);
  const [baseScale, setBaseScale] = useState(0.7);
  const [zoomMultiplier, setZoomMultiplier] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const isMouseDownRef = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const touchStartDist = useRef<number | null>(null);

  const { events, people, config: uiConfig } = appData;
  const currentDate = new Date(appData.lastDate);

  function update<K extends keyof AppData>(key: K, value: React.SetStateAction<AppData[K]>) {
    setAppData(prev => ({
      ...prev,
      [key]: typeof value === 'function' ? (value as (old: AppData[K]) => AppData[K])(prev[key]) : value
    }));
  }

  const setEvents = (value: React.SetStateAction<ChurchEvent[]>) => update('events', value);
  const setPeople = (value: string[]) => update('people', value);
  const setCurrentDate = (date: Date) => update('lastDate', date.toISOString());

  const [editorState, setEditorState] = useState<{ isOpen: boolean; date: string; event?: ChurchEvent }>({
    isOpen: false,
    date: ''
  });

  // Estado para o menu contextual de cores do card
  const [colorMenuState, setColorMenuState] = useState<{
    isOpen: boolean;
    event?: ChurchEvent;
    x: number;
    y: number;
  }>({
    isOpen: false,
    x: 0,
    y: 0
  });

  // Cálculo de auto-fit MÁXIMO da folha para preencher 100% da tela sem cortes
  const updateFitScale = useCallback(() => {
    if (!containerRef.current) return;
    const { clientWidth, clientHeight } = containerRef.current;
    if (clientWidth === 0 || clientHeight === 0) return;

    setIsPortrait(clientHeight > clientWidth);

    // Como não há mais barra superior, aproveita quase toda a largura e altura da tela
    // Deixando uma margem mínima elegante de respiro
    const availableW = clientWidth - 12;
    const availableH = clientHeight - 12;

    const scaleW = availableW / SHEET_WIDTH;
    const scaleH = availableH / SHEET_HEIGHT;

    // Escala ideal para máxima proporção na tela
    const fit = Math.min(scaleW, scaleH);
    setBaseScale(Math.max(0.2, fit));
    setPanOffset({ x: 0, y: 0 });
    setZoomMultiplier(1);
  }, []);

  useEffect(() => {
    updateFitScale();
    window.addEventListener('resize', updateFitScale);
    window.addEventListener('orientationchange', updateFitScale);
    return () => {
      window.removeEventListener('resize', updateFitScale);
      window.removeEventListener('orientationchange', updateFitScale);
    };
  }, [updateFitScale]);

  // Salvar no localStorage sempre que appData mudar
  useEffect(() => {
    try {
      saveData(localStorage, appData);
    } catch (e) {
      console.error('Falha ao salvar no localStorage', e);
    }
  }, [appData]);

  // Monitorar status online/offline
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Sincronização automática com Cloudflare KV sempre que online (unificada para Web, .exe e APK)
  useEffect(() => {
    if (!isOnline) return;

    let stopped = false;
    async function syncCloud() {
      if (stopped) return;
      setIsSyncing(true);
      try {
        const stateApiUrl = (typeof window !== 'undefined' && window.location.origin.includes('pages.dev'))
          ? '/api/state'
          : 'https://gerador-de-escalas-pibsjd.pages.dev/api/state';

        const getRes = await fetch(stateApiUrl, { method: 'GET', signal: AbortSignal.timeout(6000) });
        if (getRes.ok) {
          const remote = await getRes.json();
          if (remote?.data && remote.version > cloudVersion) {
            const merged = restoreSeptemberSchedule(remote.data);
            setAppData(merged);
            setCloudVersion(remote.version);
            setIsSyncing(false);
            return;
          }
        }

        const putRes = await fetch(stateApiUrl, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: cloudVersion, data: appData }),
          signal: AbortSignal.timeout(6000)
        });
        if (putRes.ok) {
          const updated = await putRes.json();
          if (updated?.version) setCloudVersion(updated.version);
        }
      } catch {
        // Silencioso em caso de instabilidade
      } finally {
        if (!stopped) setIsSyncing(false);
      }
    }

    const timer = setTimeout(syncCloud, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [appData, isOnline, cloudVersion]);

  // AÇÃO PRINCIPAL: Gerar escala do próximo mês
  const handleGenerateNextMonth = () => {
    const latestMonth = findLatestScheduledMonth(events, currentDate);
    const nextMonthStr = getNextMonthStr(latestMonth);
    const newMonthEvents = generateMonthSchedule(nextMonthStr, events, people);

    setEvents(prev => {
      const existingIds = new Set(newMonthEvents.map(e => e.id));
      const filtered = prev.filter(e => !existingIds.has(e.id) && !e.date.startsWith(`${nextMonthStr}-`));
      return [...filtered, ...newMonthEvents];
    });

    const [y, m] = nextMonthStr.split('-').map(Number);
    setCurrentDate(new Date(y, m - 1, 1));

    const monthName = new Date(y, m - 1, 1).toLocaleString('pt-BR', { month: 'long', year: 'numeric' });
    setNotice(`Escala de ${monthName} gerada com sucesso!`);
  };

  const handleExport = async () => {
    const element = document.getElementById('printable-content');
    if (!element || isDownloading) return;
    setIsDownloading(true);
    try {
      const { exportSchedule } = await import('./services/exportSchedule');
      await exportSchedule(element, currentDate.toLocaleString('pt-BR', { month: 'long', year: 'numeric' }), 'png');
    } catch {
      setNotice('Não foi possível exportar a imagem.');
    } finally {
      setIsDownloading(false);
    }
  };

  const goToPreviousMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const goToNextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  // Manipuladores de mouse para Desktop
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, [role="button"]')) return;
    isMouseDownRef.current = true;
    dragStart.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isMouseDownRef.current) {
      if (!isDragging) setIsDragging(true);
      setPanOffset({
        x: e.clientX - dragStart.current.x,
        y: e.clientY - dragStart.current.y
      });
    }
  };

  const handleMouseUp = () => {
    isMouseDownRef.current = false;
    setIsDragging(false);
  };

  // Manipuladores Touch para Celulares e Tablets
  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, [role="button"]')) return;

    if (e.touches.length === 1) {
      isMouseDownRef.current = true;
      dragStart.current = { x: e.touches[0].clientX - panOffset.x, y: e.touches[0].clientY - panOffset.y };
    } else if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchStartDist.current = dist;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && isMouseDownRef.current) {
      if (!isDragging) setIsDragging(true);
      setPanOffset({
        x: e.touches[0].clientX - dragStart.current.x,
        y: e.touches[0].clientY - dragStart.current.y
      });
    } else if (e.touches.length === 2 && touchStartDist.current !== null) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const factor = dist / touchStartDist.current;
      setZoomMultiplier(prev => Math.max(0.8, Math.min(prev * factor, 3.0)));
      touchStartDist.current = dist;
    }
  };

  const handleTouchEnd = () => {
    isMouseDownRef.current = false;
    setIsDragging(false);
    touchStartDist.current = null;
  };

  const effectiveScale = baseScale * zoomMultiplier;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-[#242424] select-none touch-none relative">
      {/* Editor Modal de Culto */}
      <EventEditor
        isOpen={editorState.isOpen}
        onClose={() => setEditorState(prev => ({ ...prev, isOpen: false }))}
        date={editorState.date}
        event={editorState.event}
        onSave={ev =>
          setEvents(prev => {
            const idx = prev.findIndex(e => e.id === ev.id);
            if (idx >= 0) {
              const upd = [...prev];
              upd[idx] = ev;
              return upd;
            }
            return [...prev, ev];
          })
        }
        people={people}
        onUpdatePeople={setPeople}
        onDelete={id => setEvents(prev => prev.filter(e => e.id !== id))}
      />

      {/* Ícone de Sincronização: CANTO SUPERIOR CENTRALIZADO */}
      <div
        className="absolute top-2.5 left-1/2 -translate-x-1/2 z-50 p-1.5 rounded-full bg-black/40 backdrop-blur-md text-white/70 shadow-md print:hidden"
        title={isOnline ? (isSyncing ? 'Sincronizando...' : 'Salvo na nuvem') : 'Offline (salvo no aparelho)'}
      >
        {isOnline ? (
          <Cloud size={14} className={isSyncing ? 'text-amber-400 animate-pulse' : 'text-emerald-400'} />
        ) : (
          <CloudOff size={14} className="text-gray-400" />
        )}
      </div>

      {/* Botão "+": CANTO SUPERIOR DIREITO (Gerar Escala) */}
      <div className="absolute top-2.5 right-3 z-50 print:hidden">
        <button
          onClick={handleGenerateNextMonth}
          aria-label="Gerar escala do próximo mês"
          title="Gerar escala do próximo mês"
          className="w-8 h-8 md:w-9 md:h-9 bg-rose-600/90 hover:bg-rose-600 active:scale-90 text-white rounded-full flex items-center justify-center shadow-lg backdrop-blur-sm transition-all"
        >
          <Plus size={18} strokeWidth={2.5} />
        </button>
      </div>

      {/* Botão Download: CANTO INFERIOR DIREITO */}
      <div className="absolute bottom-3 right-3 z-50 print:hidden">
        <button
          onClick={handleExport}
          disabled={isDownloading}
          aria-label="Baixar imagem da escala"
          title="Baixar imagem da escala"
          className="w-9 h-9 md:w-10 md:h-10 bg-black/60 hover:bg-black/80 active:scale-90 text-white rounded-full flex items-center justify-center shadow-lg backdrop-blur-sm transition-all disabled:opacity-50"
        >
          <Download size={18} />
        </button>
      </div>

      {/* FAIXA LATERAL ESQUERDA: SETA PARA MÊS ANTERIOR (Aperte em qualquer parte para voltar o mês) */}
      <button
        onClick={goToPreviousMonth}
        aria-label="Mês anterior"
        title="Mês anterior"
        className="absolute left-0 top-0 bottom-0 w-8 md:w-12 z-40 flex items-center justify-start pl-1 md:pl-2 bg-gradient-to-r from-black/25 hover:from-black/50 to-transparent transition-all group text-white/50 hover:text-white print:hidden focus:outline-none"
      >
        <div className="p-1 rounded-full bg-black/30 group-hover:bg-black/60 group-active:scale-90 transition-all backdrop-blur-sm">
          <ChevronLeft size={20} className="md:w-6 md:h-6" />
        </div>
      </button>

      {/* FAIXA LATERAL DIREITA: SETA PARA PRÓXIMO MÊS (Aperte em qualquer parte para avançar o mês) */}
      <button
        onClick={goToNextMonth}
        aria-label="Próximo mês"
        title="Próximo mês"
        className="absolute right-0 top-0 bottom-0 w-8 md:w-12 z-40 flex items-center justify-end pr-1 md:pr-2 bg-gradient-to-l from-black/25 hover:from-black/50 to-transparent transition-all group text-white/50 hover:text-white print:hidden focus:outline-none"
      >
        <div className="p-1 rounded-full bg-black/30 group-hover:bg-black/60 group-active:scale-90 transition-all backdrop-blur-sm">
          <ChevronRight size={20} className="md:w-6 md:h-6" />
        </div>
      </button>

      {/* Aviso amigável caso a tela esteja em modo retrato no celular */}
      {isPortrait && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-amber-500/95 backdrop-blur-sm text-white text-[11px] font-semibold px-3 py-1 rounded-full flex items-center gap-1.5 z-40 shadow-lg animate-pulse print:hidden">
          <RotateCw size={12} />
          <span>Gire o celular na horizontal</span>
        </div>
      )}

      {/* Aviso temporário flutuante no topo central */}
      {notice && (
        <div role="status" className="absolute top-3 left-1/2 -translate-x-1/2 bg-emerald-700/90 backdrop-blur-md text-white text-xs px-4 py-1.5 rounded-full flex items-center gap-2 z-50 shadow-xl border border-emerald-500/30 print:hidden animate-in fade-in slide-in-from-top-2">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} aria-label="Fechar aviso" className="font-bold text-sm ml-1 text-white/80 hover:text-white">×</button>
        </div>
      )}

      {/* ÁREA CENTRAL TELA CHEIA: MÁXIMA PROPORÇÃO DA FOLHA */}
      <main
        ref={containerRef}
        aria-label="Escala mensal"
        className={`flex-1 w-full h-full relative overflow-hidden flex items-center justify-center ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          style={{
            transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${effectiveScale})`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 0.15s ease-out'
          }}
          className="flex items-center justify-center pointer-events-auto"
        >
          <div
            id="printable-content"
            className="bg-white shadow-2xl relative rounded-sm flex flex-col justify-between"
            style={{
              width: `${SHEET_WIDTH}px`,
              height: `${SHEET_HEIGHT}px`,
              minWidth: `${SHEET_WIDTH}px`,
              minHeight: `${SHEET_HEIGHT}px`,
              maxWidth: `${SHEET_WIDTH}px`,
              maxHeight: `${SHEET_HEIGHT}px`,
              padding: '30px'
            }}
          >
            {/* Cabeçalho da Folha (com Título, Subtítulo e o Mês e Ano) */}
            <div className="flex justify-between items-baseline mb-2">
              <div>
                <h1 className="font-serif font-black tracking-tight text-[#111827] leading-none" style={{ fontSize: `${uiConfig.fontSizeTitle}px` }}>
                  DIREÇÃO DOS CULTOS
                </h1>
                <p className="font-sans font-bold tracking-widest text-[#374151] mt-1" style={{ fontSize: '10px' }}>
                  I IGREJA BATISTA EM SÃO JOSÉ DO DIVINO - PI
                </p>
              </div>
              <h2 className="font-serif italic font-bold text-[#111827] leading-none capitalize" style={{ fontSize: `${uiConfig.fontSizeMonth}px` }}>
                {currentDate.toLocaleString('pt-BR', { month: 'long', year: 'numeric' })}
              </h2>
            </div>

            <div className="border-b-[1.5px] border-black my-1" />

            {/* Versículo */}
            <div className="text-center font-serif italic text-black font-semibold my-1" style={{ fontSize: `${uiConfig.fontSizeVerse}px` }}>
              "Portanto, meus amados irmãos, sede firmes e constantes, sempre abundantes na obra do Senhor..." (I CO 15:58)
            </div>

            {/* Calendário da Escala */}
            <div className="flex-1 flex flex-col justify-center">
              <CalendarGrid
                currentDate={currentDate}
                events={events}
                config={uiConfig}
                onDateClick={dateStr => setEditorState({ isOpen: true, date: dateStr })}
                onEventClick={ev => setEditorState({ isOpen: true, date: ev.date, event: ev })}
                onEventContextMenu={(ev, x, y) => {
                  setColorMenuState({
                    isOpen: true,
                    event: ev,
                    x: Math.min(x, window.innerWidth - 220),
                    y: Math.min(y, window.innerHeight - 300)
                  });
                }}
              />
            </div>

            {/* Rodapé da Folha */}
            <div className="text-center font-sans font-bold text-black uppercase tracking-wider mt-2" style={{ fontSize: `${uiConfig.fontSizeFooter}px` }}>
              OBS: QUANDO NÃO PUDER DIRIGIR O CULTO, POR FAVOR, AVISE COM NO MÍNIMO 24 HORAS DE ANTECEDÊNCIA.
            </div>
          </div>
        </div>
      </main>

      {/* Menu Contextual Flutuante de Cores do Card (Clique direito no .exe / Long-press no APK/PWA) */}
      {colorMenuState.isOpen && colorMenuState.event && (
        <div
          className="fixed inset-0 z-[100] bg-black/20"
          onClick={() => setColorMenuState(prev => ({ ...prev, isOpen: false }))}
        >
          <div
            className="absolute bg-white rounded-xl shadow-2xl border border-gray-200 p-3 w-56 flex flex-col gap-2 animate-in fade-in zoom-in-95 duration-100"
            style={{
              left: `${Math.max(10, colorMenuState.x)}px`,
              top: `${Math.max(10, colorMenuState.y)}px`
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-1.5 text-gray-700">
              <span className="text-xs font-bold flex items-center gap-1.5">
                <Palette size={14} className="text-rose-600" />
                Cor do Card
              </span>
              <button
                onClick={() => setColorMenuState(prev => ({ ...prev, isOpen: false }))}
                className="text-gray-400 hover:text-gray-600 text-sm font-bold"
              >
                <X size={14} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-1 max-h-60 overflow-y-auto">
              {CARD_COLOR_PRESETS.map(preset => {
                const isSelected = (colorMenuState.event?.cardColorId || 'default') === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => {
                      const targetId = colorMenuState.event?.id;
                      if (targetId) {
                        setEvents(prev =>
                          prev.map(ev =>
                            ev.id === targetId ? { ...ev, cardColorId: preset.id } : ev
                          )
                        );
                      }
                      setColorMenuState(prev => ({ ...prev, isOpen: false }));
                    }}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left transition-colors ${
                      isSelected
                        ? 'bg-rose-50 text-rose-700 font-bold'
                        : 'hover:bg-gray-100 text-gray-700'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-4 h-4 rounded-full border border-gray-300 shadow-inner shrink-0"
                        style={{
                          backgroundColor: preset.id === 'default' ? '#e2e8f0' : preset.bgColor,
                          borderColor: preset.id === 'default' ? '#cbd5e1' : preset.titleColor
                        }}
                      />
                      <span>{preset.name}</span>
                    </div>
                    {isSelected && <Check size={14} className="text-rose-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
