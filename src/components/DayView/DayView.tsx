import React, { useState, useMemo } from 'react';
import { Task, CalendarException } from '../../types/project';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  Circle,
  Focus,
  Layers,
  ListTodo,
  Paperclip,
  StickyNote,
  Flag,
  AlertTriangle,
  SlidersHorizontal,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Clock,
  FolderKanban,
} from 'lucide-react';
import {
  toISODate,
  parseISODate,
  isWorkDay,
  getEffectiveActiveWeekDays,
  getEffectiveExceptions,
  getParentSubproject,
  getBaselineVarianceDays,
  formatDatePTBR,
} from '../../utils/scheduler';

interface DayViewProps {
  tasks: Task[];
  activeWeekDays: number[];
  exceptions?: CalendarException[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenTaskDetail: (taskId: string) => void;
  onUpdateTask: (taskId: string, updates: Partial<Task>) => void;
}

interface DayTaskEntry {
  task: Task;
  effectiveActiveDays: number[];
  effectiveExceptions: CalendarException[];
  parentSubproject?: Task;
  subprojectColor: string;
}

const WEEKDAY_NAMES = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const SUBPROJECT_PALETTE = [
  '#0E2841',
  '#2563eb',
  '#0d9488',
  '#7c3aed',
  '#d97706',
  '#db2777',
  '#059669',
  '#4f46e5',
];

function getNotesPlainText(notes?: string): string {
  if (!notes) return '';
  return notes
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTaskPriorityScore(task: Task, dayIso: string): number {
  let score = 0;
  if (task.endDate === dayIso) score += 50; // Entrega hoje
  if (task.isCritical) score += 35;
  if (task.isMilestone) score += 20;
  if (task.progress > 0 && task.progress < 100) score += 15; // Já iniciada
  if (task.startDate === dayIso) score += 5;
  return score;
}

export const DayView: React.FC<DayViewProps> = ({
  tasks,
  activeWeekDays,
  exceptions = [],
  selectedTaskId,
  onSelectTask,
  onOpenTaskDetail,
  onUpdateTask,
}) => {
  const [todayIso] = useState<string>(() => toISODate(new Date()));
  const [currentDayIso, setCurrentDayIso] = useState<string>(() => toISODate(new Date()));
  const [subprojectFilter, setSubprojectFilter] = useState<string>('all');
  const [groupBySubproject, setGroupBySubproject] = useState<boolean>(false);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [pinnedFocusTaskId, setPinnedFocusTaskId] = useState<string | null>(null);
  const [showCompletedSection, setShowCompletedSection] = useState<boolean>(false);
  const [showOverdueSection, setShowOverdueSection] = useState<boolean>(false);

  const currentDateObj = useMemo(() => parseISODate(currentDayIso), [currentDayIso]);
  const isToday = currentDayIso === todayIso;

  const subprojects = useMemo(() => tasks.filter((t) => t.isSummary), [tasks]);

  const subprojectColorMap = useMemo(() => {
    const map = new Map<string, string>();
    subprojects.forEach((sub, idx) => {
      map.set(sub.id, SUBPROJECT_PALETTE[idx % SUBPROJECT_PALETTE.length]);
    });
    return map;
  }, [subprojects]);

  // Todas as tarefas executáveis (exclui Subprojetos e itens isolados no Icebox)
  const executableEntries = useMemo<DayTaskEntry[]>(() => {
    return tasks
      .map((task, idx) => {
        const parentSubproject = getParentSubproject(tasks, idx);
        return {
          task,
          effectiveActiveDays: getEffectiveActiveWeekDays(tasks, idx, activeWeekDays),
          effectiveExceptions: getEffectiveExceptions(tasks, idx, exceptions),
          parentSubproject,
          subprojectColor: parentSubproject
            ? subprojectColorMap.get(parentSubproject.id) || '#0E2841'
            : '#64748b',
        };
      })
      .filter((entry) => !entry.task.isSummary && entry.task.kanbanStatus !== 'icebox');
  }, [tasks, activeWeekDays, exceptions, subprojectColorMap]);

  // Verifica se o dia tem expediente em pelo menos um Subprojeto
  const isAnySubprojectWorkDay = useMemo(() => {
    if (subprojects.length === 0) {
      return isWorkDay(
        currentDateObj,
        activeWeekDays && activeWeekDays.length > 0 ? activeWeekDays : [1, 2, 3, 4, 5],
        exceptions
      );
    }
    return subprojects.some((s) =>
      isWorkDay(
        currentDateObj,
        s.activeWeekDays && s.activeWeekDays.length > 0
          ? s.activeWeekDays
          : activeWeekDays || [1, 2, 3, 4, 5],
        s.exceptions || []
      )
    );
  }, [subprojects, currentDateObj, activeWeekDays, exceptions]);

  // Tarefas agendadas para o dia atual (respeitando calendário e exceções individuais do Subprojeto)
  const allDayEntries = useMemo(() => {
    return executableEntries.filter(({ task, effectiveActiveDays, effectiveExceptions }) => {
      if (task.startDate > currentDayIso || task.endDate < currentDayIso) return false;
      return isWorkDay(currentDateObj, effectiveActiveDays, effectiveExceptions);
    });
  }, [executableEntries, currentDayIso, currentDateObj]);

  // Subprojetos presentes no dia selecionado (para pílulas rápidas de filtro sem poluir)
  const subprojectsInDay = useMemo(() => {
    const map = new Map<string, { id: string; name: string; color: string; count: number }>();
    allDayEntries.forEach(({ parentSubproject, subprojectColor }) => {
      const id = parentSubproject ? parentSubproject.id : '__none__';
      const name = parentSubproject ? parentSubproject.name : 'Avulsas';
      const existing = map.get(id);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(id, { id, name, color: subprojectColor, count: 1 });
      }
    });
    return Array.from(map.values());
  }, [allDayEntries]);

  // Aplica filtro de Subprojeto (se selecionado)
  const filteredDayEntries = useMemo(() => {
    if (subprojectFilter === 'all') return allDayEntries;
    return allDayEntries.filter(({ parentSubproject }) => {
      if (subprojectFilter === '__none__') return !parentSubproject;
      return parentSubproject?.id === subprojectFilter;
    });
  }, [allDayEntries, subprojectFilter]);

  const pendingEntries = useMemo(() => {
    return filteredDayEntries
      .filter((e) => e.task.progress < 100)
      .sort(
        (a, b) =>
          getTaskPriorityScore(b.task, currentDayIso) -
          getTaskPriorityScore(a.task, currentDayIso)
      );
  }, [filteredDayEntries, currentDayIso]);

  const completedEntries = useMemo(
    () => filteredDayEntries.filter((e) => e.task.progress >= 100),
    [filteredDayEntries]
  );

  // Tarefas atrasadas de dias anteriores (exibidas apenas em Hoje e recolhidas por padrão para evitar paralisia)
  const overdueEntries = useMemo(() => {
    if (!isToday) return [];
    return executableEntries.filter(({ task, parentSubproject }) => {
      if (task.progress >= 100) return false;
      if (task.endDate >= todayIso) return false;
      if (subprojectFilter !== 'all') {
        if (subprojectFilter === '__none__' && parentSubproject) return false;
        if (subprojectFilter !== '__none__' && parentSubproject?.id !== subprojectFilter) {
          return false;
        }
      }
      return true;
    });
  }, [isToday, executableEntries, todayIso, subprojectFilter]);

  // Próxima Ação Recomendada (Foco Agora)
  const focusEntry = useMemo(() => {
    if (pendingEntries.length === 0) return null;
    if (pinnedFocusTaskId) {
      const pinned = pendingEntries.find((e) => e.task.id === pinnedFocusTaskId);
      if (pinned) return pinned;
    }
    return pendingEntries[0];
  }, [pendingEntries, pinnedFocusTaskId]);

  // Demais tarefas pendentes além do Foco Agora
  const remainingPendingEntries = useMemo(() => {
    if (!focusEntry) return pendingEntries;
    return pendingEntries.filter((e) => e.task.id !== focusEntry.task.id);
  }, [pendingEntries, focusEntry]);

  // Agrupamento opcional por Subprojeto
  const groupedPendingEntries = useMemo(() => {
    const groups = new Map<
      string,
      { id: string; name: string; color: string; entries: DayTaskEntry[] }
    >();
    remainingPendingEntries.forEach((entry) => {
      const id = entry.parentSubproject ? entry.parentSubproject.id : '__none__';
      const name = entry.parentSubproject ? entry.parentSubproject.name : 'Tarefas Avulsas';
      let group = groups.get(id);
      if (!group) {
        group = { id, name, color: entry.subprojectColor, entries: [] };
        groups.set(id, group);
      }
      group.entries.push(entry);
    });
    return Array.from(groups.values());
  }, [remainingPendingEntries]);

  // Próximo dia com tarefas agendadas (para o estado vazio)
  const nextScheduledDayIso = useMemo(() => {
    let earliest: string | null = null;
    executableEntries.forEach(({ task }) => {
      if (task.progress >= 100) return;
      if (task.endDate <= currentDayIso) return;
      const candidate = task.startDate > currentDayIso ? task.startDate : null;
      if (candidate && (!earliest || candidate < earliest)) {
        earliest = candidate;
      }
    });
    return earliest;
  }, [executableEntries, currentDayIso]);

  const totalCount = filteredDayEntries.length;
  const doneCount = completedEntries.length;
  const dayProgressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const formattedFullDate = useMemo(() => {
    const weekday = WEEKDAY_NAMES[currentDateObj.getDay()] || '';
    const dayNum = currentDateObj.getDate();
    const monthName = MONTH_NAMES[currentDateObj.getMonth()] || '';
    const year = currentDateObj.getFullYear();
    return {
      weekday,
      dateLabel: `${dayNum} de ${monthName} de ${year}`,
    };
  }, [currentDateObj]);

  const handleShiftDay = (deltaDays: number) => {
    const next = new Date(currentDateObj);
    next.setDate(next.getDate() + deltaDays);
    setCurrentDayIso(toISODate(next));
    setPinnedFocusTaskId(null);
  };

  const handleGoToday = () => {
    setCurrentDayIso(todayIso);
    setPinnedFocusTaskId(null);
  };

  const handleToggleComplete = (task: Task) => {
    const nextProgress = task.progress >= 100 ? 0 : 100;
    onUpdateTask(task.id, { progress: nextProgress });
    if (nextProgress === 100 && pinnedFocusTaskId === task.id) {
      setPinnedFocusTaskId(null);
    }
  };

  const handleToggleSubtask = (task: Task, subTaskId: string) => {
    const currentSubs = task.subTasks || [];
    if (currentSubs.length === 0) return;
    const nextSubs = currentSubs.map((st) =>
      st.id === subTaskId ? { ...st, done: !st.done } : st
    );
    const doneSubs = nextSubs.filter((st) => st.done).length;
    const nextProgress = Math.round((doneSubs / nextSubs.length) * 100);
    onUpdateTask(task.id, { subTasks: nextSubs, progress: nextProgress });
  };

  const handleCycleNextFocus = () => {
    if (pendingEntries.length <= 1 || !focusEntry) return;
    const idx = pendingEntries.findIndex((e) => e.task.id === focusEntry.task.id);
    const nextEntry = pendingEntries[(idx + 1) % pendingEntries.length];
    setPinnedFocusTaskId(nextEntry.task.id);
  };

  const getTimingBadge = (task: Task) => {
    const isStart = task.startDate === currentDayIso;
    const isEnd = task.endDate === currentDayIso;
    if (isStart && isEnd) return { label: 'Dia único', cls: 'single' };
    if (isEnd) return { label: 'Entrega hoje', cls: 'end' };
    if (isStart) return { label: 'Começa hoje', cls: 'start' };
    return { label: `Até ${formatDatePTBR(task.endDate).slice(0, 5)}`, cls: 'ongoing' };
  };

  const renderTaskRowCard = (entry: DayTaskEntry, isDoneList = false) => {
    const { task, parentSubproject, subprojectColor, effectiveExceptions } = entry;
    const isSelected = selectedTaskId === task.id;
    const timing = getTimingBadge(task);
    const notesText = getNotesPlainText(task.notes);
    const subTasks = task.subTasks || [];
    const subDone = subTasks.filter((s) => s.done).length;
    const variance = getBaselineVarianceDays(task, activeWeekDays, effectiveExceptions);

    return (
      <div
        key={task.id}
        className={`day-task-row-card ${isDoneList ? 'is-done' : ''} ${
          task.isCritical && !isDoneList ? 'is-critical' : ''
        } ${isSelected ? 'selected' : ''}`}
        onClick={() => onSelectTask(task.id)}
        onDoubleClick={() => onOpenTaskDetail(task.id)}
      >
        <button
          type="button"
          className={`day-check-circle ${task.progress >= 100 ? 'checked' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            handleToggleComplete(task);
          }}
          title={task.progress >= 100 ? 'Reabrir tarefa (0%)' : 'Concluir tarefa (100%)'}
          aria-label={task.progress >= 100 ? 'Reabrir tarefa' : 'Concluir tarefa'}
        >
          {task.progress >= 100 ? <Check size={13} strokeWidth={3} /> : <Circle size={15} />}
        </button>

        <div className="day-task-row-body">
          <div className="day-task-row-top-meta">
            <span
              className="day-project-chip"
              style={{ borderColor: `${subprojectColor}33`, color: subprojectColor }}
              title={
                parentSubproject
                  ? `Subprojeto: ${parentSubproject.name}`
                  : 'Tarefa avulsa (sem subprojeto)'
              }
            >
              <span className="day-project-dot" style={{ backgroundColor: subprojectColor }} />
              <span>{parentSubproject ? parentSubproject.name : 'Avulsa'}</span>
            </span>

            <span className={`day-timing-chip ${timing.cls}`}>{timing.label}</span>

            {task.isCritical && !isDoneList && (
              <span className="day-signal-chip critical">
                <AlertTriangle size={10} /> Crítica
              </span>
            )}

            {task.isMilestone && (
              <span className="day-signal-chip milestone">
                <Flag size={10} /> Marco
              </span>
            )}

            {variance !== null && variance > 0 && !isDoneList && (
              <span
                className="day-signal-chip delay"
                title={`Atraso de +${variance} dia(s) útil(eis) em relação à Linha de Base`}
              >
                +{variance}d Base
              </span>
            )}
          </div>

          <div
            className="day-task-row-title"
            onClick={(e) => {
              e.stopPropagation();
              onSelectTask(task.id);
              onOpenTaskDetail(task.id);
            }}
          >
            {task.name}
          </div>

          <div className="day-task-row-bottom-meta">
            {!isDoneList && task.progress > 0 && (
              <span className="day-meta-item progress">
                <Clock size={11} /> {task.progress}%
              </span>
            )}
            {subTasks.length > 0 && (
              <span className="day-meta-item">
                <ListTodo size={11} /> {subDone}/{subTasks.length} sub-tarefas
              </span>
            )}
            {notesText.length > 0 && (
              <span
                className="day-meta-item notes"
                title={`Anotações: ${notesText.slice(0, 140)}`}
              >
                <StickyNote size={11} /> Notas
              </span>
            )}
            {task.attachments && task.attachments.length > 0 && (
              <span className="day-meta-item">
                <Paperclip size={11} /> {task.attachments.length}
              </span>
            )}
          </div>
        </div>

        <div className="day-task-row-actions">
          {!isDoneList && (
            <button
              type="button"
              className="day-row-action-btn focus"
              onClick={(e) => {
                e.stopPropagation();
                setPinnedFocusTaskId(task.id);
              }}
              title="Colocar esta tarefa em Foco Agora"
            >
              <Focus size={13} />
              <span>Focar</span>
            </button>
          )}
          <button
            type="button"
            className="day-row-action-btn"
            onClick={(e) => {
              e.stopPropagation();
              onSelectTask(task.id);
              onOpenTaskDetail(task.id);
            }}
            title="Abrir detalhes completos, checklist, notas e anexos"
          >
            <SlidersHorizontal size={13} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="day-view-container">
      {/* Barra Superior Limpa de Navegação e Modo Foco */}
      <div className="day-view-toolbar">
        <div className="day-nav-controls">
          <button
            type="button"
            className="btn-office"
            onClick={() => handleShiftDay(-1)}
            title="Dia Anterior"
          >
            <ChevronLeft size={15} />
            <span>Anterior</span>
          </button>
          <button
            type="button"
            className={`btn-office ${isToday ? 'primary' : ''}`}
            onClick={handleGoToday}
            title="Voltar para Hoje"
          >
            <CalendarIcon size={14} />
            <span>Hoje</span>
          </button>
          <button
            type="button"
            className="btn-office"
            onClick={() => handleShiftDay(1)}
            title="Próximo Dia"
          >
            <span>Próximo</span>
            <ChevronRight size={15} />
          </button>
          <input
            type="date"
            className="day-date-picker-input"
            value={currentDayIso}
            onChange={(e) => {
              if (e.target.value) {
                setCurrentDayIso(e.target.value);
                setPinnedFocusTaskId(null);
              }
            }}
            aria-label="Ir para uma data específica"
          />
        </div>

        <div className="day-toolbar-modes">
          {!focusMode && (
            <button
              type="button"
              className={`day-mode-pill ${groupBySubproject ? 'active' : ''}`}
              onClick={() => setGroupBySubproject((v) => !v)}
              title="Agrupar tarefas por Subprojeto ou listar por prioridade"
            >
              <Layers size={13} />
              <span>{groupBySubproject ? 'Por Subprojeto' : 'Por Prioridade'}</span>
            </button>
          )}
          <button
            type="button"
            className={`day-mode-pill focus-toggle ${focusMode ? 'active' : ''}`}
            onClick={() => setFocusMode((v) => !v)}
            title="Modo Foco (antiparalisia): exibe apenas 1 tarefa por vez"
          >
            <Focus size={13} />
            <span>{focusMode ? 'Sair do Modo Foco' : 'Modo Foco (1 por vez)'}</span>
          </button>
        </div>
      </div>

      {/* Área Principal Centralizada e Clean */}
      <div className="day-view-scroll-area">
        <div className="day-view-canvas">
          {/* Cabeçalho do Dia + Progresso */}
          <header className="day-hero-header">
            <div className="day-hero-date-block">
              <div className="day-hero-weekday-row">
                <span className="day-hero-weekday">{formattedFullDate.weekday}</span>
                {isToday && <span className="day-hero-today-tag">Hoje</span>}
                {!isAnySubprojectWorkDay && totalCount === 0 && (
                  <span className="day-hero-off-tag">Dia de Folga</span>
                )}
              </div>
              <h2 className="day-hero-title">{formattedFullDate.dateLabel}</h2>
            </div>

            <div className="day-progress-card">
              <div className="day-progress-numbers">
                <strong>
                  {doneCount}/{totalCount}
                </strong>
                <span>{totalCount === 1 ? 'tarefa concluída' : 'tarefas concluídas'}</span>
              </div>
              <div className="day-progress-track">
                <div
                  className="day-progress-fill"
                  style={{ width: `${dayProgressPct}%` }}
                />
              </div>
            </div>
          </header>

          {/* Filtro Rápido por Subprojeto (exibido quando há 2+ projetos no dia) */}
          {subprojectsInDay.length > 1 && (
            <div className="day-project-filter-bar">
              <FolderKanban size={13} className="day-filter-icon" />
              <button
                type="button"
                className={`day-filter-pill ${subprojectFilter === 'all' ? 'active' : ''}`}
                onClick={() => setSubprojectFilter('all')}
              >
                Todos ({allDayEntries.length})
              </button>
              {subprojectsInDay.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  className={`day-filter-pill ${subprojectFilter === sp.id ? 'active' : ''}`}
                  onClick={() => setSubprojectFilter(sp.id)}
                >
                  <span className="day-project-dot" style={{ backgroundColor: sp.color }} />
                  <span>{sp.name}</span>
                  <span className="day-filter-count">{sp.count}</span>
                </button>
              ))}
            </div>
          )}

          {/* Barra Discreta & Recolhida de Atrasadas (só aparece em Hoje se houver pendências anteriores) */}
          {isToday && overdueEntries.length > 0 && !focusMode && (
            <div className="day-overdue-drawer">
              <button
                type="button"
                className="day-overdue-header"
                onClick={() => setShowOverdueSection((v) => !v)}
              >
                <div className="day-overdue-title">
                  <AlertTriangle size={14} />
                  <span>
                    {overdueEntries.length}{' '}
                    {overdueEntries.length === 1
                      ? 'tarefa pendente de dias anteriores'
                      : 'tarefas pendentes de dias anteriores'}
                  </span>
                </div>
                <span className="day-overdue-toggle-label">
                  {showOverdueSection ? (
                    <>
                      Ocultar <ChevronUp size={14} />
                    </>
                  ) : (
                    <>
                      Revisar <ChevronDown size={14} />
                    </>
                  )}
                </span>
              </button>
              {showOverdueSection && (
                <div className="day-overdue-list">
                  {overdueEntries.map((entry) => renderTaskRowCard(entry, false))}
                </div>
              )}
            </div>
          )}

          {/* Estado Vazio / Tudo Concluído */}
          {totalCount === 0 ? (
            <div className="day-empty-hero">
              <Sparkles size={26} className="day-empty-icon" />
              <h3>
                {isAnySubprojectWorkDay
                  ? 'Dia livre de tarefas agendadas'
                  : 'Dia de folga / sem expediente'}
              </h3>
              <p>
                Nenhuma tarefa executável está programada para{' '}
                <strong>{formatDatePTBR(currentDayIso)}</strong>
                {subprojectFilter !== 'all' ? ' neste Subprojeto' : ''}.
              </p>
              <div className="day-empty-actions">
                {subprojectFilter !== 'all' && (
                  <button
                    type="button"
                    className="btn-office"
                    onClick={() => setSubprojectFilter('all')}
                  >
                    Ver todos os Subprojetos
                  </button>
                )}
                {nextScheduledDayIso && (
                  <button
                    type="button"
                    className="btn-office primary"
                    onClick={() => setCurrentDayIso(nextScheduledDayIso)}
                  >
                    <span>
                      Ir para próximo dia com tarefas ({formatDatePTBR(nextScheduledDayIso)})
                    </span>
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </div>
          ) : pendingEntries.length === 0 ? (
            <div className="day-all-done-banner">
              <CheckCircle2 size={28} className="day-done-icon" />
              <div>
                <h3>Tudo concluído por hoje!</h3>
                <p>
                  Você finalizou todas as {doneCount}{' '}
                  {doneCount === 1 ? 'tarefa prevista' : 'tarefas previstas'} para{' '}
                  {isToday ? 'hoje' : formatDatePTBR(currentDayIso)}.
                </p>
              </div>
            </div>
          ) : (
            /* ============================================================
               CARD PRINCIPAL: FOCO AGORA (PRÓXIMA AÇÃO RECOMENDADA)
               ============================================================ */
            focusEntry && (
              <section className="day-focus-card">
                <div className="day-focus-card-header">
                  <div className="day-focus-eyebrow">
                    <Focus size={14} />
                    <span>Foco Agora · Próxima Ação</span>
                  </div>
                  <div className="day-focus-header-right">
                    {pendingEntries.length > 1 && (
                      <button
                        type="button"
                        className="day-focus-skip-btn"
                        onClick={handleCycleNextFocus}
                        title="Alternar para outra tarefa pendente de hoje"
                      >
                        <span>Outra tarefa ({pendingEntries.length - 1})</span>
                        <ArrowRight size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Contexto de Projeto & Sinais */}
                <div className="day-focus-context-row">
                  <span
                    className="day-project-chip large"
                    style={{
                      borderColor: `${focusEntry.subprojectColor}44`,
                      color: focusEntry.subprojectColor,
                      backgroundColor: `${focusEntry.subprojectColor}0d`,
                    }}
                  >
                    <span
                      className="day-project-dot"
                      style={{ backgroundColor: focusEntry.subprojectColor }}
                    />
                    <span>
                      {focusEntry.parentSubproject
                        ? focusEntry.parentSubproject.name
                        : 'Tarefa Avulsa'}
                    </span>
                  </span>

                  <span className={`day-timing-chip ${getTimingBadge(focusEntry.task).cls}`}>
                    {getTimingBadge(focusEntry.task).label}
                  </span>

                  {focusEntry.task.isCritical && (
                    <span className="day-signal-chip critical">
                      <AlertTriangle size={11} /> Caminho Crítico
                    </span>
                  )}

                  {focusEntry.task.isMilestone && (
                    <span className="day-signal-chip milestone">
                      <Flag size={11} /> Marco
                    </span>
                  )}
                </div>

                <h3
                  className="day-focus-title"
                  onClick={() => {
                    onSelectTask(focusEntry.task.id);
                    onOpenTaskDetail(focusEntry.task.id);
                  }}
                >
                  {focusEntry.task.name}
                </h3>

                {/* Preview suave de notas, se existirem */}
                {(() => {
                  const preview = getNotesPlainText(focusEntry.task.notes);
                  if (!preview) return null;
                  return (
                    <div
                      className="day-focus-notes-preview"
                      onClick={() => onOpenTaskDetail(focusEntry.task.id)}
                      title="Clique para abrir as anotações completas"
                    >
                      <StickyNote size={13} />
                      <span>
                        {preview.length > 180 ? `${preview.slice(0, 180)}…` : preview}
                      </span>
                    </div>
                  );
                })()}

                {/* Checklist Interativo Direto no Card de Foco */}
                {focusEntry.task.subTasks && focusEntry.task.subTasks.length > 0 && (
                  <div className="day-focus-checklist">
                    <div className="day-focus-checklist-title">
                      <ListTodo size={13} />
                      <span>
                        Passos da tarefa (
                        {focusEntry.task.subTasks.filter((s) => s.done).length}/
                        {focusEntry.task.subTasks.length})
                      </span>
                    </div>
                    <div className="day-focus-checklist-items">
                      {focusEntry.task.subTasks.map((st) => (
                        <label
                          key={st.id}
                          className={`day-focus-check-item ${st.done ? 'done' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={st.done}
                            onChange={() => handleToggleSubtask(focusEntry.task, st.id)}
                          />
                          <span>{st.title}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Barra de Ações Diretas de Execução */}
                <div className="day-focus-footer">
                  <div className="day-focus-progress-quick">
                    <span>Progresso:</span>
                    {[25, 50, 75].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className={`day-pct-btn ${focusEntry.task.progress === pct ? 'active' : ''}`}
                        onClick={() => onUpdateTask(focusEntry.task.id, { progress: pct })}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>

                  <div className="day-focus-cta-group">
                    <button
                      type="button"
                      className="day-secondary-btn"
                      onClick={() => {
                        onSelectTask(focusEntry.task.id);
                        onOpenTaskDetail(focusEntry.task.id);
                      }}
                    >
                      <SlidersHorizontal size={13} />
                      <span>Detalhes</span>
                    </button>
                    <button
                      type="button"
                      className="day-complete-primary-btn"
                      onClick={() => handleToggleComplete(focusEntry.task)}
                    >
                      <CheckCircle2 size={15} />
                      <span>Concluir Tarefa</span>
                    </button>
                  </div>
                </div>
              </section>
            )
          )}

          {/* Lista de Demais Tarefas Pendentes do Dia (oculta no Modo Foco para zero paralisia) */}
          {!focusMode && remainingPendingEntries.length > 0 && (
            <section className="day-section-block">
              <div className="day-section-header">
                <h4>Na fila de hoje ({remainingPendingEntries.length})</h4>
                <span>Clique no círculo para concluir ou em "Focar" para trazer ao topo</span>
              </div>

              {groupBySubproject ? (
                <div className="day-grouped-lists">
                  {groupedPendingEntries.map((group) => (
                    <div key={group.id} className="day-project-group">
                      <div className="day-project-group-header">
                        <span
                          className="day-project-dot large"
                          style={{ backgroundColor: group.color }}
                        />
                        <strong>{group.name}</strong>
                        <span className="day-project-group-count">
                          {group.entries.length}
                        </span>
                      </div>
                      <div className="day-cards-stack">
                        {group.entries.map((entry) => renderTaskRowCard(entry, false))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="day-cards-stack">
                  {remainingPendingEntries.map((entry) => renderTaskRowCard(entry, false))}
                </div>
              )}
            </section>
          )}

          {/* Seção Recolhível de Concluídas do Dia */}
          {completedEntries.length > 0 && !focusMode && (
            <section className="day-completed-section">
              <button
                type="button"
                className="day-completed-toggle"
                onClick={() => setShowCompletedSection((v) => !v)}
              >
                <div className="day-completed-toggle-left">
                  <CheckCircle2 size={15} />
                  <span>
                    Concluídas ({completedEntries.length})
                  </span>
                </div>
                {showCompletedSection ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {showCompletedSection && (
                <div className="day-cards-stack">
                  {completedEntries.map((entry) => renderTaskRowCard(entry, true))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
