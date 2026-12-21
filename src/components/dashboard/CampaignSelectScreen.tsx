import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Eye,
  Lock,
  Play,
  Maximize2,
  Search,
  Star,
} from 'lucide-react';
import { CAMPAIGN_MISSIONS } from '../../game/maps/campaignMissions';
import { SECTOR_THEMES } from '../../game/three/themes';
import { DifficultyLevel, Mission, Player } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface CampaignSelectScreenProps {
  player: Player;
  difficulty: DifficultyLevel;
  onChangeDifficulty: (d: DifficultyLevel) => void;
  onSelectMission: (mission: Mission) => void;
  onBack: () => void;
}

const DIFF_STYLE: Record<Mission['difficulty'], string> = {
  EASY: 'text-emerald-300',
  NORMAL: 'text-cyan-300',
  HARD: 'text-amber-300',
  EXPERT: 'text-orange-300',
  MASTER: 'text-rose-300',
  APEX: 'text-red-300 font-semibold',
};

export const CampaignSelectScreen: React.FC<CampaignSelectScreenProps> = ({
  player,
  difficulty,
  onChangeDifficulty,
  onSelectMission,
  onBack,
}) => {
  const highestUnlockedIndex = Math.max(
    1,
    player.campaignProgress + 1,
    player.completedMissions.length + 1
  );
  const completedSet = useMemo(() => new Set(player.completedMissions), [player.completedMissions]);

  const defaultChapter = Math.min(
    SECTOR_THEMES.length - 1,
    Math.floor((Math.min(CAMPAIGN_MISSIONS.length, highestUnlockedIndex) - 1) / 10)
  );
  const [selectedChapter, setSelectedChapter] = useState<number>(defaultChapter);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unlocked' | 'cleared' | 'large'>('all');

  const totalStars = useMemo(
    () => Object.values(player.missionStars).reduce((acc, s) => acc + (Number(s) || 0), 0),
    [player.missionStars]
  );

  const maxStars = CAMPAIGN_MISSIONS.length * 3;
  const totalCleared = completedSet.size;
  const overallPct = Math.min(100, Math.round((totalCleared / CAMPAIGN_MISSIONS.length) * 100));

  const chapterStats = useMemo(() => {
    return SECTOR_THEMES.map((theme) => {
      const start = theme.chapterIndex * 10 + 1;
      const end = start + 9;
      const missions = CAMPAIGN_MISSIONS.filter((m) => m.index >= start && m.index <= end);
      const cleared = missions.filter((m) => completedSet.has(m.id)).length;
      const unlocked = missions.some((m) => m.index <= highestUnlockedIndex || completedSet.has(m.id));
      return { theme, start, end, cleared, unlocked, total: missions.length };
    });
  }, [completedSet, highestUnlockedIndex]);

  const activeTheme = SECTOR_THEMES[selectedChapter] ?? SECTOR_THEMES[0];
  const isSearching = searchQuery.trim().length > 0 || statusFilter !== 'all';

  const visibleMissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CAMPAIGN_MISSIONS.filter((m) => {
      if (!q && statusFilter === 'all') {
        const ch = Math.floor((m.index - 1) / 10);
        if (ch !== selectedChapter) return false;
      }
      if (q) {
        const hay = `${m.code} ${m.title} ${m.sector} ${m.difficulty}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const cleared = completedSet.has(m.id);
      const unlocked = m.index <= highestUnlockedIndex || cleared;
      if (statusFilter === 'unlocked' && (!unlocked || cleared)) return false;
      if (statusFilter === 'cleared' && !cleared) return false;
      if (statusFilter === 'large' && !m.isLargeRoom) return false;
      return true;
    });
  }, [searchQuery, statusFilter, selectedChapter, completedSet, highestUnlockedIndex]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 pb-14">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            onClick={() => {
              audioEngine.playClick();
              onBack();
            }}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Command Menu
          </button>
          <h1 className="text-2xl sm:text-3xl font-bold text-white font-display">
            Campaign Operations ({CAMPAIGN_MISSIONS.length})
          </h1>
          <p className="text-sm text-slate-400">
            {totalCleared} of {CAMPAIGN_MISSIONS.length} sectors cleared · {totalStars}/{maxStars} stars · 10 escalating facility sectors
          </p>
        </div>

        {/* Difficulty Segmented Control */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e1422] border border-slate-800">
          {(['EASY', 'NORMAL', 'HARD'] as DifficultyLevel[]).map((d) => (
            <button
              key={d}
              onClick={() => {
                audioEngine.playClick();
                onChangeDifficulty(d);
              }}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                difficulty === d ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      {/* Overall Progress Bar */}
      <div className="bg-[#0e1422] border border-slate-800 rounded-xl p-4 space-y-2">
        <div className="flex items-center justify-between text-xs font-mono-tabular">
          <span className="text-slate-300">Campaign Completion</span>
          <span className="text-cyan-300">
            {totalCleared}/{CAMPAIGN_MISSIONS.length} ({overallPct}%)
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-600 via-cyan-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${overallPct}%` }}
          />
        </div>
      </div>

      {/* 10 Sector / Chapter Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
        {chapterStats.map(({ theme, start, end, cleared, unlocked, total }) => {
          const active = !isSearching && selectedChapter === theme.chapterIndex;
          return (
            <button
              key={theme.chapterIndex}
              type="button"
              onClick={() => {
                audioEngine.playClick();
                setSearchQuery('');
                setStatusFilter('all');
                setSelectedChapter(theme.chapterIndex);
              }}
              className={`p-2.5 rounded-xl border text-left transition-colors ${
                active
                  ? 'bg-[#131b2c] border-cyan-400 text-white'
                  : unlocked
                  ? 'bg-[#0e1422] border-slate-800 hover:border-slate-600 text-slate-300'
                  : 'bg-[#0a0e18] border-slate-800/60 text-slate-500'
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-mono-tabular">
                <span style={{ color: active || unlocked ? theme.accentHexStr : undefined }}>
                  S-{theme.roman}
                </span>
                {!unlocked ? (
                  <Lock className="w-3 h-3 text-slate-600" />
                ) : cleared === total ? (
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                ) : (
                  <span className="text-[10px] text-slate-400">{cleared}/{total}</span>
                )}
              </div>
              <p className="text-[11px] font-medium truncate mt-0.5">{theme.name}</p>
              <p className="text-[10px] text-slate-500 font-mono-tabular">
                {String(start).padStart(2, '0')}–{String(end).padStart(2, '0')}
              </p>
            </button>
          );
        })}
      </div>

      {/* Search & Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search all 100 missions by code, title, or sector..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0e1422] border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e1422] border border-slate-800 overflow-x-auto">
          {([
            { id: 'all', label: 'Sector View' },
            { id: 'unlocked', label: 'Available' },
            { id: 'cleared', label: 'Cleared' },
            { id: 'large', label: 'Large Rooms' },
          ] as const).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                audioEngine.playClick();
                setStatusFilter(f.id);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === f.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Active Sector Banner */}
      {!isSearching && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#0e1422] border border-slate-800">
          <div>
            <p className="text-xs font-mono-tabular" style={{ color: activeTheme.accentHexStr }}>
              SECTOR {activeTheme.roman} · OPERATIONS {String(selectedChapter * 10 + 1).padStart(2, '0')}–
              {String(selectedChapter * 10 + 10).padStart(2, '0')}
            </p>
            <h2 className="text-lg font-bold text-white">{activeTheme.name}</h2>
            <p className="text-xs text-slate-400">{activeTheme.subtitle}</p>
          </div>
          <span className="text-xs font-mono-tabular text-slate-300">
            {chapterStats[selectedChapter]?.cleared ?? 0} / 10 cleared
          </span>
        </div>
      )}

      {/* Missions Grid */}
      {visibleMissions.length === 0 ? (
        <div className="p-8 rounded-xl bg-[#0e1422] border border-slate-800 text-center text-sm text-slate-400">
          No missions match your current filter.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleMissions.map((m) => {
            const cleared = completedSet.has(m.id);
            const unlocked = m.index <= highestUnlockedIndex || cleared;
            const stars = player.missionStars[m.id] ?? 0;
            const bestTime = player.missionBestTimes[m.id];
            const guardCount = m.npcs.filter((n) => n.kind === 'GUARD').length;
            const camCount = m.cameras.length;
            const taskCount = m.objectives.filter((o) => o.primary && o.type !== 'extract').length;
            const mTheme = SECTOR_THEMES[Math.floor((m.index - 1) / 10)] ?? SECTOR_THEMES[0];

            return (
              <div
                key={m.id}
                className={`rounded-xl border p-4 sm:p-5 flex flex-col justify-between space-y-4 transition-colors ${
                  unlocked
                    ? 'bg-[#0e1422] border-slate-800 hover:border-cyan-500/40'
                    : 'bg-[#0b0f19]/70 border-slate-800/50 opacity-65'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular" style={{ color: mTheme.accentHexStr }}>
                      {m.code}
                    </span>
                    <span className={DIFF_STYLE[m.difficulty]}>{m.difficulty}</span>
                  </div>
                  <h3 className="text-base font-semibold text-white">{m.title}</h3>
                  <p className="text-[11px] text-slate-400 truncate">{m.sector}</p>
                  <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">{m.briefing}</p>

                  {/* Compact Room & Threat Telemetry */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1 text-[11px] font-mono-tabular text-slate-400">
                    <span>{m.roomWidth ?? m.tileGrid[0]?.length}×{m.roomHeight ?? m.tileGrid.length}</span>
                    {m.isLargeRoom && (
                      <span className="inline-flex items-center gap-1 text-cyan-300 font-semibold">
                        <Maximize2 className="w-3 h-3" />
                        LARGE
                      </span>
                    )}
                    <span>{taskCount} tasks</span>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="w-3 h-3 text-rose-400" />
                      {guardCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Camera className="w-3 h-3 text-amber-400" />
                      {camCount}
                    </span>
                    {m.dynamicCycleSec && (
                      <span className="text-rose-300">Lasers {m.dynamicCycleSec}s</span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
                    {cleared ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Cleared
                      </span>
                    ) : unlocked ? (
                      <span>+{m.xpReward} XP</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Lock className="w-3.5 h-3.5" />
                        Locked
                      </span>
                    )}
                    {stars > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-amber-400">
                        <Star className="w-3.5 h-3.5 fill-amber-400" />
                        {stars}
                      </span>
                    )}
                    {bestTime !== undefined && <span>{bestTime}s</span>}
                  </div>

                  <button
                    disabled={!unlocked}
                    onClick={() => {
                      audioEngine.playClick();
                      onSelectMission(m);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      unlocked
                        ? 'bg-blue-600 hover:bg-blue-500 text-white'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    Briefing
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
