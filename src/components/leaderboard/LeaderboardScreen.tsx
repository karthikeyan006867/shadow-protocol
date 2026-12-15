import React, { useEffect, useState } from 'react';
import { DocumentSnapshot } from 'firebase/firestore';
import { ChevronLeft, ChevronRight, Trophy } from 'lucide-react';
import { fetchLeaderboardPage } from '../../services/database/profileService';
import { AVATAR_ASSETS } from '../../services/storage/localProgress';
import { LeaderboardEntry, Player } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface LeaderboardScreenProps {
  player: Player;
}

type LeaderboardTab = 'global' | 'weekly' | 'campaign' | 'friends';

export const LeaderboardScreen: React.FC<LeaderboardScreenProps> = ({ player }) => {
  const [tab, setTab] = useState<LeaderboardTab>('global');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [cursorHistory, setCursorHistory] = useState<Array<DocumentSnapshot | null>>([null]);
  const [nextCursor, setNextCursor] = useState<DocumentSnapshot | null>(null);

  const loadPage = async (targetTab: LeaderboardTab, pageIdx: number, cursor: DocumentSnapshot | null) => {
    setLoading(true);
    setError('');
    if (player.isGuest) {
      setEntries([
        {
          uid: player.uid,
          username: player.username,
          avatar: player.avatar,
          level: player.level,
          score: player.experience,
          weeklyScore: player.experience,
          missionsCompleted: player.completedMissions.length,
          wins: player.wins,
        },
      ]);
      setNextCursor(null);
      setLoading(false);
      return;
    }

    try {
      const mode = targetTab === 'friends' ? 'global' : targetTab;
      const res = await fetchLeaderboardPage(mode, 10, cursor);
      setEntries(res.entries);
      setNextCursor(res.lastDoc);
      setPageIndex(pageIdx);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to query leaderboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCursorHistory([null]);
    void loadPage(tab, 0, null);
  }, [tab, player.isGuest]);

  const handleNext = () => {
    if (!nextCursor) return;
    audioEngine.playClick();
    const updated = [...cursorHistory, nextCursor];
    setCursorHistory(updated);
    void loadPage(tab, pageIndex + 1, nextCursor);
  };

  const handlePrev = () => {
    if (pageIndex <= 0) return;
    audioEngine.playClick();
    const prevCursor = cursorHistory[pageIndex - 1] ?? null;
    void loadPage(tab, pageIndex - 1, prevCursor);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white font-display flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-amber-400" />
            Operative Leaderboards
          </h1>
          <p className="text-sm text-slate-400">
            Paginated network rankings · {player.isGuest ? 'Showing local guest ranking' : 'Live Firestore records'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e1422] border border-slate-800">
          {(['global', 'weekly', 'campaign', 'friends'] as LeaderboardTab[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                audioEngine.playClick();
                setTab(t);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                tab === t ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="bg-[#0e1422] border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-slate-400 bg-[#0b101b]">
              <tr>
                <th className="py-3.5 px-5">Rank</th>
                <th className="py-3.5 px-5">Operative</th>
                <th className="py-3.5 px-5">Level</th>
                <th className="py-3.5 px-5">Missions</th>
                <th className="py-3.5 px-5 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Loading rankings...
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No operative rankings recorded yet. Complete a mission to appear on the board.
                  </td>
                </tr>
              ) : (
                entries.map((entry, idx) => {
                  const rank = pageIndex * 10 + idx + 1;
                  const avatar = AVATAR_ASSETS[entry.avatar] ?? AVATAR_ASSETS.ghost;
                  const value =
                    tab === 'weekly'
                      ? entry.weeklyScore
                      : tab === 'campaign'
                      ? entry.missionsCompleted
                      : entry.score;
                  return (
                    <tr
                      key={entry.uid}
                      className={entry.uid === player.uid ? 'bg-blue-600/10' : 'hover:bg-slate-800/30'}
                    >
                      <td className="py-3.5 px-5 font-mono-tabular text-cyan-400">#{rank}</td>
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <img
                            src={avatar.src}
                            alt={avatar.label}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-lg object-cover border border-slate-700"
                          />
                          <span className="font-medium text-white">{entry.username}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 font-mono-tabular text-slate-300">Lv.{entry.level}</td>
                      <td className="py-3.5 px-5 font-mono-tabular text-slate-300">
                        {entry.missionsCompleted}/10
                      </td>
                      <td className="py-3.5 px-5 font-mono-tabular text-right font-semibold text-white">
                        {value}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono-tabular">Page {pageIndex + 1}</span>
          <div className="flex items-center gap-2">
            <button
              disabled={pageIndex === 0}
              onClick={handlePrev}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-700 disabled:opacity-40 text-slate-200"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              disabled={!nextCursor || entries.length < 10}
              onClick={handleNext}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-700 disabled:opacity-40 text-slate-200"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
