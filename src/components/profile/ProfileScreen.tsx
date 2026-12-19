import React, { useEffect, useState } from 'react';
import { Award, Check, Clock, Shield, Trophy } from 'lucide-react';
import { ACHIEVEMENTS_CATALOG, CAMPAIGN_MISSIONS } from '../../game/maps/campaignMissions';
import { fetchMatchHistory, xpProgressInLevel } from '../../services/database/profileService';
import { AVATAR_ASSETS, COSMETIC_SUITS } from '../../services/storage/localProgress';
import { AvatarId, CosmeticSuitId, Match, Player } from '../../types/game';
import { audioEngine } from '../../utils/audio';

interface ProfileScreenProps {
  player: Player;
  onSaveProfile: (updates: Partial<Pick<Player, 'username' | 'avatar' | 'cosmeticSuit'>>) => Promise<void>;
  onOpenLogin?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  player,
  onSaveProfile,
  onOpenLogin,
}) => {
  const [username, setUsername] = useState(player.username);
  const [avatar, setAvatar] = useState<AvatarId>(player.avatar);
  const [suit, setSuit] = useState<CosmeticSuitId>(player.cosmeticSuit);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [history, setHistory] = useState<Match[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const xpInfo = xpProgressInLevel(player.experience);

  useEffect(() => {
    if (player.isGuest) return;
    setLoadingHistory(true);
    fetchMatchHistory()
      .then((rows) => setHistory(rows))
      .catch(() => setHistory([]))
      .finally(() => setLoadingHistory(false));
  }, [player.uid, player.isGuest]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    audioEngine.playClick();
    setSaving(true);
    setSavedNotice('');
    try {
      await onSaveProfile({ username, avatar, cosmeticSuit: suit });
      setSavedNotice('Operative profile updated.');
    } finally {
      setSaving(false);
    }
  };

  const formatPlaytime = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) return `${hrs}h ${mins % 60}m`;
    return `${mins}m ${sec % 60}s`;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Operative Identity & Customization */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-5 bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-6"
        >
          <div className="flex items-center gap-4">
            <img
              src={AVATAR_ASSETS[avatar].src}
              alt={AVATAR_ASSETS[avatar].label}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-xl object-cover border border-cyan-500/40"
            />
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-bold text-white truncate font-display">{player.username}</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Level {player.level} · {player.isGuest ? 'Guest Local' : 'Verified Cloud Account'}
              </p>
              <p className="text-[11px] font-mono-tabular text-slate-500 mt-1 truncate">
                ID: {player.uid}
              </p>
            </div>
          </div>

          {/* XP Bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-300 font-mono-tabular">
              <span>Experience: {player.experience} XP</span>
              <span>{xpInfo.current} / {xpInfo.required}</span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-600 to-cyan-400"
                style={{ width: `${xpInfo.pct}%` }}
              />
            </div>
          </div>

          {/* Callsign */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Operative Callsign</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              minLength={2}
              maxLength={24}
              className="w-full px-3.5 py-2 rounded-lg bg-[#080c14] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white"
            />
          </div>

          {/* Avatar Picker */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-300">Operative Portrait</label>
            <div className="grid grid-cols-4 gap-2.5">
              {(Object.keys(AVATAR_ASSETS) as AvatarId[]).map((id) => {
                const selected = avatar === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      audioEngine.playClick();
                      setAvatar(id);
                    }}
                    className={`rounded-xl overflow-hidden border-2 transition-colors ${
                      selected ? 'border-cyan-400' : 'border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <img
                      src={AVATAR_ASSETS[id].src}
                      alt={AVATAR_ASSETS[id].label}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-square object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cosmetic Suit */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-300">Suit Signature Color (Cosmetic)</label>
            <div className="grid grid-cols-2 gap-2">
              {COSMETIC_SUITS.map((s) => {
                const locked = player.level < s.unlockLevel;
                const active = suit === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      audioEngine.playClick();
                      setSuit(s.id);
                    }}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors ${
                      active
                        ? 'bg-[#131b2c] border-cyan-400 text-white'
                        : locked
                        ? 'bg-[#080c14] border-slate-800/50 text-slate-600 cursor-not-allowed'
                        : 'bg-[#080c14] border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.hex }} />
                      {s.label}
                    </span>
                    {locked ? <span className="font-mono-tabular">Lv.{s.unlockLevel}</span> : active ? <Check className="w-3.5 h-3.5 text-cyan-400" /> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {savedNotice && <p className="text-xs text-emerald-400">{savedNotice}</p>}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors"
          >
            {saving ? 'Saving...' : 'Save Appearance'}
          </button>
        </form>

        {/* Right: Stats, Achievements, Match History */}
        <div className="lg:col-span-7 space-y-6">
          {/* Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-[#0e1422] border border-slate-800 rounded-xl p-4">
              <Shield className="w-4 h-4 text-cyan-400 mb-2" />
              <p className="text-2xl font-bold text-white font-mono-tabular">
                {player.completedMissions.length}/{CAMPAIGN_MISSIONS.length}
              </p>
              <p className="text-xs text-slate-400">Missions Cleared</p>
            </div>
            <div className="bg-[#0e1422] border border-slate-800 rounded-xl p-4">
              <Trophy className="w-4 h-4 text-emerald-400 mb-2" />
              <p className="text-2xl font-bold text-white font-mono-tabular">
                {player.wins} / {player.losses}
              </p>
              <p className="text-xs text-slate-400">Wins / Losses</p>
            </div>
            <div className="bg-[#0e1422] border border-slate-800 rounded-xl p-4">
              <Clock className="w-4 h-4 text-blue-400 mb-2" />
              <p className="text-2xl font-bold text-white font-mono-tabular">
                {formatPlaytime(player.totalPlayTime)}
              </p>
              <p className="text-xs text-slate-400">Total Playtime</p>
            </div>
            <div className="bg-[#0e1422] border border-slate-800 rounded-xl p-4">
              <Award className="w-4 h-4 text-amber-400 mb-2" />
              <p className="text-2xl font-bold text-white font-mono-tabular">
                {player.achievements.length}/{ACHIEVEMENTS_CATALOG.length}
              </p>
              <p className="text-xs text-slate-400">Achievements</p>
            </div>
          </div>

          {/* Achievements */}
          <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">Achievements</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {ACHIEVEMENTS_CATALOG.map((ach) => {
                const earned = player.achievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`p-3.5 rounded-xl border ${
                      earned
                        ? 'bg-[#131b2c] border-cyan-500/40'
                        : 'bg-[#080c14]/60 border-slate-800/70 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white">{ach.title}</p>
                      <span className="text-[11px] font-mono-tabular text-cyan-400">
                        {earned ? 'Earned' : `+${ach.reward} XP`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{ach.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Match History */}
          <div className="bg-[#0e1422] border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">Recent Operations</h2>
            {player.isGuest ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-400">
                  Sign in with Clerk to archive match history and sync progress across devices.
                </p>
                {onOpenLogin && (
                  <button
                    onClick={() => {
                      audioEngine.playClick();
                      onOpenLogin();
                    }}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Sign In
                  </button>
                )}
              </div>
            ) : loadingHistory ? (
              <p className="text-sm text-slate-400">Loading match history...</p>
            ) : history.length === 0 ? (
              <p className="text-sm text-slate-400">No recorded operations yet.</p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {history.map((m) => (
                  <div key={m.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <p className="font-medium text-slate-200">
                        {m.gameMode} · {m.roomId}
                      </p>
                      <p className="text-xs text-slate-400">
                        {new Date(m.completedAt).toLocaleDateString()} · {m.duration}s
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        m.winner === 'OPERATIVE' ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      Winner: {m.winner}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
