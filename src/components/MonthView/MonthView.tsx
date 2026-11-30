import React, { useState, useMemo } from 'react';
import { Task, CalendarException } from '../../types/project';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Flag,
  Layers,
  ListTodo,
  Paperclip,
  X,
  Flame,
  FolderKanban,
} from 'lucide-react';
import {
  toISODate,
  isWorkDay,
  getEffectiveActiveWeekDays,
  getEffectiveExceptions,
  getParentSubproject,
  getBaselineVarianceDays,
  formatDatePTBR,
} from '../../utils/scheduler';

interface MonthViewProps {
  tasks: Task[];
  activeWeekDays: number[];
  exceptions?: CalendarException[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenTaskDetail: (taskId: string) => void;
}

interface ExecutableTaskEntry {
  task: Task;
  effectiveActiveDays: number[];
  effectiveExceptions: CalendarException[];
  parentSubproject?: Task;
}

interface MonthCalendarCell {
  date: Date;
  iso: string;
  dayNumber: number;
  isCurrentMonth: boolean;
  isWork: boolean;
  isToday: boolean;
  weekdayIndex: number; // 0=Seg .. 6=Dom
}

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

const WEEKDAY_HEADERS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const FULL_WEEKDAY_NAMES = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo',
];

function getVolumeLevel(count: number): 'none' | 'low' | 'medium' | 'high' {
  if (count <= 0) return 'none';
  if (count <= 2) return 'low';
  if (count <= 4) return 'medium';
  return 'high';
}

export const MonthView: React.FC<MonthViewProps> = ({
  tasks,
  activeWeekDays,
  exceptions = [],
  selectedTaskId,
  onSelectTask,
  onOpenTaskDetail,
}) => {
  const [todayIso] = useState<string>(() => toISODate(new Date()));
  const [currentMonthDate, setCurrentMonthDate] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [subprojectFilter, setSubprojectFilter] = useState<string>('all');
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);

  const subprojects = useMemo(() => tasks.filter((t) => t.isSummary), [tasks]);

  // Filtra apenas tarefas executáveis (exclui Subprojetos e itens isolados no Icebox)
  const executableEntries = useMemo<ExecutableTaskEntry[]>(() => {
    let allowedIds: Set<string> | null = null;
    if (subprojectFilter !== 'all') {
      const sIdx = tasks.findIndex((t) => t.id === subprojectFilter);
      if (sIdx >= 0) {
        allowedIds = new Set<string>();
        const baseLevel = tasks[sIdx].outlineLevel;
        for (let j = sIdx + 1; j < tasks.length; j++) {
          if (tasks[j].outlineLevel > baseLevel) {
            if (!tasks[j].isSummary) allowedIds.add(tasks[j].id);
          } else {
            break;
          }
        }
      }
    }

    return tasks
      .map((task, idx) => ({
        task,
        effectiveActiveDays: getEffectiveActiveWeekDays(tasks, idx, activeWeekDays),
        effectiveExceptions: getEffectiveExceptions(tasks, idx, exceptions),
        parentSubproject: getParentSubproject(tasks, idx),
      }))
      .filter((entry) => {
        if (entry.task.isSummary || entry.task.kanbanStatus === 'icebox') return false;
        if (allowedIds && !allowedIds.has(entry.task.id)) return false;
        return true;
      });
  }, [tasks, activeWeekDays, exceptions, subprojectFilter]);

  // Calendários efetivos dos Subprojetos para identificar dias de expediente vs. folga
  const subprojectCalendars = useMemo(() => {
    const summaries =
      subprojectFilter !== 'all'
        ? tasks.filter((t) => t.id === subprojectFilter)
        : tasks.filter((t) => t.isSummary);
    if (summaries.length === 0) {
      return [
        {
          days: activeWeekDays && activeWeekDays.length > 0 ? activeWeekDays : [1, 2, 3, 4, 5],
          excs: exceptions,
        },
      ];
    }
    return summaries.map((s) => ({
      days:
        s.activeWeekDays && s.activeWeekDays.length > 0
          ? s.activeWeekDays
          : activeWeekDays || [1, 2, 3, 4, 5],
      excs: s.exceptions || [],
    }));
  }, [tasks, activeWeekDays, exceptions, subprojectFilter]);

  const displayedYear = currentMonthDate.getFullYear();
  const displayedMonth = currentMonthDate.getMonth();

  // Matriz completa do calendário mensal (iniciando na Segunda-feira, 5 ou 6 semanas)
  const calendarCells = useMemo<MonthCalendarCell[]>(() => {
    const firstOfMonth = new Date(displayedYear, displayedMonth, 1);
    const lastOfMonth = new Date(displayedYear, displayedMonth + 1, 0);

    // JS getDay(): 0=Dom..6=Sáb -> converte para 0=Seg..6=Dom
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const totalDaysInMonth = lastOfMonth.getDate();
    const totalCells = Math.ceil((startOffset + totalDaysInMonth) / 7) * 7;

    const cells: MonthCalendarCell[] = [];
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(displayedYear, displayedMonth, 1 - startOffset + i);
      d.setHours(0, 0, 0, 0);
      const iso = toISODate(d);
      const hasWorkInAnySubproject = subprojectCalendars.some((cal) =>
        isWorkDay(d, cal.days, cal.excs)
      );
      cells.push({
        date: d,
        iso,
        dayNumber: d.getDate(),
        isCurrentMonth: d.getMonth() === displayedMonth && d.getFullYear() === displayedYear,
        isWork: hasWorkInAnySubproject,
        isToday: iso === todayIso,
        weekdayIndex: i % 7,
      });
    }
    return cells;
  }, [displayedYear, displayedMonth, subprojectCalendars, todayIso]);

  // Mapeia tarefas executáveis por dia (respeitando calendário e exceções do respectivo Subprojeto)
  const tasksByDay = useMemo(() => {
    const map = new Map<string, ExecutableTaskEntry[]>();
    calendarCells.forEach((cell) => {
      const dayTasks = executableEntries.filter(
        ({ task, effectiveActiveDays, effectiveExceptions }) => {
          if (task.startDate > cell.iso || task.endDate < cell.iso) return false;
          return isWorkDay(cell.date, effectiveActiveDays, effectiveExceptions);
        }
      );
      map.set(cell.iso, dayTasks);
    });
    return map;
  }, [calendarCells, executableEntries]);

  // Resumo estatístico do mês exibido (somente dias pertencentes ao mês corrente)
  const monthSummary = useMemo(() => {
    const uniqueTaskMap = new Map<string, Task>();
    let maxDailyCount = 0;
    let peakDayIso: string | null = null;
    let activeDaysWithTasks = 0;

    calendarCells.forEach((cell) => {
      if (!cell.isCurrentMonth) return;
      const list = tasksByDay.get(cell.iso) || [];
      if (list.length > 0) activeDaysWithTasks++;
      if (list.length > maxDailyCount) {
        maxDailyCount = list.length;
        peakDayIso = cell.iso;
      }
      list.forEach(({ task }) => {
        uniqueTaskMap.set(task.id, task);
      });
    });

    const uniqueTasks = Array.from(uniqueTaskMap.values());
    const completed = uniqueTasks.filter((t) => t.progress === 100).length;
    const critical = uniqueTasks.filter((t) => t.isCritical).length;

    return {
      total: uniqueTasks.length,
      completed,
      critical,
      maxDailyCount,
      peakDayIso,
      activeDaysWithTasks,
    };
  }, [calendarCells, tasksByDay]);

  const selectedDayCell = useMemo(
    () => (selectedDayIso ? calendarCells.find((c) => c.iso === selectedDayIso) || null : null),
    [selectedDayIso, calendarCells]
  );

  const selectedDayEntries = useMemo(
    () => (selectedDayIso ? tasksByDay.get(selectedDayIso) || [] : []),
    [selectedDayIso, tasksByDay]
  );

  const yearOptions = useMemo(() => {
    const years: number[] = [];
    for (let y = displayedYear - 3; y <= displayedYear + 4; y++) {
      years.push(y);
    }
    return years;
  }, [displayedYear]);

  const handlePrevMonth = () => {
    setCurrentMonthDate(new Date(displayedYear, displayedMonth - 1, 1));
    setSelectedDayIso(null);
  };

  const handleNextMonth = () => {
    setCurrentMonthDate(new Date(displayedYear, displayedMonth + 1, 1));
    setSelectedDayIso(null);
  };

  const handleCurrentMonth = () => {
    const now = new Date();
    setCurrentMonthDate(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDayIso(todayIso);
  };

  const weeksCount = Math.max(5, Math.ceil(calendarCells.length / 7));

  return (
    <div className="month-view-container">
      {/* Barra Superior de Navegação, Filtro e Panorama Mensal */}
      <div className="month-view-toolbar">
        <div className="month-toolbar-left">
          <div className="month-nav-controls">
            <button
              type="button"
              className="btn-office"
              onClick={handlePrevMonth}
              title="Mês Anterior"
            >
              <ChevronLeft size={16} />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              className="btn-office"
              onClick={handleCurrentMonth}
              title="Ir para o Mês Atual"
            >
              <CalendarIcon size={15} />
              <span>Mês Atual</span>
            </button>
            <button
              type="button"
              className="btn-office"
              onClick={handleNextMonth}
              title="Próximo Mês"
            >
              <span>Próximo</span>
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="month-picker-group">
            <select
              className="month-select-input"
              value={displayedMonth}
              onChange={(e) => {
                setCurrentMonthDate(new Date(displayedYear, Number(e.target.value), 1));
                setSelectedDayIso(null);
              }}
              aria-label="Selecionar mês"
            >
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={idx}>
                  {name}
                </option>
              ))}
            </select>
            <select
              className="month-select-input year"
              value={displayedYear}
              onChange={(e) => {
                setCurrentMonthDate(new Date(Number(e.target.value), displayedMonth, 1));
                setSelectedDayIso(null);
              }}
              aria-label="Selecionar ano"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {subprojects.length > 0 && (
            <div className="month-subproject-filter">
              <FolderKanban size={13} />
              <select
                className="month-select-input subproject"
                value={subprojectFilter}
                onChange={(e) => setSubprojectFilter(e.target.value)}
                title="Filtrar volume mensal por Subprojeto"
              >
                <option value="all">Todos os Subprojetos</option>
                {subprojects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="month-toolbar-right">
          <div className="month-summary-pills">
            <span className="month-summary-badge primary">
              {monthSummary.total} {monthSummary.total === 1 ? 'tarefa no mês' : 'tarefas no mês'}
            </span>
            <span className="month-summary-badge done">
              {monthSummary.completed}{' '}
              {monthSummary.completed === 1 ? 'concluída' : 'concluídas'}
            </span>
            {monthSummary.critical > 0 && (
              <span className="month-summary-badge critical">
                {monthSummary.critical} {monthSummary.critical === 1 ? 'crítica' : 'críticas'}
              </span>
            )}
            {monthSummary.peakDayIso && monthSummary.maxDailyCount > 0 && (
              <button
                type="button"
                className="month-summary-badge peak"
                onClick={() => setSelectedDayIso(monthSummary.peakDayIso)}
                title="Clique para inspecionar o dia de maior volume de tarefas do mês"
              >
                <Flame size={11} />
                <span>
                  Pico: {formatDatePTBR(monthSummary.peakDayIso).slice(0, 5)} (
                  {monthSummary.maxDailyCount})
                </span>
              </button>
            )}
          </div>

          <div className="month-volume-legend" title="Intensidade de volume diário de tarefas">
            <span className="legend-label">Volume/dia:</span>
            <span className="legend-chip vol-low">1–2</span>
            <span className="legend-chip vol-medium">3–4</span>
            <span className="legend-chip vol-high">5+</span>
          </div>
        </div>
      </div>

      {/* Corpo Principal: Grade Mensal + Painel Lateral do Dia Selecionado */}
      <div className="month-view-body">
        <div className="month-calendar-section">
          {/* Cabeçalho dos Dias da Semana */}
          <div className="month-weekday-header-row">
            {WEEKDAY_HEADERS.map((label, idx) => (
              <div
                key={label}
                className={`month-weekday-header-cell ${idx >= 5 ? 'weekend' : ''}`}
              >
                {label}
              </div>
            ))}
          </div>

          {/* Grade de Células do Mês */}
          <div
            className="month-calendar-grid"
            style={{ gridTemplateRows: `repeat(${weeksCount}, minmax(106px, 1fr))` }}
          >
            {calendarCells.map((cell) => {
              const entries = tasksByDay.get(cell.iso) || [];
              const count = entries.length;
              const volLevel = getVolumeLevel(count);
              const isSelectedDay = selectedDayIso === cell.iso;
              const hasCritical = entries.some(
                (e) => e.task.isCritical && e.task.progress < 100
              );
              const barPct =
                monthSummary.maxDailyCount > 0 && count > 0
                  ? Math.max(14, Math.round((count / monthSummary.maxDailyCount) * 100))
                  : 0;
              const isDayOff = !cell.isWork && count === 0;
              const visibleEntries = entries.slice(0, 3);
              const extraCount = count - visibleEntries.length;

              return (
                <div
                  key={cell.iso}
                  className={`month-day-cell ${!cell.isCurrentMonth ? 'outside-month' : ''} ${
                    isDayOff ? 'day-off' : ''
                  } ${cell.isToday ? 'is-today' : ''} ${
                    isSelectedDay ? 'is-selected-day' : ''
                  } vol-${volLevel}`}
                  onClick={() => setSelectedDayIso(cell.iso)}
                  title={`${formatDatePTBR(cell.iso)} — ${count} ${
                    count === 1 ? 'tarefa' : 'tarefas'
                  }`}
                >
                  {/* Topo da célula: Número do dia + Hoje + Contador de Volume */}
                  <div className="month-day-cell-top">
                    <div className="month-day-number-wrap">
                      <span className={`month-day-number ${cell.isToday ? 'today-circle' : ''}`}>
                        {cell.dayNumber}
                      </span>
                      {cell.isToday && <span className="month-today-pill">Hoje</span>}
                      {isDayOff && cell.isCurrentMonth && (
                        <span className="month-dayoff-tag">Folga</span>
                      )}
                    </div>

                    {count > 0 && (
                      <span
                        className={`month-volume-badge vol-${volLevel}`}
                        title={`${count} ${
                          count === 1 ? 'tarefa agendada' : 'tarefas agendadas'
                        } neste dia`}
                      >
                        {hasCritical && <span className="month-critical-dot" />}
                        {count}
                      </span>
                    )}
                  </div>

                  {/* Barra proporcional de carga diária */}
                  {count > 0 && (
                    <div className="month-volume-bar-track">
                      <div
                        className={`month-volume-bar-fill vol-${volLevel}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  )}

                  {/* Preview compacto de até 3 tarefas */}
                  <div className="month-day-pills">
                    {visibleEntries.map(({ task }) => {
                      let tone = 'active';
                      if (task.progress === 100) tone = 'done';
                      else if (task.isCritical) tone = 'critical';
                      else if (task.isMilestone) tone = 'milestone';

                      return (
                        <button
                          key={`${cell.iso}-${task.id}`}
                          type="button"
                          className={`month-task-pill tone-${tone} ${
                            selectedTaskId === task.id ? 'selected' : ''
                          }`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTask(task.id);
                            setSelectedDayIso(cell.iso);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onOpenTaskDetail(task.id);
                          }}
                          title={`${task.name} (${task.progress}%) — Clique duplo para detalhes`}
                        >
                          <span className="month-task-pill-text">{task.name}</span>
                        </button>
                      );
                    })}

                    {extraCount > 0 && (
                      <button
                        type="button"
                        className="month-more-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDayIso(cell.iso);
                        }}
                      >
                        +{extraCount} mais
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Painel Lateral de Inspeção do Dia Selecionado */}
        {selectedDayCell && (
          <aside className="month-day-drawer">
            <div className="month-drawer-header">
              <div>
                <div className="month-drawer-weekday">
                  {FULL_WEEKDAY_NAMES[selectedDayCell.weekdayIndex]}
                </div>
                <h4 className="month-drawer-date">
                  {selectedDayCell.dayNumber} de {MONTH_NAMES[selectedDayCell.date.getMonth()]} de{' '}
                  {selectedDayCell.date.getFullYear()}
                </h4>
              </div>
              <button
                type="button"
                className="month-drawer-close"
                onClick={() => setSelectedDayIso(null)}
                title="Fechar painel do dia"
              >
                <X size={16} />
              </button>
            </div>

            <div className="month-drawer-stats">
              <span>
                <strong>{selectedDayEntries.length}</strong>{' '}
                {selectedDayEntries.length === 1 ? 'tarefa no dia' : 'tarefas no dia'}
              </span>
              <span>
                <strong>
                  {selectedDayEntries.filter((e) => e.task.progress === 100).length}
                </strong>{' '}
                concluídas
              </span>
              {selectedDayEntries.some((e) => e.task.isCritical && e.task.progress < 100) && (
                <span className="critical-text">
                  <strong>
                    {
                      selectedDayEntries.filter(
                        (e) => e.task.isCritical && e.task.progress < 100
                      ).length
                    }
                  </strong>{' '}
                  críticas
                </span>
              )}
            </div>

            <div className="month-drawer-list">
              {selectedDayEntries.length === 0 ? (
                <div className="month-drawer-empty">
                  {selectedDayCell.isWork
                    ? 'Nenhuma tarefa agendada para este dia.'
                    : 'Dia de folga / sem expediente configurado.'}
                </div>
              ) : (
                selectedDayEntries.map(({ task, effectiveExceptions, parentSubproject }) => {
                  const variance = getBaselineVarianceDays(
                    task,
                    activeWeekDays,
                    effectiveExceptions
                  );
                  const isStartDay = task.startDate === selectedDayCell.iso;
                  const isEndDay = task.endDate === selectedDayCell.iso;
                  const hasSubtasks = task.subTasks && task.subTasks.length > 0;
                  const subtasksDone = hasSubtasks
                    ? task.subTasks!.filter((s) => s.done).length
                    : 0;

                  let statusClass = 'task-card-in-progress';
                  if (task.progress === 100) statusClass = 'task-card-completed';
                  else if (task.isCritical) statusClass = 'task-card-critical';
                  else if (task.isMilestone) statusClass = 'task-card-milestone';

                  return (
                    <div
                      key={`${selectedDayCell.iso}-${task.id}`}
                      className={`week-task-card month-drawer-card ${statusClass} ${
                        selectedTaskId === task.id ? 'selected' : ''
                      }`}
                      onClick={() => onSelectTask(task.id)}
                      onDoubleClick={() => onOpenTaskDetail(task.id)}
                      title="Clique duplo para abrir detalhes da tarefa"
                    >
                      <div className="task-card-top">
                        <div className="task-card-type-indicator">
                          {task.isMilestone ? (
                            <span className="badge-milestone">
                              <Flag size={11} /> Marco
                            </span>
                          ) : task.isCritical ? (
                            <span className="badge-critical">
                              <AlertTriangle size={11} /> Crítica
                            </span>
                          ) : task.progress === 100 ? (
                            <span className="badge-done">
                              <CheckCircle2 size={11} /> 100%
                            </span>
                          ) : (
                            <span className="badge-progress">
                              <Clock size={11} /> {task.progress}%
                            </span>
                          )}
                        </div>

                        <div className="task-card-top-right-badges">
                          {variance !== null && variance > 0 && (
                            <span className="badge-baseline-delay">+{variance}d vs. Base</span>
                          )}
                          {isStartDay && isEndDay ? (
                            <span className="badge-date-event">Dia único</span>
                          ) : isStartDay ? (
                            <span className="badge-date-event start">Inicia</span>
                          ) : isEndDay ? (
                            <span className="badge-date-event end">Entrega</span>
                          ) : null}
                        </div>
                      </div>

                      {parentSubproject && (
                        <div className="task-card-subproject-tag">
                          <Layers size={10} />
                          <span>{parentSubproject.name}</span>
                        </div>
                      )}

                      <h4
                        className="task-card-name"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTaskDetail(task.id);
                        }}
                      >
                        {task.name}
                      </h4>

                      <div className="month-drawer-card-meta">
                        <span>
                          {formatDatePTBR(task.startDate)} → {formatDatePTBR(task.endDate)}
                        </span>
                        {hasSubtasks && (
                          <span>
                            <ListTodo size={11} /> {subtasksDone}/{task.subTasks!.length}
                          </span>
                        )}
                        {task.attachments && task.attachments.length > 0 && (
                          <span>
                            <Paperclip size={11} /> {task.attachments.length}
                          </span>
                        )}
                      </div>

                      <div className="task-card-progress-bar">
                        <div
                          className="task-card-progress-fill"
                          style={{
                            width: `${task.progress}%`,
                            backgroundColor:
                              task.progress === 100
                                ? '#16a34a'
                                : task.isCritical
                                  ? '#dc2626'
                                  : '#2563eb',
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
